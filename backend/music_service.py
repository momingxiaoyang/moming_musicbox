"""
Music service layer built on top of CharlesPikachu/musicdl.

Provides:
- Multi-source streaming search (default: QQMusicClient)
- QQ Music singer search, singer albums, album tracklists, and singer song lists
- On-demand audio URL & synced LRC lyric resolution
- HTTP Range-capable audio streaming proxy (for both remote streams and local files)
- Chunked local downloading with automatic tag, cover, and .lrc embedding
"""
from __future__ import annotations

import base64
import copy
import hashlib
import json
import os
import queue
import re
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import suppress
from typing import Any

import requests
from requests.adapters import HTTPAdapter
from mutagen import File as MutagenFile

from musicdl import musicdl
from musicdl.modules.utils import SongInfo, SongInfoUtils, cleanlrc, legalizestring, resp2json, safeextractfromdict
from musicdl.modules.utils.qqutils import Credential, Device, QQMusicClientUtils, SearchType

from .db import MusicDatabase


SUPPORTED_SOURCES: dict[str, dict[str, Any]] = {
    "QQMusicClient": {"label": "QQ音乐", "short": "QQ", "default": True},
    "NeteaseMusicClient": {"label": "网易云音乐", "short": "Netease", "default": False},
    "KuwoMusicClient": {"label": "酷我音乐", "short": "Kuwo", "default": False},
    "KugouMusicClient": {"label": "酷狗音乐", "short": "Kugou", "default": False},
    "MiguMusicClient": {"label": "咪咕音乐", "short": "Migu", "default": False},
}
SOURCE_ORDER = list(SUPPORTED_SOURCES.keys())

SEARCH_SIZE_PER_SOURCE = 30
PER_SOURCE_TIMEOUT = 35
EXT_TO_MIME = {
    "mp3": "audio/mpeg",
    "flac": "audio/flac",
    "wav": "audio/wav",
    "m4a": "audio/mp4",
    "aac": "audio/aac",
    "ape": "audio/x-ape",
    "ogg": "audio/ogg",
}

QQ_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
    "Referer": "https://y.qq.com/",
    "Origin": "https://y.qq.com/",
}

_LIVE_MARKER_RE = re.compile(
    r"([(\[（【]\s*live\b|\blive\s*[)\]）】]|\blive\s+(?:in|at|from)\b|\blive\s*$|live版|演唱会|现场版?|音乐会|巡回|\bconcert\b|\bunplugged\b)",
    re.IGNORECASE,
)
_ALT_MARKER_RE = re.compile(
    r"(伴奏|消音|纯音乐版|无损伴奏|\binstrumental\b|\bkaraoke\b|\bktv\b|dj版|\bdj\b|\bremix\b|翻唱|\bcover\b|铃声|试听版?)",
    re.IGNORECASE,
)
_VERSION_PARENS_RE = re.compile(
    r"\s*[(\[（【][^)\]）】]*(?:live|现场|演唱会|音乐会|remix|dj|伴奏|cover|remaster|重制|版)[^)\]）】]*[)\]）】]",
    re.IGNORECASE,
)
_CLEAN_PUNCT_RE = re.compile(r"[\s\-_·.,，。'\"!！?？:：;；/\\&、()（）\[\]【】《》]+")


def _clean_text(val: Any) -> str:
    s = str(val or "").strip()
    return "" if s.lower() in {"null", "none", "—"} else s


def _is_live_version(song_name: Any, album: Any = "") -> bool:
    combined = f"{_clean_text(song_name)} {_clean_text(album)}".strip()
    return bool(combined and _LIVE_MARKER_RE.search(combined))


def _is_alt_version(song_name: Any, album: Any = "") -> bool:
    combined = f"{_clean_text(song_name)} {_clean_text(album)}".strip()
    return bool(combined and _ALT_MARKER_RE.search(combined))


def _normalize_compare_text(val: Any) -> str:
    return _CLEAN_PUNCT_RE.sub("", _clean_text(val).lower())


def _core_song_title(song_name: Any) -> str:
    stripped = _VERSION_PARENS_RE.sub("", _clean_text(song_name))
    return _normalize_compare_text(stripped)


def _artist_tokens(singers: Any) -> set[str]:
    raw = _clean_text(singers).lower()
    if not raw or raw in {"未知艺人", "群星", "various artists"}:
        return set()
    parts = [p.strip() for p in re.split(r"[,/、&]+|\band\b|\bfeat\.?\b|\bft\.?\b", raw) if p.strip()]
    return {_CLEAN_PUNCT_RE.sub("", p) for p in parts if _CLEAN_PUNCT_RE.sub("", p)}


def _score_fallback_candidate(target: dict[str, Any], cand: dict[str, Any]) -> tuple[bool, int]:
    """Return (version_compatible, score) for cross-source fallback ranking."""
    t_name = _clean_text(target.get("song_name"))
    t_album = _clean_text(target.get("album"))
    t_singers = _clean_text(target.get("singers"))
    c_name = _clean_text(cand.get("song_name"))
    c_album = _clean_text(cand.get("album"))
    c_singers = _clean_text(cand.get("singers"))

    # 1. Artist overlap guard
    t_artists = _artist_tokens(t_singers)
    c_artists = _artist_tokens(c_singers)
    if t_artists and c_artists:
        overlap = any(ta in ca or ca in ta for ta in t_artists for ca in c_artists)
        if not overlap:
            return False, -9999

    # 2. Strict Live / Alt version consistency guard
    t_live = _is_live_version(t_name, t_album)
    c_live = _is_live_version(c_name, c_album)
    t_alt = _is_alt_version(t_name, t_album)
    c_alt = _is_alt_version(c_name, c_album)
    if t_live != c_live or t_alt != c_alt:
        return False, -5000

    score = 0
    # 3. Title similarity
    t_core = _core_song_title(t_name)
    c_core = _core_song_title(c_name)
    if t_core and c_core:
        if t_core == c_core:
            score += 100
        elif t_core in c_core or c_core in t_core:
            score += 40
        else:
            return False, -2000

    # 4. Album match bonus (strongly favors original studio album like 我的快乐时代)
    t_alb_norm = _normalize_compare_text(t_album)
    c_alb_norm = _normalize_compare_text(c_album)
    if t_alb_norm and c_alb_norm:
        if t_alb_norm == c_alb_norm:
            score += 120
        elif t_alb_norm in c_alb_norm or c_alb_norm in t_alb_norm:
            score += 80

    # 5. Duration proximity
    t_dur = int(target.get("duration_s") or 0)
    c_dur = int(cand.get("duration_s") or 0)
    if t_dur > 0 and c_dur > 0:
        diff = abs(t_dur - c_dur)
        if diff <= 8:
            score += 50
        elif diff <= 25:
            score += 30
        elif diff > 60:
            score -= 60

    if t_live and c_live:
        score += 20
    return True, score


class _NullProgress:
    """No-op rich.Progress stand-in so musicdl._search never prints to terminal."""

    def add_task(self, *a, **k):
        return 0

    def update(self, *a, **k):
        pass

    def advance(self, *a, **k):
        pass

    def __getattr__(self, _):
        return lambda *a, **k: None


def _safe_filename(name: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]', "_", name or "track").strip()
    return cleaned[:120] or "track"


_QIMEI_LOCK = threading.Lock()


def _ensure_real_qimei(force_refresh: bool = False) -> None:
    with _QIMEI_LOCK:
        cur = QQMusicClientUtils.qimei_result or {}
        q36 = cur.get("q36", "")
        # Never stick on the blacklisted fallback QIMEI
        if force_refresh or not q36 or q36 == "6c9d3cd110abca9b16311cee10001e717614":
            fresh = QQMusicClientUtils.obtainqimei(QQMusicClientUtils.version, Device())
            if fresh and fresh.get("q36") and fresh["q36"] != "6c9d3cd110abca9b16311cee10001e717614":
                QQMusicClientUtils.qimei_result = fresh
                time.sleep(1.2)  # Allow newly minted QIMEI36 to propagate


def _qq_rpc(module: str, method: str, param: dict[str, Any]) -> dict[str, Any]:
    sub_key = f"{module}.{method}"
    _ensure_real_qimei(force_refresh=False)
    last_data: dict[str, Any] = {}
    # 1. Primary: signed enc_endpoint (musics.fcg?sign=...) avoids code=2001 throttling
    for attempt in range(2):
        try:
            payload = QQMusicClientUtils.buildrequestdata(
                params=param, module=module, method=method, credential=Credential()
            )
            sign = QQMusicClientUtils.sign(payload)
            resp = requests.post(
                QQMusicClientUtils.enc_endpoint,
                params={"sign": sign},
                data=json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"),
                headers=QQ_HEADERS,
                timeout=10,
            )
            resp.raise_for_status()
            data = resp.json()
            last_data = data
            if (data.get(sub_key) or {}).get("code", 0) == 0:
                return data
        except Exception:
            pass
        if attempt == 0:
            time.sleep(0.3)

    # 2. Fallback: standard endpoint with backoff
    backoffs = (0.5, 1.0, 1.5)
    for attempt in range(len(backoffs) + 1):
        payload = QQMusicClientUtils.buildrequestdata(
            params=param, module=module, method=method, credential=Credential()
        )
        resp = requests.post(
            QQMusicClientUtils.endpoint,
            data=json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"),
            headers=QQ_HEADERS,
            timeout=10,
        )
        resp.raise_for_status()
        data = resp.json()
        last_data = data
        if (data.get(sub_key) or {}).get("code", 0) == 0:
            return data
        if attempt < len(backoffs):
            time.sleep(backoffs[attempt])
            if attempt == 1:
                _ensure_real_qimei(force_refresh=True)
    return last_data


