"""
SQLite persistence layer for the desktop music player.

Stores canonical track metadata, local downloaded files, user-created playlists,
and favorite artists with their curated personal artist tracks.
"""
from __future__ import annotations

import os
import re
import sqlite3
import threading
import time
from contextlib import contextmanager
from typing import Any


_DB_LIVE_RE = re.compile(
    r"([(\[（【]\s*live\b|\blive\s*[)\]）】]|\blive\s+(?:in|at|from)\b|\blive\s*$|live版|演唱会|现场版?|音乐会|巡回|\bconcert\b|\bunplugged\b)",
    re.IGNORECASE,
)
_DB_ALT_RE = re.compile(
    r"(伴奏|消音|纯音乐版|无损伴奏|\binstrumental\b|\bkaraoke\b|\bktv\b|dj版|\bdj\b|\bremix\b|翻唱|\bcover\b|铃声|试听版?)",
    re.IGNORECASE,
)
_DB_PAREN_STRIP_RE = re.compile(
    r"\s*[(\[（【][^)\]）】]*(?:live|现场|演唱会|音乐会|remix|dj|伴奏|cover|remaster|重制|版|feat\.?|ft\.?)[^)\]）】]*[)\]）】]",
    re.IGNORECASE,
)
_DB_PUNCT_RE = re.compile(r"[\s\-_·.,，。'\"!！?？:：;；/\\&、()（）\[\]【】《》]+")


def _canon_db_text(val: Any) -> str:
    s = str(val or "").strip()
    if s.lower() in {"null", "none", "—"}:
        return ""
    return _DB_PUNCT_RE.sub("", s.lower())


def _core_db_song(val: Any) -> str:
    s = str(val or "").strip()
    if s.lower() in {"null", "none", "—"}:
        return ""
    stripped = _DB_PAREN_STRIP_RE.sub("", s)
    return _DB_PUNCT_RE.sub("", stripped.lower())


def _db_is_live(song_name: Any, album: Any = "") -> bool:
    combined = f"{song_name or ''} {album or ''}".strip()
    return bool(combined and _DB_LIVE_RE.search(combined))


def _db_is_alt(song_name: Any, album: Any = "") -> bool:
    combined = f"{song_name or ''} {album or ''}".strip()
    return bool(combined and _DB_ALT_RE.search(combined))


def _db_artist_tokens(singers: Any) -> set[str]:
    raw = str(singers or "").strip().lower()
    if not raw or raw in {"未知艺人", "群星", "various artists"}:
        return set()
    parts = [p.strip() for p in re.split(r"[,/、&]+|\band\b|\bfeat\.?\b|\bft\.?\b", raw) if p.strip()]
    return {_DB_PUNCT_RE.sub("", p) for p in parts if _DB_PUNCT_RE.sub("", p)}