def _qq_album_cover(album_mid: str) -> str:
    mid = (album_mid or "").strip()
    return f"https://y.gtimg.cn/music/photo_new/T002R800x800M000{mid}.jpg" if mid else ""


def _qq_singer_avatar(singer_mid: str) -> str:
    mid = (singer_mid or "").strip()
    return f"https://y.gtimg.cn/music/photo_new/T001R500x500M000{mid}.jpg" if mid else ""


class MusicService:
    """Coordinates musicdl clients, QQ Music catalog RPCs, streaming, and downloads."""

    def __init__(self, db: MusicDatabase, download_dir: str):
        self.db = db
        self._default_download_dir = os.path.abspath(download_dir)
        self._default_base_dir = os.path.dirname(self._default_download_dir)
        self.storage_root = ""
        self.cache_dir = ""
        self.download_dir = self._default_download_dir
        self._client_lock = threading.Lock()
        self._mc = None
        self.set_storage_root(self.db.get_setting("storage_root", ""))
        requests.packages.urllib3.disable_warnings()

        self._reg_lock = threading.RLock()
        self._resolved: dict[tuple[str, str], dict[str, Any]] = {}  # (track_uid, mode) -> entry
        self._inflight_lock = threading.Lock()
        self._inflight_resolves: dict[tuple[str, str], threading.Event] = {}
        self._raw_qq_meta: dict[str, dict[str, Any]] = {}  # track_uid -> raw item dict (all sources)

        self._stream_session = requests.Session()
        adapter = HTTPAdapter(pool_connections=16, pool_maxsize=32)
        self._stream_session.mount("http://", adapter)
        self._stream_session.mount("https://", adapter)

        self._dl_lock = threading.RLock()
        self._downloads: dict[str, dict[str, Any]] = {}
        self._cache_lock = threading.Lock()
        self._cache_inflight: set[str] = set()
        self._qq_search_cache: dict[tuple[str, int, int], tuple[float, list[dict[str, Any]]]] = {}
        self._source_search_cache: dict[tuple[str, str, int, int], tuple[float, list[dict[str, Any]]]] = {}
        self._prefetch_inflight: set[tuple[str, str, int, int]] = set()
        # Warm up a real QIMEI36 in the background at startup
        threading.Thread(target=_ensure_real_qimei, args=(False,), daemon=True).start()

    def set_storage_root(self, root_dir: str) -> tuple[str, str, str]:
        """Configure root storage folder and ensure MusicBox cache + download subfolders exist."""
        cleaned = (root_dir or "").strip()
        if not cleaned:
            self.storage_root = self._default_base_dir
            self.download_dir = self._default_download_dir
            self.cache_dir = os.path.join(self._default_base_dir, "cache")
        else:
            norm = os.path.abspath(cleaned)
            base = norm if os.path.basename(norm).lower() == "musicbox" else os.path.join(norm, "MusicBox")
            self.storage_root = norm
            self.cache_dir = os.path.join(base, "cache")
            self.download_dir = os.path.join(base, "downloads")
        os.makedirs(self.cache_dir, exist_ok=True)
        os.makedirs(self.download_dir, exist_ok=True)
        with self._client_lock:
            if self._mc is not None:
                for client in self._mc.music_clients.values():
                    with suppress(Exception):
                        client.work_dir = self.download_dir
        return self.storage_root, self.cache_dir, self.download_dir

    def get_cache_stats(self) -> dict[str, Any]:
        used_bytes = 0
        file_count = 0
        if os.path.isdir(self.cache_dir):
            for entry in os.scandir(self.cache_dir):
                if entry.is_file() and not entry.name.endswith(".part"):
                    with suppress(OSError):
                        used_bytes += entry.stat().st_size
                        file_count += 1
        dl_used_bytes = 0
        dl_file_count = 0
        if os.path.isdir(self.download_dir):
            for root, _, files in os.walk(self.download_dir):
                for fn in files:
                    if fn.endswith((".part", ".lrc")):
                        continue
                    with suppress(OSError):
                        dl_used_bytes += os.path.getsize(os.path.join(root, fn))
                        dl_file_count += 1
        try:
            limit_gb = max(0.1, float(self.db.get_setting("cache_limit_gb", "10") or 10))
        except ValueError:
            limit_gb = 10.0
        limit_bytes = int(limit_gb * (1024 ** 3))
        return {
            "storage_root": self.db.get_setting("storage_root", "") or self.storage_root,
            "cache_dir": self.cache_dir,
            "download_dir": self.download_dir,
            "used_bytes": used_bytes,
            "used_mb": round(used_bytes / (1024 * 1024), 2),
            "used_gb": round(used_bytes / (1024 ** 3), 3),
            "download_used_bytes": dl_used_bytes,
            "download_used_mb": round(dl_used_bytes / (1024 * 1024), 2),
            "download_used_gb": round(dl_used_bytes / (1024 ** 3), 3),
            "download_file_count": dl_file_count,
            "limit_gb": round(limit_gb, 2),
            "limit_bytes": limit_bytes,
            "file_count": file_count,
            "exceeded": used_bytes > limit_bytes,
        }

    def cache_track(self, track_uid: str) -> dict[str, Any]:
        """Cache a played-to-completion track into cache_dir."""
        track = self.db.get_track(track_uid)
        if not track:
            return {"cached": False, "error": "未找到曲目信息", "stats": self.get_cache_stats()}
        if track.get("is_downloaded"):
            return {"cached": False, "already_downloaded": True, "stats": self.get_cache_stats()}
        if track.get("is_cached"):
            return {"cached": True, "already_cached": True, "path": track["cached_path"], "stats": self.get_cache_stats()}

        with self._cache_lock:
            if track_uid in self._cache_inflight:
                return {"cached": False, "inflight": True, "stats": self.get_cache_stats()}
            self._cache_inflight.add(track_uid)

        try:
            track, entry = self.resolve_track(track_uid, force_refresh=False, purpose="play")
            song: SongInfo = entry["song_info"]
            url = getattr(song, "download_url", None)
            if not isinstance(url, str) or not url.startswith("http"):
                return {"cached": False, "error": "无可用缓存流", "stats": self.get_cache_stats()}

            resp = self.stream_get(url, headers=entry.get("headers") or {}, cookies=entry.get("cookies") or {})
            if resp.status_code in (403, 410):
                resp.close()
                track, entry = self.resolve_track(track_uid, force_refresh=True, purpose="play")
                song = entry["song_info"]
                url = getattr(song, "download_url", "")
                resp = self.stream_get(url, headers=entry.get("headers") or {}, cookies=entry.get("cookies") or {})

            with resp:
                resp.raise_for_status()
                ext = (str(getattr(song, "ext", "") or track.get("ext") or "mp3")).lstrip(".").lower()
                safe_uid = _safe_filename(track_uid.replace("::", "_"), "track")
                target_path = os.path.join(self.cache_dir, f"{safe_uid}.{ext}")
                tmp_path = target_path + ".part"
                os.makedirs(self.cache_dir, exist_ok=True)
                with open(tmp_path, "wb") as fp:
                    for chunk in resp.iter_content(chunk_size=128 * 1024):
                        if chunk:
                            fp.write(chunk)
                os.replace(tmp_path, target_path)

            self.db.set_track_cached_path(track_uid, target_path)
            evicted = self.enforce_cache_limit()
            return {"cached": True, "path": target_path, "evicted": evicted, "stats": self.get_cache_stats()}
        except Exception as err:
            return {"cached": False, "error": str(err), "stats": self.get_cache_stats()}
        finally:
            with self._cache_lock:
                self._cache_inflight.discard(track_uid)

    def enforce_cache_limit(self) -> dict[str, Any]:
        """Evict oldest cached tracks (LRU) when auto_evict_cache is enabled and size > limit."""
        if self.db.get_setting("auto_evict_cache", "true").lower() != "true":
            return {"count": 0, "freed_bytes": 0}
        try:
            limit_gb = max(0.1, float(self.db.get_setting("cache_limit_gb", "10") or 10))
        except ValueError:
            limit_gb = 10.0
        limit_bytes = int(limit_gb * (1024 ** 3))
        if not os.path.isdir(self.cache_dir):
            return {"count": 0, "freed_bytes": 0}

        entries = []
        total = 0
        for entry in os.scandir(self.cache_dir):
            if entry.is_file() and not entry.name.endswith(".part"):
                try:
                    st = entry.stat()
                    total += st.st_size
                    entries.append((max(st.st_atime, st.st_mtime), st.st_size, entry.path))
                except OSError:
                    continue

        if total <= limit_bytes:
            return {"count": 0, "freed_bytes": 0}

        entries.sort(key=lambda x: x[0])
        evicted_count = 0
        freed = 0
        for _, sz, fpath in entries:
            if total <= limit_bytes:
                break
            try:
                os.remove(fpath)
                self.db.clear_cached_path_by_file(fpath)
                total -= sz
                freed += sz
                evicted_count += 1
            except OSError:
                continue
        return {"count": evicted_count, "freed_bytes": freed}

    def scan_local_library(self, folder: str = "", prune_missing: bool = True) -> dict[str, Any]:
        """Scan download_dir (and optional external folder) for audio files and sync into SQLite."""
        audio_exts = {".flac", ".mp3", ".m4a", ".wav", ".ogg", ".ape", ".alac"}
        pruned = self.db.prune_missing_local_paths() if prune_missing else 0

        roots: list[str] = []
        if folder and os.path.isdir(folder):
            roots.append(os.path.abspath(folder))
        elif os.path.isdir(self.download_dir):
            roots.append(os.path.abspath(self.download_dir))

        existing_paths = {
            os.path.normcase(os.path.abspath(t["local_path"])): t
            for t in self.db.list_local_tracks()
            if t.get("local_path")
        }

        short_to_source = {v.get("short", "").lower(): k for k, v in SUPPORTED_SOURCES.items()}
        scanned_files = 0
        added = 0
        updated = 0

        def _tag_str(tags, keys) -> str:
            if not tags:
                return ""
            for k in keys:
                val = tags.get(k)
                if val:
                    if isinstance(val, list):
                        val = val[0]
                    s = str(getattr(val, "text", val) if not isinstance(val, str) else val).strip()
                    if s:
                        return s
            return ""

        for root_dir in roots:
            for cur_root, dirs, files in os.walk(root_dir):
                dirs[:] = [d for d in dirs if not d.startswith("_live_mismatch_backup")]
                rel_parts = os.path.relpath(cur_root, root_dir).split(os.sep)
                src_guess = "LocalImport"
                for part in rel_parts:
                    if part.lower() in short_to_source:
                        src_guess = short_to_source[part.lower()]
                        break

                for fn in files:
                    ext = os.path.splitext(fn)[1].lower()
                    if ext not in audio_exts:
                        continue
                    fpath = os.path.abspath(os.path.join(cur_root, fn))
                    norm_fp = os.path.normcase(fpath)
                    scanned_files += 1
                    if norm_fp in existing_paths:
                        continue

                    stem = os.path.splitext(fn)[0]
                    song_name = stem
                    singers = "未知艺人"
                    if " - " in stem:
                        parts = stem.split(" - ", 1)
                        song_name = parts[0].strip() or stem
                        singers = parts[1].strip() or "未知艺人"

                    album = ""
                    duration_s = 0
                    lyric = ""
                    try:
                        mf = MutagenFile(fpath)
                        if mf:
                            if getattr(mf, "info", None) and getattr(mf.info, "length", 0):
                                duration_s = int(round(float(mf.info.length)))
                            tags = getattr(mf, "tags", None)
                            t_title = _tag_str(tags, ("title", "TIT2", "\xa9nam"))
                            t_artist = _tag_str(tags, ("artist", "TPE1", "\xa9ART"))
                            t_album = _tag_str(tags, ("album", "TALB", "\xa9alb"))
                            t_lyric = _tag_str(tags, ("lyrics", "USLT::eng", "\xa9lyr"))
                            if t_title:
                                song_name = t_title
                            if t_artist:
                                singers = t_artist
                            if t_album:
                                album = t_album
                            if t_lyric:
                                lyric = t_lyric
                    except Exception:
                        pass

                    lrc_candidate = os.path.splitext(fpath)[0] + ".lrc"
                    lrc_path = lrc_candidate if os.path.isfile(lrc_candidate) else ""
                    if not lyric and lrc_path:
                        with suppress(OSError):
                            with open(lrc_path, "r", encoding="utf-8", errors="ignore") as lf:
                                lyric = lf.read()

                    size_mb = SongInfoUtils.byte2mb(os.path.getsize(fpath))
                    uid_hash = hashlib.md5(norm_fp.encode("utf-8")).hexdigest()[:12]
                    track_uid = f"{src_guess}::local_{uid_hash}"
                    payload = {
                        "track_uid": track_uid,
                        "source": src_guess,
                        "source_label": SUPPORTED_SOURCES.get(src_guess, {}).get("label", "本地导入"),
                        "identifier": "",
                        "song_name": song_name,
                        "singers": singers,
                        "album": album,
                        "ext": ext.lstrip("."),
                        "file_size": size_mb,
                        "duration_s": duration_s,
                        "duration": SongInfoUtils.seconds2hms(duration_s) if duration_s > 0 else "",
                        "lyric": lyric,
                        "local_path": fpath,
                        "lrc_path": lrc_path,
                    }
                    self.db.upsert_track(payload)
                    added += 1

        return {
            "scanned_files": scanned_files,
            "added": added,
            "updated": updated,
            "pruned": pruned,
            "folder": roots[0] if roots else self.download_dir,
        }

    def clear_cache(self) -> dict[str, Any]:
        if os.path.isdir(self.cache_dir):
            for entry in os.scandir(self.cache_dir):
                if entry.is_file():
                    with suppress(OSError):
                        os.remove(entry.path)
        self.db.clear_all_cached_paths()
        return self.get_cache_stats()

    def stream_get(self, url: str, headers: dict[str, Any] | None = None, cookies: dict[str, Any] | None = None):
        return self._stream_session.get(
            url,
            headers=headers or {},
            cookies=cookies or {},
            stream=True,
            timeout=(8, 30),
            verify=False,
        )

    def _get_client(self, source: str):
        with self._client_lock:
            if self._mc is None:
                cfg = {
                    s: {
                        "search_size_per_source": SEARCH_SIZE_PER_SOURCE,
                        "search_size_per_page": SEARCH_SIZE_PER_SOURCE,
                        "disable_print": True,
                        "work_dir": self.download_dir,
                    }
                    for s in SUPPORTED_SOURCES
                }
                self._mc = musicdl.MusicClient(
                    music_sources=list(SUPPORTED_SOURCES.keys()),
                    init_music_clients_cfg=cfg,
                )
        return self._mc.music_clients[source]

    def list_sources(self) -> list[dict[str, Any]]:
        saved_default = self.db.get_setting("default_source", "QQMusicClient")
        if saved_default not in SUPPORTED_SOURCES:
            saved_default = "QQMusicClient"
        return [
            {
                "id": sid,
                "label": SUPPORTED_SOURCES[sid]["label"],
                "short": SUPPORTED_SOURCES[sid]["short"],
                "default": sid == saved_default,
            }
            for sid in SOURCE_ORDER
        ]

    # ------------------------------------------------------------------
    # Track serialization & in-memory caching
    # ------------------------------------------------------------------
    def _register_song_info(self, song_info: SongInfo, source: str) -> dict[str, Any]:
        ident = str(getattr(song_info, "identifier", "") or "")
        song_name = str(getattr(song_info, "song_name", "") or "未知曲目")
        singers = str(getattr(song_info, "singers", "") or "未知艺人")
        track_uid = self.db.make_track_uid(source, ident, song_name, singers)

        client = self._get_client(source)
        headers = dict(getattr(client, "default_download_headers", {}) or {})
        headers.update(dict(getattr(song_info, "default_download_headers", {}) or {}))
        cookies = dict(getattr(client, "default_download_cookies", {}) or {})
        cookies.update(dict(getattr(song_info, "default_download_cookies", {}) or {}))

        raw_search = (getattr(song_info, "raw_data", {}) or {}).get("search") or {}
        singer_mid = ""
        album_mid = ""
        if isinstance(raw_search, dict):
            singer_list = raw_search.get("singer") or []
            if isinstance(singer_list, list) and singer_list and isinstance(singer_list[0], dict):
                singer_mid = str(singer_list[0].get("mid") or singer_list[0].get("singerMID") or "")
            album_obj = raw_search.get("album")
            if isinstance(album_obj, dict):
                album_mid = str(album_obj.get("mid") or "")
            elif raw_search.get("albummid"):
                album_mid = str(raw_search.get("albummid") or "")

        ext = str(getattr(song_info, "ext", "") or "").lower().lstrip(".")
        lyric = str(getattr(song_info, "lyric", "") or "")
        if lyric in {"NULL", "null", "None", "none"}:
            lyric = ""

        payload = {
            "track_uid": track_uid,
            "source": source,
            "source_label": SUPPORTED_SOURCES.get(source, {}).get("label", source),
            "identifier": ident,
            "song_name": song_name,
            "singers": singers,
            "singer_mid": singer_mid,
            "album": str(getattr(song_info, "album", "") or ""),
            "album_mid": album_mid,
            "ext": ext,
            "file_size": str(getattr(song_info, "file_size", "") or ""),
            "duration_s": int(getattr(song_info, "duration_s", 0) or 0),
            "duration": str(getattr(song_info, "duration", "") or ""),
            "cover_url": str(getattr(song_info, "cover_url", "") or ""),
            "lyric": lyric,
        }
        stored = self.db.upsert_track(payload)

        with self._reg_lock:
            entry = {
                "song_info": song_info,
                "source": source,
                "headers": headers,
                "cookies": cookies,
                "resolved_at": time.time(),
            }
            mode = "lossless" if ext in {"flac", "wav", "ape", "alac"} else "fast"
            self._resolved[(track_uid, mode)] = entry
            self._resolved[(track_uid, "any")] = entry
            if isinstance(raw_search, dict) and raw_search:
                self._raw_qq_meta[track_uid] = raw_search

        return stored

    def _qq_raw_to_track(self, raw_song: dict[str, Any]) -> dict[str, Any]:
        """Convert raw QQ Music item_song/songInfo dict to normalized track metadata immediately."""
        song_mid = str(raw_song.get("mid") or raw_song.get("songmid") or "")
        song_name = legalizestring(raw_song.get("title") or raw_song.get("songname") or raw_song.get("name") or "未知曲目")
        singer_list = raw_song.get("singer") or []
        singers = legalizestring(
            ", ".join([s.get("name") for s in singer_list if isinstance(s, dict) and s.get("name")])
        ) or "未知艺人"
        singer_mid = ""
        if isinstance(singer_list, list) and singer_list and isinstance(singer_list[0], dict):
            singer_mid = str(singer_list[0].get("mid") or singer_list[0].get("singerMID") or "")
        album_obj = raw_song.get("album") if isinstance(raw_song.get("album"), dict) else {}
        album_name = legalizestring(album_obj.get("title") or album_obj.get("name") or raw_song.get("albumname") or "")
        album_mid = str(album_obj.get("mid") or raw_song.get("albummid") or "")
        interval = int(float(raw_song.get("interval", 0) or 0))
        track_uid = self.db.make_track_uid("QQMusicClient", song_mid, song_name, singers)

        with self._reg_lock:
            self._raw_qq_meta[track_uid] = raw_song

        existing = self.db.get_track(track_uid)
        if existing:
            return existing

        payload = {
            "track_uid": track_uid,
            "source": "QQMusicClient",
            "source_label": "QQ音乐",
            "identifier": song_mid,
            "song_name": song_name,
            "singers": singers,
            "singer_mid": singer_mid,
            "album": album_name,
            "album_mid": album_mid,
            "ext": "",
            "file_size": "",
            "duration_s": interval,
            "duration": SongInfoUtils.seconds2hms(interval) if interval > 0 else "",
            "cover_url": _qq_album_cover(album_mid),
            "lyric": "",
            "is_downloaded": False,
            "has_lyric": False,
            "lossless": False,
        }
        return self.db.enrich_tracks_list([payload])[0]

    # ------------------------------------------------------------------
    # Multi-source fast search (SSE + pagination + prefetch)
    # ------------------------------------------------------------------
    def _fast_raw_to_track(self, source: str, raw_item: dict[str, Any]) -> dict[str, Any]:
        """Normalize a raw search JSON item from any supported source into track metadata."""
        if source == "QQMusicClient":
            return self._qq_raw_to_track(raw_item)

        ident = ""
        song_name = "未知曲目"
        singers = "未知艺人"
        album = ""
        interval = 0
        cover_url = ""

        if source == "NeteaseMusicClient":
            ident = str(raw_item.get("id") or "")
            song_name = legalizestring(raw_item.get("name") or "未知曲目")
            ar = raw_item.get("ar") or raw_item.get("artists") or []
            singers = legalizestring(
                ", ".join([a.get("name") for a in ar if isinstance(a, dict) and a.get("name")])
            ) or "未知艺人"
            al = raw_item.get("al") or raw_item.get("album") or {}
            album = legalizestring(al.get("name") or "") if isinstance(al, dict) else ""
            cover_url = str(al.get("picUrl") or "") if isinstance(al, dict) else ""
            interval = int(float(raw_item.get("dt") or raw_item.get("duration") or 0) // 1000)

        elif source == "KuwoMusicClient":
            ident = str(raw_item.get("MUSICRID") or raw_item.get("DC_TARGETID") or "")
            song_name = legalizestring(raw_item.get("SONGNAME") or raw_item.get("NAME") or "未知曲目")
            singers = legalizestring(str(raw_item.get("ARTIST") or "未知艺人").replace("&", ", "))
            album = legalizestring(raw_item.get("ALBUM") or "")
            short_pic = str(raw_item.get("web_albumpic_short") or "").strip()
            cover_url = (
                f"https://img2.kuwo.cn/star/albumcover/{short_pic}"
                if short_pic
                else str(raw_item.get("hts_MVPIC") or "")
            )
            interval = int(float(raw_item.get("DURATION") or 0))

        elif source == "KugouMusicClient":
            ident = str(raw_item.get("FileHash") or raw_item.get("HQFileHash") or raw_item.get("SQFileHash") or raw_item.get("ID") or "")
            song_name = legalizestring(raw_item.get("SongName") or raw_item.get("OriSongName") or "未知曲目")
            singers = legalizestring(raw_item.get("SingerName") or "未知艺人")
            album = legalizestring(raw_item.get("AlbumName") or "")
            raw_img = str(raw_item.get("Image") or raw_item.get("AlbumImage") or "").strip()
            cover_url = raw_img.replace("{size}", "400") if raw_img else ""
            interval = int(float(raw_item.get("Duration") or 0))

        elif source == "MiguMusicClient":
            ident = str(raw_item.get("id") or raw_item.get("copyrightId") or "")
            song_name = legalizestring(raw_item.get("name") or "未知曲目")
            s_list = raw_item.get("singers") or []
            singers = legalizestring(
                ", ".join([s.get("name") for s in s_list if isinstance(s, dict) and s.get("name")])
            ) or "未知艺人"
            a_list = raw_item.get("albums") or []
            if isinstance(a_list, list) and a_list and isinstance(a_list[0], dict):
                album = legalizestring(a_list[0].get("name") or "")
            imgs = raw_item.get("imgItems") or []
            if isinstance(imgs, list) and imgs and isinstance(imgs[0], dict):
                cover_url = str(imgs[0].get("img") or "")

        track_uid = self.db.make_track_uid(source, ident, song_name, singers)
        with self._reg_lock:
            self._raw_qq_meta[track_uid] = raw_item

        existing = self.db.get_track(track_uid)
        if existing:
            return existing

        payload = {
            "track_uid": track_uid,
            "source": source,
            "source_label": SUPPORTED_SOURCES.get(source, {}).get("label", source),
            "identifier": ident,
            "song_name": song_name,
            "singers": singers,
            "singer_mid": "",
            "album": album,
            "album_mid": "",
            "ext": "",
            "file_size": "",
            "duration_s": interval,
            "duration": SongInfoUtils.seconds2hms(interval) if interval > 0 else "",
            "cover_url": cover_url,
            "lyric": "",
            "is_downloaded": False,
            "has_lyric": False,
            "lossless": False,
        }
        return self.db.enrich_tracks_list([payload])[0]

    def fast_search_source(
        self,
        source: str,
        keyword: str,
        page: int = 1,
        num: int = 30,
        singer_mid: str = "",
        singer_name: str = "",
    ) -> list[dict[str, Any]]:
        """Fast metadata search (< 1s) with pagination across all supported sources."""
        if source == "QQMusicClient":
            return self.qq_fast_search_songs(
                keyword, page=page, num=num, singer_mid=singer_mid, singer_name=singer_name
            )

        cache_key = (source, keyword.strip().lower(), int(page), int(num))
        now = time.time()
        with self._reg_lock:
            cached = self._source_search_cache.get(cache_key)
        if cached and (now - cached[0] < 180):
            tracks = [self._fast_raw_to_track(source, it) for it in cached[1]]
            if singer_name:
                sn_lower = singer_name.strip().lower()
                matched = [t for t in tracks if sn_lower in (t.get("singers") or "").lower()]
                others = [t for t in tracks if sn_lower not in (t.get("singers") or "").lower()]
                return matched + others
            return tracks

        client = self._get_client(source)
        rule: dict[str, Any] = {}
        if source == "NeteaseMusicClient":
            rule = {"limit": num, "offset": (page - 1) * num}
        elif source == "KuwoMusicClient":
            rule = {"pn": page - 1, "rn": num}
        elif source == "KugouMusicClient":
            rule = {"page": page, "pagesize": num}
        elif source == "MiguMusicClient":
            rule = {"pageNo": page, "pageSize": num}

        urls = client._constructsearchurls(keyword=keyword, rule=rule, request_overrides={})
        if not urls:
            return []
        u = urls[0]
        if isinstance(u, dict):
            req = dict(u)
            url = req.pop("url")
            req.pop("page", None)
            req.pop("page_no", None)
            if source == "NeteaseMusicClient" and isinstance(req.get("data"), dict):
                req["data"] = {**req["data"], "limit": num, "offset": (page - 1) * num}
            resp = client.post(url, headers=client.default_search_headers, timeout=8, **req)
        else:
            from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
            parsed = urlparse(u)
            q_params = dict(parse_qsl(parsed.query, keep_blank_values=True))
            if source == "KuwoMusicClient":
                q_params.update({"pn": str(page - 1), "rn": str(num)})
            elif source == "KugouMusicClient":
                q_params.update({"page": str(page), "pagesize": str(num)})
            elif source == "MiguMusicClient":
                q_params.update({"pageNo": str(page), "pageSize": str(num)})
            u_paged = urlunparse(parsed._replace(query=urlencode(q_params)))
            resp = client.get(u_paged, headers=client.default_search_headers, timeout=8)
        if not resp:
            return []
        resp.raise_for_status()
        data = resp2json(resp)

        raw_items: list[dict[str, Any]] = []
        if source == "NeteaseMusicClient":
            raw_items = safeextractfromdict(data, ["result", "songs"], []) or []
        elif source == "KuwoMusicClient":
            raw_items = safeextractfromdict(data, ["abslist"], []) or []
        elif source == "KugouMusicClient":
            raw_items = safeextractfromdict(data, ["data", "lists"], []) or []
        elif source == "MiguMusicClient":
            raw_items = safeextractfromdict(data, ["songResultData", "result"], []) or []

        raw_items = [it for it in raw_items if isinstance(it, dict)]
        if raw_items:
            with self._reg_lock:
                self._source_search_cache[cache_key] = (now, raw_items)
        tracks = [self._fast_raw_to_track(source, it) for it in raw_items]
        if singer_name:
            sn_lower = singer_name.strip().lower()
            matched = [t for t in tracks if sn_lower in (t.get("singers") or "").lower()]
            others = [t for t in tracks if sn_lower not in (t.get("singers") or "").lower()]
            return matched + others
        return tracks

    def _schedule_source_prefetch(self, source: str, keyword: str, page: int, num: int = 30) -> None:
        cache_key = (source, keyword.strip().lower(), int(page), int(num))
        now = time.time()
        with self._reg_lock:
            if source == "QQMusicClient":
                cached = self._qq_search_cache.get((keyword.strip().lower(), int(page), int(num)))
            else:
                cached = self._source_search_cache.get(cache_key)
            if (cached and (now - cached[0] < 180)) or cache_key in self._prefetch_inflight:
                return
            self._prefetch_inflight.add(cache_key)

        def worker():
            try:
                time.sleep(0.25)
                self.fast_search_source(source, keyword, page=page, num=num)
            except Exception:
                pass
            finally:
                with self._reg_lock:
                    self._prefetch_inflight.discard(cache_key)

        threading.Thread(target=worker, daemon=True).start()

    def search_stream(
        self,
        keyword: str,
        sources: list[str] | None = None,
        page: int = 1,
        singer_mid: str = "",
        singer_name: str = "",
    ):
        """Yield SSE events for tracks across all chosen sources (< 1s metadata + pagination)."""
        out: queue.Queue[str | None] = queue.Queue()
        seen_uids: set[str] = set()
        seen_lock = threading.Lock()
        valid = [s for s in (sources or ["QQMusicClient"]) if s in SUPPORTED_SOURCES]
        if not valid:
            valid = ["QQMusicClient"]
        active = {"n": len(valid)}
        has_more_any = {"flag": False}

        def emit(event: str, data: Any) -> None:
            out.put(f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n")

        def run_fast_source(source: str) -> None:
            try:
                items = self.fast_search_source(
                    source, keyword, page=page, num=30, singer_mid=singer_mid, singer_name=singer_name
                )
                if source == "QQMusicClient" and page == 1 and items:
                    q_lower = keyword.strip().lower()
                    matched_artist = next(
                        (
                            t
                            for t in items
                            if t.get("singer_mid")
                            and any(
                                part.strip().lower() == q_lower
                                for part in (t.get("singers") or "").split(",")
                            )
                        ),
                        None,
                    )
                    if matched_artist:
                        emit(
                            "singer_hint",
                            {
                                "singer_mid": matched_artist["singer_mid"],
                                "singer_name": matched_artist["singers"].split(",")[0].strip(),
                                "avatar_url": _qq_singer_avatar(matched_artist["singer_mid"]),
                                "album_num": 0,
                            },
                        )
                    else:
                        with suppress(Exception):
                            singers = self.qq_search_singers(keyword, num=3)
                            if singers:
                                exact = next(
                                    (s for s in singers if s["singer_name"].lower() == q_lower),
                                    singers[0],
                                )
                                if q_lower in exact["singer_name"].lower():
                                    emit("singer_hint", exact)

                src_has_more = len(items) >= 15
                if src_has_more:
                    has_more_any["flag"] = True
                count = 0
                for item in items:
                    uid = item["track_uid"]
                    with seen_lock:
                        if uid in seen_uids:
                            continue
                        seen_uids.add(uid)
                    self.db.upsert_track(item)
                    emit("result", item)
                    count += 1
                if src_has_more:
                    self._schedule_source_prefetch(source, keyword, page + 1, 30)
                emit(
                    "source_done",
                    {"source": source, "count": count, "has_more": src_has_more},
                )
            except Exception as err:
                emit("source_error", {"source": source, "message": str(err)})
            finally:
                with seen_lock:
                    active["n"] -= 1
                    if active["n"] == 0:
                        out.put(None)

        for src in valid:
            emit("source_start", {"source": src, "label": SUPPORTED_SOURCES[src]["label"]})
            threading.Thread(target=run_fast_source, args=(src,), daemon=True).start()

        total = 0
        while True:
            msg = out.get()
            if msg is None:
                break
            if msg.startswith("event: result"):
                total += 1
            yield msg
        yield f'event: done\ndata: {{"count": {total}, "has_more": {str(has_more_any["flag"]).lower()}}}\n\n'

    @staticmethod
    def _safe_client_search(client, keyword: str, search_url: Any, bucket: list, progress: _NullProgress) -> None:
        try:
            client._search(
                keyword=keyword,
                search_url=search_url,
                request_overrides={},
                song_infos=bucket,
                progress=progress,
            )
        except Exception:
            pass

    def _drain_buckets(
        self, buckets, cursors, source: str, seen_uids: set[str], seen_lock: threading.Lock, emit
    ) -> int:
        emitted = 0
        for i, bucket in enumerate(buckets):
            while cursors[i] < len(bucket):
                song_info = bucket[cursors[i]]
                cursors[i] += 1
                try:
                    payload = self._register_song_info(song_info, source)
                    uid = payload["track_uid"]
                    with seen_lock:
                        if uid in seen_uids:
                            continue
                        seen_uids.add(uid)
                    emit("result", payload)
                    emitted += 1
                except Exception:
                    continue
        return emitted

    # ------------------------------------------------------------------
    # QQ Music Artist / Album / Song Catalog APIs
    # ------------------------------------------------------------------
    def qq_search_singers(self, keyword: str, num: int = 12) -> list[dict[str, Any]]:
        res = _qq_rpc(
            "music.search.SearchCgiService",
            "DoSearchForQQMusicMobile",
            {
                "searchid": QQMusicClientUtils.randomsearchid(),
                "query": keyword,
                "search_type": SearchType.SINGER.value,
                "num_per_page": num,
                "page_num": 1,
                "highlight": 0,
                "grp": 1,
            },
        )
        body = safeextractfromdict(
            res, ["music.search.SearchCgiService.DoSearchForQQMusicMobile", "data", "body"], {}
        ) or {}
        singers = body.get("singer") or []
        results = []
        for s in singers:
            if not isinstance(s, dict):
                continue
            smid = str(s.get("singerMID") or s.get("singer_mid") or s.get("mid") or "")
            sname = str(s.get("singerName") or s.get("singer_name") or s.get("name") or "").strip()
            if not sname:
                continue
            pic = str(s.get("singerPic") or "").strip() or _qq_singer_avatar(smid)
            results.append(
                {
                    "singer_mid": smid,
                    "singer_name": sname,
                    "avatar_url": pic,
                    "album_num": int(s.get("albumNum") or 0),
                    "mv_num": int(s.get("mvNum") or 0),
                }
            )
        return results

    def qq_get_singer_albums(self, singer_mid: str, begin: int = 0, num: int = 40) -> list[dict[str, Any]]:
        res = _qq_rpc(
            "music.musichallAlbum.AlbumListServer",
            "GetAlbumList",
            {"singerMid": singer_mid, "begin": begin, "num": num, "order": 0},
        )
        albums = safeextractfromdict(
            res, ["music.musichallAlbum.AlbumListServer.GetAlbumList", "data", "albumList"], []
        ) or []
        return [
            {
                "album_mid": str(a.get("albumMid") or ""),
                "album_name": str(a.get("albumName") or "未知专辑"),
                "publish_date": str(a.get("publishDate") or ""),
                "album_type": str(a.get("albumType") or ""),
                "singer_name": str(a.get("singerName") or ""),
                "singer_mid": singer_mid,
                "cover_url": _qq_album_cover(str(a.get("albumMid") or "")),
            }
            for a in albums
            if isinstance(a, dict) and a.get("albumMid")
        ]

    def qq_get_album_tracks(self, album_mid: str) -> dict[str, Any]:
        res = _qq_rpc(
            "music.musichallAlbum.AlbumSongList",
            "GetAlbumSongList",
            {"albumMid": album_mid, "begin": 0, "num": 60, "order": 2},
        )
        data = safeextractfromdict(
            res, ["music.musichallAlbum.AlbumSongList.GetAlbumSongList", "data"], {}
        ) or {}
        song_list = data.get("songList") or []
        tracks = []
        album_name = ""
        singer_name = ""
        publish_date = ""
        for item in song_list:
            sinfo = item.get("songInfo") if isinstance(item, dict) else None
            if not isinstance(sinfo, dict):
                continue
            track = self._qq_raw_to_track(sinfo)
            if not album_name:
                album_name = track.get("album") or ""
            if not singer_name:
                singer_name = track.get("singers") or ""
            if not publish_date:
                publish_date = str(safeextractfromdict(sinfo, ["album", "time_public"], "") or "")
            tracks.append(track)
        return {
            "album_mid": album_mid,
            "album_name": album_name,
            "singer_name": singer_name,
            "publish_date": publish_date,
            "cover_url": _qq_album_cover(album_mid),
            "total_num": int(data.get("totalNum") or len(tracks)),
            "tracks": tracks,
        }

    def _schedule_qq_prefetch(self, keyword: str, page: int, num: int = 30) -> None:
        cache_key = (keyword.strip().lower(), int(page), int(num))
        now = time.time()
        with self._reg_lock:
            cached = self._qq_search_cache.get(cache_key)
            if (cached and (now - cached[0] < 180)) or cache_key in self._prefetch_inflight:
                return
            self._prefetch_inflight.add(cache_key)

        def worker():
            try:
                time.sleep(0.4)
                self.qq_fast_search_songs(keyword, page=page, num=num)
            except Exception:
                pass
            finally:
                with self._reg_lock:
                    self._prefetch_inflight.discard(cache_key)

        threading.Thread(target=worker, daemon=True).start()

    def qq_fast_search_songs(
        self, keyword: str, page: int = 1, num: int = 20, singer_mid: str = "", singer_name: str = ""
    ) -> list[dict[str, Any]]:
        cache_key = (keyword.strip().lower(), int(page), int(num))
        now = time.time()
        with self._reg_lock:
            cached = self._qq_search_cache.get(cache_key)
        if cached and (now - cached[0] < 180):
            items = cached[1]
        else:
            res = _qq_rpc(
                "music.search.SearchCgiService",
                "DoSearchForQQMusicMobile",
                {
                    "searchid": QQMusicClientUtils.randomsearchid(),
                    "query": keyword,
                    "search_type": SearchType.SONG.value,
                    "num_per_page": num,
                    "page_num": page,
                    "highlight": 0,
                    "grp": 1,
                },
            )
            items = safeextractfromdict(
                res, ["music.search.SearchCgiService.DoSearchForQQMusicMobile", "data", "body", "item_song"], []
            ) or []
            if items:
                with self._reg_lock:
                    self._qq_search_cache[cache_key] = (now, items)

        tracks = [self._qq_raw_to_track(it) for it in items if isinstance(it, dict)]
        if singer_mid or singer_name:
            # Prioritize tracks actually sung by the target artist
            def matches(t: dict[str, Any]) -> bool:
                if singer_mid and t.get("singer_mid") == singer_mid:
                    return True
                if singer_name and singer_name.lower() in (t.get("singers") or "").lower():
                    return True
                return False

            matched = [t for t in tracks if matches(t)]
            others = [t for t in tracks if not matches(t)]
            tracks = matched + others
        return tracks

    # ------------------------------------------------------------------
    # On-demand track resolution & lyrics (single-flight + parallel race)
    # ------------------------------------------------------------------
    HEALTHY_PARSERS: dict[str, list[str]] = {
        "QQMusicClient": ["_parsewithvkeysapi", "_parsewithcyapi", "_parsewithxunhuisiapi"],
        "NeteaseMusicClient": ["_parsewithjfjtapi", "_parsewithbileizhenapi", "_parsewithbyfunsapi"],
        "KuwoMusicClient": ["_parsewithhaitangwapi", "_parsewithnxinxzapi"],
        "KugouMusicClient": ["_parsewithbakaapi", "_parsewithcocodownloaderapi", "_parsewithjbsouapi"],
        "MiguMusicClient": ["_parsewithofficialapiv1"],
    }

    def prefetch_track_async(self, track_uid: str) -> None:
        """Warm up audio URL & lyrics for an upcoming track in the background."""
        def worker():
            with suppress(Exception):
                self.resolve_track(track_uid, purpose="play")
        threading.Thread(target=worker, daemon=True).start()

    def _resolve_qq_fast_mp3(self, song_mid: str, db_track: dict[str, Any], raw_meta: dict[str, Any] | None) -> SongInfo | None:
        """Resolve 320kbps MP3 (~8-11MB) via vkeys in ~0.45s for instant online playback."""
        if not song_mid:
            return None
        headers = {"User-Agent": QQ_HEADERS["User-Agent"]}
        for quality in (8, 10):
            try:
                resp = self._stream_session.get(
                    f"https://api.vkeys.cn/music/tencent/song/link?mid={song_mid}&quality={quality}",
                    headers=headers,
                    timeout=4.5,
                )
                resp.raise_for_status()
                j = resp.json()
                url = safeextractfromdict(j, ["data", "url"], None)
                if not url or not str(url).startswith("http"):
                    continue
                ext = "mp3" if quality == 8 else "flac"
                # Quick header check or path ext inference
                url_path = str(url).split("?")[0].lower()
                for cand_ext in ("mp3", "m4a", "flac", "ogg", "wav"):
                    if url_path.endswith("." + cand_ext):
                        ext = cand_ext
                        break
                si = SongInfo(
                    raw_data={"search": raw_meta or {}, "download": j, "lyric": {}},
                    source="QQMusicClient",
                    song_name=db_track.get("song_name") or safeextractfromdict(j, ["data", "song"], "未知曲目"),
                    singers=db_track.get("singers") or safeextractfromdict(j, ["data", "singer"], "未知艺人"),
                    album=db_track.get("album") or safeextractfromdict(j, ["data", "album"], ""),
                    ext=ext,
                    file_size=str(safeextractfromdict(j, ["data", "size"], "") or ""),
                    identifier=str(song_mid),
                    duration_s=int(db_track.get("duration_s") or 0),
                    duration=db_track.get("duration") or "",
                    lyric=db_track.get("lyric") or None,
                    cover_url=db_track.get("cover_url") or safeextractfromdict(j, ["data", "cover"], ""),
                    download_url=url,
                    download_url_status={"ok": True, "ext": ext, "download_url": url},
                )
                if si.with_valid_download_url:
                    return si
            except Exception:
                continue
        return None

    def _race_parsers(self, client, source: str, search_result: dict[str, Any]) -> SongInfo | None:
        """Run healthy mirrors concurrently and return the first valid SongInfo."""
        names = [n for n in self.HEALTHY_PARSERS.get(source, []) if hasattr(client, n)]
        if not names:
            return None

        def run_one(name: str) -> SongInfo | None:
            fn = getattr(client, name)
            try:
                si = fn(copy.deepcopy(search_result), {})
                if si and si.with_valid_download_url:
                    return si
            except Exception:
                pass
            return None

        pool = ThreadPoolExecutor(max_workers=min(len(names), 4))
        futures = [pool.submit(run_one, n) for n in names]
        winner: SongInfo | None = None
        try:
            for fut in as_completed(futures, timeout=6.5):
                res = fut.result()
                if res and res.with_valid_download_url:
                    winner = res
                    break
        except Exception:
            pass
        finally:
            pool.shutdown(wait=False, cancel_futures=True)
        return winner

    def resolve_track(
        self, track_uid: str, force_refresh: bool = False, purpose: str = "play"
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        """Return (db_track, runtime_entry_or_None). Single-flight per (track_uid, mode)."""
        db_track = self.db.get_track(track_uid)
        if not db_track:
            with self._reg_lock:
                raw_meta = self._raw_qq_meta.get(track_uid)
            if raw_meta:
                src_guess = track_uid.split("::", 1)[0] if "::" in track_uid else "QQMusicClient"
                db_track = self.db.upsert_track(self._fast_raw_to_track(src_guess, raw_meta))
            else:
                raise ValueError("未找到歌曲记录")

        # If local file already exists and refresh not requested, no remote resolution needed
        if db_track.get("is_downloaded") and not force_refresh:
            return db_track, None

        play_quality = self.db.get_setting("play_quality", "fast")
        mode = "lossless" if (purpose == "download" or play_quality == "lossless") else "fast"
        cache_key = (track_uid, mode)

        def get_cached():
            with self._reg_lock:
                entry = self._resolved.get(cache_key)
                if not entry and mode == "fast":
                    entry = self._resolved.get((track_uid, "any"))
                if entry and (time.time() - entry["resolved_at"] < 900):
                    return entry
            return None

        if not force_refresh:
            cached = get_cached()
            if cached:
                return db_track, cached

        # Single-flight coordination so concurrent /audio & /resolve never duplicate work
        is_leader = False
        with self._inflight_lock:
            ev = self._inflight_resolves.get(cache_key)
            if ev is None:
                ev = threading.Event()
                self._inflight_resolves[cache_key] = ev
                is_leader = True

        if not is_leader:
            ev.wait(timeout=15.0)
            cached = get_cached()
            if cached:
                return self.db.get_track(track_uid) or db_track, cached

        try:
            return self._do_resolve_track(track_uid, db_track, mode)
        finally:
            if is_leader:
                with self._inflight_lock:
                    done_ev = self._inflight_resolves.pop(cache_key, None)
                if done_ev:
                    done_ev.set()

    def _do_resolve_track(
        self, track_uid: str, db_track: dict[str, Any], mode: str
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        source = db_track.get("source") or "QQMusicClient"
        if source not in SUPPORTED_SOURCES:
            source = "QQMusicClient"
        client = self._get_client(source)

        with self._reg_lock:
            raw_meta = self._raw_qq_meta.get(track_uid)

        song_info: SongInfo | None = None

        # 0. Fast-start 320k MP3 for QQ online playback
        if source == "QQMusicClient" and mode == "fast" and db_track.get("identifier"):
            song_info = self._resolve_qq_fast_mp3(db_track["identifier"], db_track, raw_meta)

        # 1. Parallel healthy-parser race from raw search item
        if (not song_info or not song_info.with_valid_download_url) and (
            raw_meta or (source == "QQMusicClient" and db_track.get("identifier"))
        ):
            search_result = copy.deepcopy(raw_meta) if raw_meta else {"mid": db_track["identifier"]}
            song_info = self._race_parsers(client, source, search_result)
            if (not song_info or not song_info.with_valid_download_url) and hasattr(client, "_parsewithofficialapiv1"):
                with suppress(Exception):
                    cand = client._parsewithofficialapiv1(
                        search_result=search_result,
                        song_info_flac=song_info,
                        lossless_quality_is_sufficient=False,
                        request_overrides={},
                    )
                    if cand and cand.with_valid_download_url:
                        song_info = cand
            if (
                (not song_info or not song_info.with_valid_download_url)
                and source == "QQMusicClient"
                and mode != "fast"
                and db_track.get("identifier")
            ):
                song_info = self._resolve_qq_fast_mp3(db_track["identifier"], db_track, raw_meta)

        if song_info and song_info.with_valid_download_url:
            if not song_info.song_name and db_track.get("song_name"):
                song_info.song_name = db_track["song_name"]
            if not song_info.singers and db_track.get("singers"):
                song_info.singers = db_track["singers"]
            if not song_info.album and db_track.get("album"):
                song_info.album = db_track["album"]
            if not song_info.cover_url and db_track.get("cover_url"):
                song_info.cover_url = db_track["cover_url"]
            if not song_info.identifier and db_track.get("identifier"):
                song_info.identifier = db_track["identifier"]
            if source == "QQMusicClient" and (not song_info.lyric or song_info.lyric in {"NULL", "null", "None", "none"}):
                song_info.lyric = self._fetch_qq_lyric(db_track["identifier"]) or db_track.get("lyric") or ""
            updated = self._register_song_info(song_info, source)
            with self._reg_lock:
                entry = self._resolved.get((updated["track_uid"], "any"))
                self._resolved[(updated["track_uid"], mode)] = entry
                self._resolved[(track_uid, mode)] = entry
                self._resolved[(track_uid, "any")] = entry
            return updated, entry

        # 2. Version-aware cross-source fallback (Kuwo -> QQ -> Netease -> Kugou)
        # Prioritizes Kuwo studio catalog before Netease so studio album tracks never
        # silently fall back to Netease Live concert versions when studio tracks exist.
        query = f"{db_track.get('song_name', '')} {db_track.get('singers', '')}".strip()
        fallback_order = [
            s for s in ("KuwoMusicClient", "QQMusicClient", "NeteaseMusicClient", "KugouMusicClient") if s != source
        ]
        for fb_src in fallback_order:
            try:
                candidates = self.fast_search_source(fb_src, query, page=1, num=8)
                if not candidates:
                    continue
                scored: list[tuple[int, dict[str, Any]]] = []
                for c in candidates:
                    ok, sc = _score_fallback_candidate(db_track, c)
                    if ok:
                        scored.append((sc, c))
                if not scored:
                    continue
                scored.sort(key=lambda item: item[0], reverse=True)
                for _, cand in scored[:3]:
                    with self._reg_lock:
                        cand_raw = self._raw_qq_meta.get(cand["track_uid"])
                    fb_song = None
                    if fb_src == "QQMusicClient" and mode == "fast" and cand.get("identifier"):
                        fb_song = self._resolve_qq_fast_mp3(cand["identifier"], cand, cand_raw)
                    if not fb_song and cand_raw:
                        fb_song = self._race_parsers(self._get_client(fb_src), fb_src, cand_raw)
                    if (
                        (not fb_song or not fb_song.with_valid_download_url)
                        and fb_src == "QQMusicClient"
                        and mode != "fast"
                        and cand.get("identifier")
                    ):
                        fb_song = self._resolve_qq_fast_mp3(cand["identifier"], cand, cand_raw)
                    if fb_song and fb_song.with_valid_download_url:
                        if _is_live_version(getattr(fb_song, "song_name", ""), getattr(fb_song, "album", "")) != _is_live_version(
                            db_track.get("song_name", ""), db_track.get("album", "")
                        ):
                            continue
                        if not fb_song.song_name:
                            fb_song.song_name = db_track.get("song_name")
                        if not fb_song.singers:
                            fb_song.singers = db_track.get("singers")
                        if not fb_song.cover_url:
                            fb_song.cover_url = db_track.get("cover_url")
                        if fb_src == "QQMusicClient" and (not fb_song.lyric or fb_song.lyric in {"NULL", "null", "None", "none"}):
                            fb_song.lyric = self._fetch_qq_lyric(cand.get("identifier", "")) or db_track.get("lyric") or ""
                        updated = self._register_song_info(fb_song, fb_src)
                        with self._reg_lock:
                            entry = self._resolved.get((updated["track_uid"], "any"))
                            self._resolved[(track_uid, mode)] = entry
                            self._resolved[(track_uid, "any")] = entry
                        return updated, entry
            except Exception:
                continue

        target_kind = "现场" if _is_live_version(db_track.get("song_name", ""), db_track.get("album", "")) else "原版"
        raise RuntimeError(f"暂无法解析《{db_track.get('song_name')}》匹配的{target_kind}音源")

    def _fetch_qq_lyric(self, song_mid: str) -> str:
        if not song_mid:
            return ""
        # Official QQ lyric endpoint
        with suppress(Exception):
            resp = requests.get(
                "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg",
                headers={"Referer": "https://y.qq.com/portal/player.html", "User-Agent": QQ_HEADERS["User-Agent"]},
                params={
                    "songmid": str(song_mid),
                    "g_tk": "5381",
                    "loginUin": "0",
                    "hostUin": "0",
                    "format": "json",
                    "inCharset": "utf8",
                    "outCharset": "utf-8",
                    "platform": "yqq",
                },
                timeout=8,
            )
            resp.raise_for_status()
            raw_b64 = resp2json(resp).get("lyric") or ""
            if raw_b64:
                lyric = cleanlrc(base64.b64decode(raw_b64).decode("utf-8", errors="ignore"))
                if lyric and lyric not in {"NULL", "null", "None", "none"}:
                    return lyric
        # Fallback vkeys lyric endpoint
        with suppress(Exception):
            resp = requests.get(
                f"https://api.vkeys.cn/v2/music/tencent/lyric?mid={song_mid}",
                headers={"User-Agent": QQ_HEADERS["User-Agent"]},
                timeout=8,
            )
            resp.raise_for_status()
            lyric = cleanlrc(safeextractfromdict(resp2json(resp), ["data", "lrc"], "") or "")
            if lyric and lyric not in {"NULL", "null", "None", "none"}:
                return lyric
        return ""

    def get_lyric(self, track_uid: str) -> str:
        track = self.db.get_track(track_uid)
        if not track:
            return ""
        if (track.get("lyric") or "").strip():
            return track["lyric"]
        # 1. Check .lrc sidecar file
        lrc_path = track.get("lrc_path") or ""
        local_path = track.get("local_path") or ""
        if not lrc_path and local_path:
            candidate = os.path.splitext(local_path)[0] + ".lrc"
            if os.path.isfile(candidate):
                lrc_path = candidate
        if lrc_path and os.path.isfile(lrc_path):
            with suppress(Exception):
                with open(lrc_path, "r", encoding="utf-8", errors="ignore") as fp:
                    text = fp.read().strip()
                if text:
                    self.db.upsert_track({**track, "lyric": text, "lrc_path": lrc_path})
                    return text
        # 2. Check embedded audio tags
        if local_path and os.path.isfile(local_path):
            with suppress(Exception):
                audio = MutagenFile(local_path)
                if audio and audio.tags:
                    for key in ("LYRICS", "\xa9lyr"):
                        if key in audio.tags and audio.tags[key]:
                            val = audio.tags[key][0]
                            text = str(val).strip()
                            if text:
                                self.db.upsert_track({**track, "lyric": text})
                                return text
                    for k, v in audio.tags.items():
                        if str(k).startswith("USLT"):
                            text = str(getattr(v, "text", v)).strip()
                            if text:
                                self.db.upsert_track({**track, "lyric": text})
                                return text
        # 3. Fetch online if QQMusicClient
        if track.get("source") == "QQMusicClient" and track.get("identifier"):
            lyric = self._fetch_qq_lyric(track["identifier"])
            if lyric:
                self.db.upsert_track({**track, "lyric": lyric})
                return lyric
        return ""

    # ------------------------------------------------------------------
    # Chunked local downloads with ID3/FLAC/LRC writing
    # ------------------------------------------------------------------
    def find_active_download(self, track_uid: str) -> str | None:
        with self._dl_lock:
            for did, rec in self._downloads.items():
                if rec.get("track_uid") == track_uid and rec.get("status") in ("queued", "resolving", "downloading"):
                    return did
        return None

    def start_download_checked(self, track_uid: str) -> dict[str, Any]:
        track = self.db.get_track(track_uid)
        if track and track.get("is_downloaded"):
            return {"download_id": None, "skipped": "downloaded"}
        active_id = self.find_active_download(track_uid)
        if active_id:
            return {"download_id": active_id, "skipped": "downloading"}
        download_id = uuid.uuid4().hex[:16]
        self._set_dl(download_id, track_uid=track_uid, status="queued", downloaded=0, total=0, speed=0)
        threading.Thread(target=self._run_download, args=(download_id, track_uid), daemon=True).start()
        return {"download_id": download_id, "skipped": None}

    def start_download(self, track_uid: str) -> str:
        res = self.start_download_checked(track_uid)
        if res["download_id"]:
            return res["download_id"]
        download_id = uuid.uuid4().hex[:16]
        track = self.db.get_track(track_uid) or {}
        lpath = track.get("local_path") or ""
        size = os.path.getsize(lpath) if lpath and os.path.isfile(lpath) else 0
        self._set_dl(
            download_id,
            track_uid=track_uid,
            status="done",
            name=os.path.basename(lpath) if lpath else track.get("song_name", track_uid),
            path=lpath,
            downloaded=size,
            total=size,
            speed=0,
            track=track,
        )
        return download_id

    def get_download(self, download_id: str) -> dict[str, Any]:
        with self._dl_lock:
            return dict(self._downloads.get(download_id, {}))

    def list_downloads(self) -> list[dict[str, Any]]:
        with self._dl_lock:
            items = list(self._downloads.values())
        items.sort(key=lambda x: x.get("updated", 0), reverse=True)
        return items[:50]

    def _set_dl(self, download_id: str, **fields) -> None:
        with self._dl_lock:
            rec = self._downloads.setdefault(download_id, {"download_id": download_id})
            rec["download_id"] = download_id
            rec.update(fields)
            rec["updated"] = time.time()

    def _run_download(self, download_id: str, track_uid: str) -> None:
        try:
            self._set_dl(download_id, status="resolving")
            track = self.db.get_track(track_uid)
            if track and track.get("is_downloaded"):
                self._set_dl(
                    download_id,
                    status="done",
                    name=os.path.basename(track["local_path"]),
                    path=track["local_path"],
                    downloaded=os.path.getsize(track["local_path"]),
                    total=os.path.getsize(track["local_path"]),
                    speed=0,
                    track=track,
                )
                return

            # If already cached from complete playback, move directly from cache_dir -> download_dir!
            cached_path = (track or {}).get("cached_path") or ""
            if cached_path and os.path.isfile(cached_path):
                source = track.get("source") or "QQMusicClient"
                sub_dir = os.path.join(self.download_dir, SUPPORTED_SOURCES.get(source, {}).get("short", source))
                os.makedirs(sub_dir, exist_ok=True)
                ext = (os.path.splitext(cached_path)[1].lstrip(".") or track.get("ext") or "mp3").lower()
                fname = f"{_safe_filename(track.get('song_name'))} - {_safe_filename(track.get('singers'))}.{ext}"
                target_path = os.path.join(sub_dir, fname)
                shutil.move(cached_path, target_path)
                done = os.path.getsize(target_path)

                lrc_path = ""
                lyric_txt = track.get("lyric") or self.get_lyric(track_uid)
                if lyric_txt:
                    lrc_candidate = os.path.splitext(target_path)[0] + ".lrc"
                    with suppress(OSError):
                        with open(lrc_candidate, "w", encoding="utf-8") as lfp:
                            lfp.write(lyric_txt)
                        lrc_path = lrc_candidate

                updated_track = self.db.upsert_track(
                    {
                        **track,
                        "ext": ext,
                        "file_size": SongInfoUtils.byte2mb(done),
                        "local_path": target_path,
                        "lrc_path": lrc_path,
                        "cached_path": "",
                    }
                )
                self._set_dl(
                    download_id,
                    status="done",
                    from_cache=True,
                    downloaded=done,
                    total=done,
                    speed=0,
                    name=fname,
                    path=target_path,
                    track=updated_track,
                )
                return

            track, entry = self.resolve_track(track_uid, force_refresh=False, purpose="download")
            if track.get("is_downloaded"):
                self._set_dl(
                    download_id,
                    status="done",
                    name=os.path.basename(track["local_path"]),
                    path=track["local_path"],
                    downloaded=os.path.getsize(track["local_path"]),
                    total=os.path.getsize(track["local_path"]),
                    speed=0,
                    track=track,
                )
                return
            if not entry:
                track, entry = self.resolve_track(track_uid, force_refresh=True, purpose="download")
            song: SongInfo = entry["song_info"]
            url = getattr(song, "download_url", None)
            if not isinstance(url, str) or not url.startswith("http"):
                self._set_dl(download_id, status="error", message="该曲目暂无可用下载地址")
                return

            source = entry["source"]
            sub_dir = os.path.join(self.download_dir, SUPPORTED_SOURCES.get(source, {}).get("short", source))
            os.makedirs(sub_dir, exist_ok=True)
            ext = (str(song.ext or track.get("ext") or "mp3")).lstrip(".").lower()
            fname = f"{_safe_filename(track.get('song_name'))} - {_safe_filename(track.get('singers'))}.{ext}"
            target_path = os.path.join(sub_dir, fname)
            tmp_path = target_path + ".part"

            with requests.get(
                url,
                headers=entry.get("headers") or {},
                cookies=entry.get("cookies") or {},
                stream=True,
                timeout=(10, 30),
                verify=False,
            ) as resp:
                resp.raise_for_status()
                total = int(float(resp.headers.get("Content-Length", 0) or 0))
                if total <= 0:
                    total = int(getattr(song, "file_size_bytes", 0) or 0)
                self._set_dl(
                    download_id,
                    status="downloading",
                    total=total,
                    downloaded=0,
                    name=fname,
                    path=target_path,
                    track_uid=track["track_uid"],
                )
                done = 0
                last_ts = time.time()
                last_bytes = 0
                with open(tmp_path, "wb") as fp:
                    for chunk in resp.iter_content(chunk_size=256 * 1024):
                        if not chunk:
                            continue
                        fp.write(chunk)
                        done += len(chunk)
                        now = time.time()
                        if now - last_ts >= 0.25:
                            speed = (done - last_bytes) / max(now - last_ts, 0.001)
                            self._set_dl(download_id, downloaded=done, total=total, speed=speed)
                            last_ts, last_bytes = now, done

            os.replace(tmp_path, target_path)

            # Embed lyrics, cover, and basic ID3/FLAC tags using musicdl's helper
            song_copy = copy.copy(song)
            song_copy._save_path = target_path
            if not getattr(song_copy, "lyric", None) and track.get("lyric"):
                song_copy.lyric = track["lyric"]
            with suppress(Exception):
                SongInfoUtils.savelyricsthenwritetagstoaudio(song_copy, overwrite=False)

            lrc_candidate = os.path.splitext(target_path)[0] + ".lrc"
            lrc_path = lrc_candidate if os.path.isfile(lrc_candidate) else ""
            updated_track = self.db.upsert_track(
                {
                    **track,
                    "ext": ext,
                    "file_size": SongInfoUtils.byte2mb(done),
                    "local_path": target_path,
                    "lrc_path": lrc_path,
                }
            )
            self._set_dl(
                download_id,
                status="done",
                downloaded=done,
                total=total or done,
                speed=0,
                name=fname,
                path=target_path,
                track=updated_track,
            )
        except Exception as err:
            self._set_dl(download_id, status="error", message=str(err))