class MusicDatabase:
    """Thread-safe SQLite store for playlists, favorite artists, tracks, and settings."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        os.makedirs(os.path.dirname(db_path), exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()

    @contextmanager
    def _conn(self):
        with self._lock:
            conn = sqlite3.connect(self.db_path, check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON")
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def _init_schema(self) -> None:
        with self._conn() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS tracks (
                    track_uid TEXT PRIMARY KEY,
                    source TEXT NOT NULL,
                    source_label TEXT DEFAULT '',
                    identifier TEXT DEFAULT '',
                    song_name TEXT NOT NULL,
                    singers TEXT DEFAULT '',
                    singer_mid TEXT DEFAULT '',
                    album TEXT DEFAULT '',
                    album_mid TEXT DEFAULT '',
                    ext TEXT DEFAULT '',
                    file_size TEXT DEFAULT '',
                    duration_s INTEGER DEFAULT 0,
                    duration TEXT DEFAULT '',
                    cover_url TEXT DEFAULT '',
                    lyric TEXT DEFAULT '',
                    local_path TEXT DEFAULT '',
                    lrc_path TEXT DEFAULT '',
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS playlists (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    description TEXT DEFAULT '',
                    cover_url TEXT DEFAULT '',
                    created_at REAL NOT NULL,
                    updated_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS playlist_tracks (
                    playlist_id INTEGER NOT NULL,
                    track_uid TEXT NOT NULL,
                    position INTEGER NOT NULL DEFAULT 0,
                    added_at REAL NOT NULL,
                    PRIMARY KEY (playlist_id, track_uid),
                    FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
                    FOREIGN KEY (track_uid) REFERENCES tracks(track_uid) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS favorite_artists (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    singer_key TEXT UNIQUE NOT NULL,
                    singer_mid TEXT DEFAULT '',
                    singer_name TEXT NOT NULL,
                    avatar_url TEXT DEFAULT '',
                    album_count INTEGER DEFAULT 0,
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS favorite_artist_tracks (
                    artist_id INTEGER NOT NULL,
                    track_uid TEXT NOT NULL,
                    position INTEGER NOT NULL DEFAULT 0,
                    added_at REAL NOT NULL,
                    PRIMARY KEY (artist_id, track_uid),
                    FOREIGN KEY (artist_id) REFERENCES favorite_artists(id) ON DELETE CASCADE,
                    FOREIGN KEY (track_uid) REFERENCES tracks(track_uid) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )
            for tbl in ("playlists", "favorite_artists"):
                try:
                    conn.execute(f"ALTER TABLE {tbl} ADD COLUMN position INTEGER NOT NULL DEFAULT 0")
                except sqlite3.OperationalError:
                    pass
            try:
                conn.execute("ALTER TABLE tracks ADD COLUMN cached_path TEXT DEFAULT ''")
            except sqlite3.OperationalError:
                pass
            # Ensure default playlists / settings exist on first run
            cur = conn.execute("SELECT COUNT(*) AS cnt FROM playlists")
            if cur.fetchone()["cnt"] == 0:
                now = time.time()
                conn.execute(
                    "INSERT INTO playlists (name, description, cover_url, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                    ("我喜欢的音乐", "收藏的心动旋律", "", now, now),
                )
            for key, default_val in (
                ("default_source", "QQMusicClient"),
                ("auto_load_more", "true"),
                ("auto_load_dwell_ms", "1500"),
                ("play_quality", "fast"),
                ("storage_root", ""),
                ("cache_limit_gb", "10"),
                ("minimize_to_tray", "true"),
                ("auto_evict_cache", "true"),
            ):
                conn.execute(
                    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                    (key, default_val),
                )
            self._merge_duplicate_favorite_artists(conn)

    @staticmethod
    def make_track_uid(source: str, identifier: str, song_name: str = "", singers: str = "") -> str:
        ident = (identifier or "").strip()
        if ident:
            return f"{source}::{ident}"
        return f"{source}::{song_name.strip()}::{singers.strip()}"

    def upsert_track(self, track: dict[str, Any]) -> dict[str, Any]:
        now = time.time()
        source = str(track.get("source") or "QQMusicClient")
        identifier = str(track.get("identifier") or "")
        song_name = str(track.get("song_name") or "未知曲目")
        singers = str(track.get("singers") or "未知艺人")
        track_uid = str(track.get("track_uid") or self.make_track_uid(source, identifier, song_name, singers))

        with self._conn() as conn:
            existing = conn.execute("SELECT * FROM tracks WHERE track_uid = ?", (track_uid,)).fetchone()
            existing_dict = dict(existing) if existing else {}

            def pick(key: str, default: Any = "") -> Any:
                val = track.get(key)
                if val not in (None, "", 0):
                    return val
                return existing_dict.get(key, default)

            row = {
                "track_uid": track_uid,
                "source": source,
                "source_label": pick("source_label", source),
                "identifier": identifier or existing_dict.get("identifier", ""),
                "song_name": song_name,
                "singers": singers,
                "singer_mid": pick("singer_mid", ""),
                "album": pick("album", ""),
                "album_mid": pick("album_mid", ""),
                "ext": str(pick("ext", "")).lower().lstrip("."),
                "file_size": pick("file_size", ""),
                "duration_s": int(pick("duration_s", 0) or 0),
                "duration": pick("duration", ""),
                "cover_url": pick("cover_url", ""),
                "lyric": pick("lyric", ""),
                "local_path": pick("local_path", ""),
                "lrc_path": pick("lrc_path", ""),
                "cached_path": track["cached_path"] if "cached_path" in track else existing_dict.get("cached_path", ""),
                "created_at": existing_dict.get("created_at", now),
                "updated_at": now,
            }
            conn.execute(
                """
                INSERT INTO tracks (
                    track_uid, source, source_label, identifier, song_name, singers,
                    singer_mid, album, album_mid, ext, file_size, duration_s, duration,
                    cover_url, lyric, local_path, lrc_path, cached_path, created_at, updated_at
                ) VALUES (
                    :track_uid, :source, :source_label, :identifier, :song_name, :singers,
                    :singer_mid, :album, :album_mid, :ext, :file_size, :duration_s, :duration,
                    :cover_url, :lyric, :local_path, :lrc_path, :cached_path, :created_at, :updated_at
                )
                ON CONFLICT(track_uid) DO UPDATE SET
                    source_label = excluded.source_label,
                    identifier = excluded.identifier,
                    song_name = excluded.song_name,
                    singers = excluded.singers,
                    singer_mid = excluded.singer_mid,
                    album = excluded.album,
                    album_mid = excluded.album_mid,
                    ext = excluded.ext,
                    file_size = excluded.file_size,
                    duration_s = excluded.duration_s,
                    duration = excluded.duration,
                    cover_url = excluded.cover_url,
                    lyric = excluded.lyric,
                    local_path = excluded.local_path,
                    lrc_path = excluded.lrc_path,
                    cached_path = excluded.cached_path,
                    updated_at = excluded.updated_at
                """,
                row,
            )
        return self.get_track(track_uid) or row

    def get_track(self, track_uid: str) -> dict[str, Any] | None:
        with self._conn() as conn:
            row = conn.execute("SELECT * FROM tracks WHERE track_uid = ?", (track_uid,)).fetchone()
            if not row:
                return None
            enriched = self._enrich_track(dict(row))
            if not enriched["is_downloaded"]:
                self._attach_local_equivalents(conn, [enriched])
            return enriched

    @staticmethod
    def _enrich_track(row: dict[str, Any]) -> dict[str, Any]:
        local_path = row.get("local_path") or ""
        cached_path = row.get("cached_path") or ""
        row["is_downloaded"] = bool(local_path and os.path.isfile(local_path))
        row["is_cached"] = bool(cached_path and os.path.isfile(cached_path))
        row["has_lyric"] = bool((row.get("lyric") or "").strip())
        ext = (row.get("ext") or "").lower().lstrip(".")
        row["lossless"] = ext in {"flac", "wav", "ape", "alac"}
        if row["is_downloaded"] and not row.get("downloaded_from_uid"):
            row["downloaded_from_uid"] = row.get("track_uid") or ""
        return row

    def _build_downloaded_index(
        self, conn: sqlite3.Connection
    ) -> tuple[dict[tuple[str, bool, bool], list[dict[str, Any]]], dict[tuple[str, bool, bool], list[dict[str, Any]]]]:
        rows = conn.execute("SELECT * FROM tracks WHERE local_path != '' ORDER BY updated_at DESC").fetchall()
        exact_idx: dict[tuple[str, bool, bool], list[dict[str, Any]]] = {}
        core_idx: dict[tuple[str, bool, bool], list[dict[str, Any]]] = {}
        for r in rows:
            item = self._enrich_track(dict(r))
            if not item["is_downloaded"]:
                continue
            item["_artists"] = _db_artist_tokens(item.get("singers"))
            item["_album_norm"] = _canon_db_text(item.get("album"))
            is_live = _db_is_live(item.get("song_name"), item.get("album"))
            is_alt = _db_is_alt(item.get("song_name"), item.get("album"))
            exact_key = (_canon_db_text(item.get("song_name")), is_live, is_alt)
            core_key = (_core_db_song(item.get("song_name")), is_live, is_alt)
            if exact_key[0]:
                exact_idx.setdefault(exact_key, []).append(item)
            if core_key[0]:
                core_idx.setdefault(core_key, []).append(item)
        return exact_idx, core_idx

    def _attach_local_equivalents(self, conn: sqlite3.Connection, tracks: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not tracks or not any(not t.get("is_downloaded") for t in tracks):
            return tracks
        exact_idx, core_idx = self._build_downloaded_index(conn)
        if not exact_idx and not core_idx:
            return tracks

        for t in tracks:
            if t.get("is_downloaded"):
                continue
            s_name = t.get("song_name") or ""
            s_album = t.get("album") or ""
            is_live = _db_is_live(s_name, s_album)
            is_alt = _db_is_alt(s_name, s_album)
            t_artists = _db_artist_tokens(t.get("singers"))
            t_alb_norm = _canon_db_text(s_album)

            pool = exact_idx.get((_canon_db_text(s_name), is_live, is_alt)) or core_idx.get(
                (_core_db_song(s_name), is_live, is_alt)
            )
            if not pool:
                continue

            best_match: dict[str, Any] | None = None
            best_score = -1
            for cand in pool:
                c_artists = cand.get("_artists") or set()
                if t_artists and c_artists:
                    if not any(ta in ca or ca in ta for ta in t_artists for ca in c_artists):
                        continue
                score = 10
                if cand.get("lossless"):
                    score += 20
                if t_alb_norm and cand.get("_album_norm") and (
                    t_alb_norm == cand["_album_norm"]
                    or t_alb_norm in cand["_album_norm"]
                    or cand["_album_norm"] in t_alb_norm
                ):
                    score += 30
                if score > best_score:
                    best_score = score
                    best_match = cand

            if best_match:
                t["is_downloaded"] = True
                t["local_path"] = best_match["local_path"]
                t["lrc_path"] = t.get("lrc_path") or best_match.get("lrc_path") or ""
                t["downloaded_from_uid"] = best_match["track_uid"]
                if best_match.get("ext"):
                    t["ext"] = best_match["ext"]
                    t["lossless"] = best_match.get("lossless", False)
                if best_match.get("file_size"):
                    t["file_size"] = best_match["file_size"]
                if not (t.get("lyric") or "").strip() and (best_match.get("lyric") or "").strip():
                    t["lyric"] = best_match["lyric"]
                    t["has_lyric"] = True
        return tracks

    def enrich_tracks_list(self, tracks: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Attach local downloaded equivalents to transient search/album track dicts."""
        if not tracks:
            return tracks
        with self._conn() as conn:
            self._attach_local_equivalents(conn, tracks)
        return tracks

    def set_track_cached_path(self, track_uid: str, cached_path: str) -> None:
        with self._conn() as conn:
            conn.execute(
                "UPDATE tracks SET cached_path = ?, updated_at = ? WHERE track_uid = ?",
                (cached_path, time.time(), track_uid),
            )

    def clear_all_cached_paths(self) -> None:
        with self._conn() as conn:
            conn.execute(
                "UPDATE tracks SET cached_path = '', updated_at = ? WHERE cached_path != ''",
                (time.time(),),
            )

    def clear_cached_path_by_file(self, cached_path: str) -> None:
        with self._conn() as conn:
            conn.execute(
                "UPDATE tracks SET cached_path = '', updated_at = ? WHERE cached_path = ?",
                (time.time(), cached_path),
            )

    def prune_missing_local_paths(self) -> int:
        pruned = 0
        with self._conn() as conn:
            rows = conn.execute("SELECT track_uid, local_path FROM tracks WHERE local_path != ''").fetchall()
            now = time.time()
            for r in rows:
                lp = r["local_path"] or ""
                if not lp or not os.path.isfile(lp):
                    conn.execute(
                        "UPDATE tracks SET local_path = '', lrc_path = '', updated_at = ? WHERE track_uid = ?",
                        (now, r["track_uid"]),
                    )
                    pruned += 1
        return pruned

    def list_local_tracks(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM tracks WHERE local_path != '' ORDER BY updated_at DESC"
            ).fetchall()
        result = []
        for r in rows:
            item = self._enrich_track(dict(r))
            if item["is_downloaded"]:
                result.append(item)
        return result

    def delete_local_track(self, track_uid: str, remove_file: bool = True) -> bool:
        track = self.get_track(track_uid)
        if not track:
            return False
        local_path = track.get("local_path") or ""
        real_uid = track.get("downloaded_from_uid") or track_uid
        if remove_file:
            for p in (local_path, track.get("lrc_path")):
                if p and os.path.isfile(p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass
        with self._conn() as conn:
            if local_path:
                conn.execute(
                    "UPDATE tracks SET local_path = '', lrc_path = '', updated_at = ? WHERE track_uid IN (?, ?) OR local_path = ?",
                    (time.time(), track_uid, real_uid, local_path),
                )
            else:
                conn.execute(
                    "UPDATE tracks SET local_path = '', lrc_path = '', updated_at = ? WHERE track_uid IN (?, ?)",
                    (time.time(), track_uid, real_uid),
                )
        return True

    # ------------------------------------------------------------------
    # Playlists
    # ------------------------------------------------------------------
    def list_playlists(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                """
                SELECT p.*, COUNT(pt.track_uid) AS track_count,
                       COALESCE(NULLIF(p.cover_url, ''), (
                           SELECT t.cover_url FROM playlist_tracks pt2
                           JOIN tracks t ON t.track_uid = pt2.track_uid
                           WHERE pt2.playlist_id = p.id AND t.cover_url != ''
                           ORDER BY pt2.position ASC, pt2.added_at DESC LIMIT 1
                       ), '') AS display_cover
                FROM playlists p
                LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
                GROUP BY p.id
                ORDER BY p.position ASC, p.id ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def reorder_playlists(self, ordered_ids: list[int]) -> None:
        with self._conn() as conn:
            for pos, pid in enumerate(ordered_ids):
                conn.execute("UPDATE playlists SET position = ? WHERE id = ?", (pos, int(pid)))

    def create_playlist(self, name: str, description: str = "") -> dict[str, Any]:
        now = time.time()
        with self._conn() as conn:
            cur = conn.execute(
                "INSERT INTO playlists (name, description, cover_url, created_at, updated_at) VALUES (?, ?, '', ?, ?)",
                (name.strip(), description.strip(), now, now),
            )
            pid = cur.lastrowid
        return self.get_playlist(pid)

    def rename_playlist(self, playlist_id: int, name: str, description: str | None = None) -> dict[str, Any] | None:
        now = time.time()
        with self._conn() as conn:
            if description is None:
                conn.execute(
                    "UPDATE playlists SET name = ?, updated_at = ? WHERE id = ?",
                    (name.strip(), now, playlist_id),
                )
            else:
                conn.execute(
                    "UPDATE playlists SET name = ?, description = ?, updated_at = ? WHERE id = ?",
                    (name.strip(), description.strip(), now, playlist_id),
                )
        return self.get_playlist(playlist_id)

    def delete_playlist(self, playlist_id: int) -> bool:
        with self._conn() as conn:
            cur = conn.execute("DELETE FROM playlists WHERE id = ?", (playlist_id,))
            return cur.rowcount > 0

    def get_playlist(self, playlist_id: int) -> dict[str, Any] | None:
        with self._conn() as conn:
            pl = conn.execute("SELECT * FROM playlists WHERE id = ?", (playlist_id,)).fetchone()
            if not pl:
                return None
            tracks = conn.execute(
                """
                SELECT t.*, pt.position, pt.added_at
                FROM playlist_tracks pt
                JOIN tracks t ON t.track_uid = pt.track_uid
                WHERE pt.playlist_id = ?
                ORDER BY pt.position ASC, pt.added_at ASC
                """,
                (playlist_id,),
            ).fetchall()
            result = dict(pl)
            enriched = [self._enrich_track(dict(t)) for t in tracks]
            self._attach_local_equivalents(conn, enriched)
            result["tracks"] = enriched
            result["track_count"] = len(enriched)
            result["display_cover"] = result.get("cover_url") or next(
                (t["cover_url"] for t in enriched if t.get("cover_url")), ""
            )
            return result

    def add_track_to_playlist(self, playlist_id: int, track: dict[str, Any]) -> dict[str, Any]:
        saved = self.upsert_track(track)
        now = time.time()
        with self._conn() as conn:
            row = conn.execute(
                "SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM playlist_tracks WHERE playlist_id = ?",
                (playlist_id,),
            ).fetchone()
            next_pos = row["next_pos"] if row else 0
            conn.execute(
                """
                INSERT OR IGNORE INTO playlist_tracks (playlist_id, track_uid, position, added_at)
                VALUES (?, ?, ?, ?)
                """,
                (playlist_id, saved["track_uid"], next_pos, now),
            )
            conn.execute("UPDATE playlists SET updated_at = ? WHERE id = ?", (now, playlist_id))
        return saved

    def remove_track_from_playlist(self, playlist_id: int, track_uid: str) -> bool:
        with self._conn() as conn:
            cur = conn.execute(
                "DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_uid = ?",
                (playlist_id, track_uid),
            )
            return cur.rowcount > 0

    def reorder_playlist_tracks(self, playlist_id: int, ordered_uids: list[str]) -> None:
        now = time.time()
        with self._conn() as conn:
            for pos, uid in enumerate(ordered_uids):
                conn.execute(
                    "UPDATE playlist_tracks SET position = ? WHERE playlist_id = ? AND track_uid = ?",
                    (pos, playlist_id, str(uid)),
                )
            conn.execute("UPDATE playlists SET updated_at = ? WHERE id = ?", (now, playlist_id))

    def get_or_create_liked_playlist_id(self) -> int:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT id FROM playlists WHERE name = ? ORDER BY id ASC LIMIT 1", ("我喜欢的音乐",)
            ).fetchone()
            if row:
                return int(row["id"])
            row_any = conn.execute("SELECT id FROM playlists ORDER BY id ASC LIMIT 1").fetchone()
            if row_any:
                return int(row_any["id"])
            now = time.time()
            cur = conn.execute(
                "INSERT INTO playlists (name, description, cover_url, created_at, updated_at) VALUES (?, ?, '', ?, ?)",
                ("我喜欢的音乐", "收藏的心动旋律", now, now),
            )
            return int(cur.lastrowid)

    def toggle_liked_track(self, track: dict[str, Any]) -> dict[str, Any]:
        pid = self.get_or_create_liked_playlist_id()
        saved = self.upsert_track(track)
        uid = saved["track_uid"]
        norm_song = self._normalize_song_name(saved.get("song_name", ""))
        norm_singer = self._normalize_artist_name(saved.get("singers", "").split(",")[0])
        with self._conn() as conn:
            rows = conn.execute(
                """
                SELECT pt.track_uid, t.song_name, t.singers
                FROM playlist_tracks pt
                JOIN tracks t ON t.track_uid = pt.track_uid
                WHERE pt.playlist_id = ?
                """,
                (pid,),
            ).fetchall()
            matched_uids = [
                r["track_uid"]
                for r in rows
                if r["track_uid"] == uid
                or (
                    norm_song
                    and self._normalize_song_name(r["song_name"]) == norm_song
                    and self._normalize_artist_name((r["singers"] or "").split(",")[0]) == norm_singer
                )
            ]
            if matched_uids:
                for m_uid in matched_uids:
                    conn.execute(
                        "DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_uid = ?",
                        (pid, m_uid),
                    )
                return {"liked": False, "playlist_id": pid, "track": saved}
        self.add_track_to_playlist(pid, saved)
        return {"liked": True, "playlist_id": pid, "track": saved}

    def get_user_markers(self) -> dict[str, Any]:
        pid = self.get_or_create_liked_playlist_id()
        with self._conn() as conn:
            liked_rows = conn.execute(
                """
                SELECT t.track_uid, t.song_name, t.singers
                FROM playlist_tracks pt
                JOIN tracks t ON t.track_uid = pt.track_uid
                WHERE pt.playlist_id = ?
                """,
                (pid,),
            ).fetchall()
            artist_rows = conn.execute(
                """
                SELECT fa.singer_name, t.track_uid, t.song_name
                FROM favorite_artist_tracks fat
                JOIN favorite_artists fa ON fa.id = fat.artist_id
                JOIN tracks t ON t.track_uid = fat.track_uid
                """
            ).fetchall()
        liked_uids = [r["track_uid"] for r in liked_rows]
        liked_song_keys = [
            f"{self._normalize_song_name(r['song_name'])}||{self._normalize_artist_name((r['singers'] or '').split(',')[0])}"
            for r in liked_rows
        ]
        fav_artist_track_uids = [r["track_uid"] for r in artist_rows]
        fav_artist_song_keys = [
            f"{self._normalize_song_name(r['song_name'])}||{self._normalize_artist_name(r['singer_name'])}"
            for r in artist_rows
        ]
        return {
            "liked_playlist_id": pid,
            "liked_uids": liked_uids,
            "liked_song_keys": liked_song_keys,
            "fav_artist_track_uids": fav_artist_track_uids,
            "fav_artist_song_keys": fav_artist_song_keys,
        }

    # ------------------------------------------------------------------
    # Favorite Artists & Personal Artist Playlists
    # ------------------------------------------------------------------
    def list_favorite_artists(self) -> list[dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                """
                SELECT fa.*, COUNT(fat.track_uid) AS track_count
                FROM favorite_artists fa
                LEFT JOIN favorite_artist_tracks fat ON fat.artist_id = fa.id
                GROUP BY fa.id
                ORDER BY fa.position ASC, fa.created_at DESC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def reorder_favorite_artists(self, ordered_ids: list[int]) -> None:
        with self._conn() as conn:
            for pos, aid in enumerate(ordered_ids):
                conn.execute("UPDATE favorite_artists SET position = ? WHERE id = ?", (pos, int(aid)))

    @staticmethod
    def _normalize_artist_name(name: str) -> str:
        return " ".join((name or "").strip().split()).lower()

    @staticmethod
    def _normalize_song_name(name: str) -> str:
        return " ".join((name or "").strip().split()).lower()

    def _merge_duplicate_favorite_artists(self, conn: sqlite3.Connection) -> None:
        rows = [dict(r) for r in conn.execute("SELECT * FROM favorite_artists ORDER BY id ASC").fetchall()]
        groups: dict[str, list[dict[str, Any]]] = {}
        for row in rows:
            norm = self._normalize_artist_name(row.get("singer_name", ""))
            if norm:
                groups.setdefault(norm, []).append(row)

        for norm_name, items in groups.items():
            if len(items) < 2:
                continue
            # Prefer row with singer_mid, then lowest id
            items.sort(key=lambda r: (0 if (r.get("singer_mid") or "").strip() else 1, r["id"]))
            primary = items[0]
            best_mid = next(((r.get("singer_mid") or "").strip() for r in items if (r.get("singer_mid") or "").strip()), "")
            best_avatar = next(((r.get("avatar_url") or "").strip() for r in items if (r.get("avatar_url") or "").strip()), "")
            best_albums = max(int(r.get("album_count") or 0) for r in items)
            seen_song_names: set[str] = set()
            existing_primary_tracks = conn.execute(
                """
                SELECT t.song_name FROM favorite_artist_tracks fat
                JOIN tracks t ON t.track_uid = fat.track_uid
                WHERE fat.artist_id = ?
                """,
                (primary["id"],),
            ).fetchall()
            for t in existing_primary_tracks:
                seen_song_names.add(self._normalize_song_name(t["song_name"]))

            max_pos_row = conn.execute(
                "SELECT COALESCE(MAX(position), -1) AS mp FROM favorite_artist_tracks WHERE artist_id = ?",
                (primary["id"],),
            ).fetchone()
            next_pos = (max_pos_row["mp"] if max_pos_row else -1) + 1

            for dup in items[1:]:
                dup_tracks = conn.execute(
                    """
                    SELECT fat.track_uid, fat.added_at, t.song_name
                    FROM favorite_artist_tracks fat
                    JOIN tracks t ON t.track_uid = fat.track_uid
                    WHERE fat.artist_id = ?
                    ORDER BY fat.position ASC, fat.added_at ASC
                    """,
                    (dup["id"],),
                ).fetchall()
                for dt in dup_tracks:
                    sname_norm = self._normalize_song_name(dt["song_name"])
                    if sname_norm in seen_song_names:
                        continue
                    seen_song_names.add(sname_norm)
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO favorite_artist_tracks (artist_id, track_uid, position, added_at)
                        VALUES (?, ?, ?, ?)
                        """,
                        (primary["id"], dt["track_uid"], next_pos, dt["added_at"]),
                    )
                    next_pos += 1
                conn.execute("DELETE FROM favorite_artists WHERE id = ?", (dup["id"],))

            conn.execute(
                """
                UPDATE favorite_artists
                SET singer_key = ?, singer_mid = ?, avatar_url = ?, album_count = ?
                WHERE id = ?
                """,
                (norm_name, best_mid, best_avatar, best_albums, primary["id"]),
            )

    def add_favorite_artist(
        self, singer_name: str, singer_mid: str = "", avatar_url: str = "", album_count: int = 0
    ) -> dict[str, Any]:
        clean_name = " ".join((singer_name or "").strip().split())
        norm_name = self._normalize_artist_name(clean_name)
        clean_mid = (singer_mid or "").strip()
        clean_avatar = (avatar_url or "").strip()
        now = time.time()
        with self._conn() as conn:
            existing = None
            if clean_mid:
                existing = conn.execute(
                    "SELECT * FROM favorite_artists WHERE singer_mid = ?", (clean_mid,)
                ).fetchone()
            if not existing and norm_name:
                existing = conn.execute(
                    "SELECT * FROM favorite_artists WHERE LOWER(TRIM(singer_name)) = ? OR singer_key = ?",
                    (norm_name, norm_name),
                ).fetchone()

            if existing:
                new_mid = clean_mid or existing["singer_mid"] or ""
                new_avatar = clean_avatar if (clean_mid and clean_avatar) else (existing["avatar_url"] or clean_avatar)
                new_albums = max(int(album_count or 0), int(existing["album_count"] or 0))
                conn.execute(
                    """
                    UPDATE favorite_artists
                    SET singer_mid = ?, avatar_url = ?, album_count = ?
                    WHERE id = ?
                    """,
                    (new_mid, new_avatar, new_albums, existing["id"]),
                )
                artist_id = existing["id"]
            else:
                singer_key = norm_name or clean_mid
                cur = conn.execute(
                    """
                    INSERT INTO favorite_artists (singer_key, singer_mid, singer_name, avatar_url, album_count, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (singer_key, clean_mid, clean_name, clean_avatar, int(album_count or 0), now),
                )
                artist_id = cur.lastrowid
        return self.get_favorite_artist(artist_id)

    def delete_favorite_artist(self, artist_id: int) -> bool:
        with self._conn() as conn:
            cur = conn.execute("DELETE FROM favorite_artists WHERE id = ?", (artist_id,))
            return cur.rowcount > 0

    def get_favorite_artist(self, artist_id: int) -> dict[str, Any] | None:
        with self._conn() as conn:
            fa = conn.execute("SELECT * FROM favorite_artists WHERE id = ?", (artist_id,)).fetchone()
            if not fa:
                return None
            tracks = conn.execute(
                """
                SELECT t.*, fat.position, fat.added_at
                FROM favorite_artist_tracks fat
                JOIN tracks t ON t.track_uid = fat.track_uid
                WHERE fat.artist_id = ?
                ORDER BY fat.position ASC, fat.added_at ASC
                """,
                (artist_id,),
            ).fetchall()
            result = dict(fa)
            enriched = [self._enrich_track(dict(t)) for t in tracks]
            self._attach_local_equivalents(conn, enriched)
            result["tracks"] = enriched
            result["track_count"] = len(enriched)
            return result

    def add_track_to_favorite_artist(self, artist_id: int, track: dict[str, Any]) -> dict[str, Any]:
        saved = self.upsert_track(track)
        now = time.time()
        norm_song = self._normalize_song_name(saved.get("song_name", ""))
        with self._conn() as conn:
            # Avoid adding the same song twice under the same artist (even across different sources)
            existing_songs = conn.execute(
                """
                SELECT t.song_name, fat.track_uid FROM favorite_artist_tracks fat
                JOIN tracks t ON t.track_uid = fat.track_uid
                WHERE fat.artist_id = ?
                """,
                (artist_id,),
            ).fetchall()
            for es in existing_songs:
                if es["track_uid"] == saved["track_uid"] or (
                    norm_song and self._normalize_song_name(es["song_name"]) == norm_song
                ):
                    return saved

            row = conn.execute(
                "SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM favorite_artist_tracks WHERE artist_id = ?",
                (artist_id,),
            ).fetchone()
            next_pos = row["next_pos"] if row else 0
            conn.execute(
                """
                INSERT OR IGNORE INTO favorite_artist_tracks (artist_id, track_uid, position, added_at)
                VALUES (?, ?, ?, ?)
                """,
                (artist_id, saved["track_uid"], next_pos, now),
            )
        return saved

    def remove_track_from_favorite_artist(self, artist_id: int, track_uid: str) -> bool:
        with self._conn() as conn:
            cur = conn.execute(
                "DELETE FROM favorite_artist_tracks WHERE artist_id = ? AND track_uid = ?",
                (artist_id, track_uid),
            )
            return cur.rowcount > 0

    def reorder_favorite_artist_tracks(self, artist_id: int, ordered_uids: list[str]) -> None:
        with self._conn() as conn:
            for pos, uid in enumerate(ordered_uids):
                conn.execute(
                    "UPDATE favorite_artist_tracks SET position = ? WHERE artist_id = ? AND track_uid = ?",
                    (pos, artist_id, str(uid)),
                )

    # ------------------------------------------------------------------
    # Settings
    # ------------------------------------------------------------------
    def get_setting(self, key: str, default: str = "") -> str:
        with self._conn() as conn:
            row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
            return row["value"] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, str(value)),
            )

    def get_all_settings(self) -> dict[str, str]:
        with self._conn() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
            return {r["key"]: r["value"] for r in rows}
