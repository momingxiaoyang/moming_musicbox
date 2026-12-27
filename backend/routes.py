"""
Flask API Blueprint for PulseMusic desktop player.
"""
from __future__ import annotations

import json
import os
import re
import threading
from collections import OrderedDict
from contextlib import suppress
from typing import Any

import requests
from flask import Blueprint, Response, current_app, jsonify, request, send_file, stream_with_context

from .db import MusicDatabase
from .music_service import EXT_TO_MIME, SUPPORTED_SOURCES, MusicService


def create_api_blueprint(db: MusicDatabase, service: MusicService) -> Blueprint:
    api = Blueprint("api", __name__, url_prefix="/api")
    _img_cache: OrderedDict[str, tuple[str, bytes]] = OrderedDict()
    _img_lock = threading.Lock()
    _img_session = requests.Session()

    @api.route("/image-proxy", methods=["GET"])
    def image_proxy():
        url = (request.args.get("url") or "").strip()
        if not url.startswith(("http://", "https://")):
            return jsonify({"error": "无效图片地址"}), 400
        with _img_lock:
            cached = _img_cache.get(url)
            if cached:
                _img_cache.move_to_end(url)
                ctype, data = cached
                return Response(data, mimetype=ctype, headers={"Cache-Control": "public, max-age=86400"})
        try:
            resp = _img_session.get(
                url,
                timeout=8,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"},
            )
            resp.raise_for_status()
            ctype = (resp.headers.get("Content-Type") or "image/jpeg").split(";")[0].strip()
            if not ctype.startswith("image/"):
                return jsonify({"error": "非图片响应"}), 400
            data = resp.content
            if len(data) > 5 * 1024 * 1024:
                return jsonify({"error": "图片过大"}), 413
            with _img_lock:
                _img_cache[url] = (ctype, data)
                if len(_img_cache) > 24:
                    _img_cache.popitem(last=False)
            return Response(data, mimetype=ctype, headers={"Cache-Control": "public, max-age=86400"})
        except Exception as err:
            return jsonify({"error": str(err)}), 502

    # ------------------------------------------------------------------
    # Sources & Settings
    # ------------------------------------------------------------------
    @api.route("/sources", methods=["GET"])
    def get_sources():
        return jsonify(service.list_sources())

    NEW_EFFECTS_V55 = (
        "lava_metaballs",
        "stained_cathedral",
        "watercolor_garden",
        "lorenz_attractor",
        "lissajous_ribbon",
        "fjord_twilight",
        "cyber_rain_city",
        "black_hole_lens",
        "zen_ripples",
        "silk_curtain",
        "starlight_constellation",
        "mirror_lotus",
        "sonar_ocean",
        "dandelion_breeze",
        "horizon_grid_sunset",
        "tidal_glass",
    )
    ALL_IMMERSIVE_EFFECTS = (
        "curl_flow",
        "kawarp_aurora",
        "solar_rays",
        "jade_firefly",
        "silk_velvet",
        "stellar_nebula",
        "sakura_prism",
        "noir_rain",
        "aurora_curtain",
        "star_warp",
        "meteor_shower",
        "water_caustics",
        "prism_kaleido",
        "cyber_matrix",
        "golden_sparks",
        "snow_aurora",
        "vanta_waves",
        "ink_nebula",
        "sunset_horizon",
        "biolum_plankton",
        "spiro_mandala",
        "dna_helix",
        "lantern_float",
        "rainbow_prism",
        "voronoi_glass",
        "pendulum_wave",
        "warp_tunnel",
        "firefly_forest",
        "sand_dunes",
        "cosmic_spiral",
        "moonlight_lake",
        "neon_grid",
        "bubble_bokeh",
        "bamboo_mist",
        "magnetic_field",
        "laser_harps",
        "crystal_snow",
        "autumn_leaves",
        *NEW_EFFECTS_V55,
        "crimson_pulse",
    )
    ALL_BACKGROUND_MODES = (
        "auto",
        "breathing_silk",
        "liquid_ripple",
        "kaleido_mirror",
        "liquid_plasma",
        "film_projector",
        "perspective_horizon",
        "prism_split",
        "vortex_nebula",
        "watercolor_bleed",
        "stage_lights",
    )
    DEFAULT_ENABLED_EFFECTS = [e for e in ALL_IMMERSIVE_EFFECTS if e != "crimson_pulse"]

    def _parse_enabled_effects(raw_val: str | None, catalog_ver: str = "") -> list[str]:
        if not raw_val:
            return list(DEFAULT_ENABLED_EFFECTS)
        try:
            parsed = json.loads(raw_val)
            valid = [e for e in parsed if e in ALL_IMMERSIVE_EFFECTS]
            if catalog_ver != "55":
                for new_id in NEW_EFFECTS_V55:
                    if new_id not in valid:
                        valid.append(new_id)
                db.set_setting("enabled_effects", json.dumps(valid))
                db.set_setting("fx_catalog_version", "55")
            return valid if valid else list(DEFAULT_ENABLED_EFFECTS)
        except Exception:
            return list(DEFAULT_ENABLED_EFFECTS)

    def _settings_payload(raw: dict[str, str], include_sources: bool = False) -> dict[str, Any]:
        change_mode = raw.get("immersive_change_mode", "intra")
        if change_mode not in ("intra", "inter", "locked"):
            change_mode = "intra"
        locked_fx = raw.get("locked_effect", "curl_flow")
        if locked_fx not in ALL_IMMERSIVE_EFFECTS:
            locked_fx = "curl_flow"
        bg_mode = raw.get("immersive_bg_mode", "auto")
        if bg_mode not in ALL_BACKGROUND_MODES:
            bg_mode = "auto"
        payload: dict[str, Any] = {
            "default_source": raw.get("default_source", "QQMusicClient"),
            "auto_load_more": raw.get("auto_load_more", "true").lower() == "true",
            "auto_load_dwell_ms": int(raw.get("auto_load_dwell_ms", "1500") or 1500),
            "play_quality": raw.get("play_quality", "fast"),
            "enabled_effects": _parse_enabled_effects(raw.get("enabled_effects"), raw.get("fx_catalog_version", "")),
            "immersive_change_mode": change_mode,
            "locked_effect": locked_fx,
            "immersive_bg_mode": bg_mode,
            "minimize_to_tray": raw.get("minimize_to_tray", "true").lower() == "true",
            "auto_evict_cache": raw.get("auto_evict_cache", "true").lower() == "true",
            "cache_stats": service.get_cache_stats(),
        }
        payload["storage_root"] = payload["cache_stats"]["storage_root"]
        payload["cache_dir"] = payload["cache_stats"]["cache_dir"]
        payload["download_dir"] = payload["cache_stats"]["download_dir"]
        payload["cache_limit_gb"] = payload["cache_stats"]["limit_gb"]
        if include_sources:
            payload["sources"] = service.list_sources()
        return payload

    @api.route("/settings", methods=["GET"])
    def get_settings():
        return jsonify(_settings_payload(db.get_all_settings()))

    @api.route("/settings", methods=["POST"])
    def update_settings():
        body = request.get_json(silent=True) or {}
        if "default_source" in body:
            source = str(body.get("default_source") or "").strip()
            if source not in SUPPORTED_SOURCES:
                return jsonify({"error": "不支持的音源"}), 400
            db.set_setting("default_source", source)
        if "auto_load_more" in body:
            val = "true" if bool(body.get("auto_load_more")) else "false"
            db.set_setting("auto_load_more", val)
        if "auto_load_dwell_ms" in body:
            dwell = max(0, min(10000, int(body.get("auto_load_dwell_ms") or 1500)))
            db.set_setting("auto_load_dwell_ms", str(dwell))
        if "play_quality" in body:
            pq = str(body.get("play_quality") or "fast").strip()
            if pq in ("fast", "lossless"):
                db.set_setting("play_quality", pq)
        if "enabled_effects" in body:
            req_list = body.get("enabled_effects") or []
            valid = [str(e) for e in req_list if str(e) in ALL_IMMERSIVE_EFFECTS]
            if not valid:
                return jsonify({"error": "请至少保留一种沉浸式动态效果"}), 400
            db.set_setting("enabled_effects", json.dumps(valid))
            db.set_setting("fx_catalog_version", "55")
        if "immersive_change_mode" in body:
            cm = str(body.get("immersive_change_mode") or "intra").strip()
            if cm in ("intra", "inter", "locked"):
                db.set_setting("immersive_change_mode", cm)
        if "locked_effect" in body:
            le = str(body.get("locked_effect") or "curl_flow").strip()
            if le in ALL_IMMERSIVE_EFFECTS:
                db.set_setting("locked_effect", le)
        if "immersive_bg_mode" in body:
            bm = str(body.get("immersive_bg_mode") or "auto").strip()
            if bm in ALL_BACKGROUND_MODES:
                db.set_setting("immersive_bg_mode", bm)
        if "storage_root" in body:
            sr = str(body.get("storage_root") or "").strip()
            try:
                service.set_storage_root(sr)
                db.set_setting("storage_root", sr)
            except Exception as err:
                return jsonify({"error": f"无效的存储路径: {err}"}), 400
        if "cache_limit_gb" in body:
            try:
                lim = max(0.1, min(2000.0, float(body.get("cache_limit_gb") or 10)))
                db.set_setting("cache_limit_gb", str(round(lim, 2)))
                service.enforce_cache_limit()
            except (TypeError, ValueError):
                return jsonify({"error": "无效的缓存上限数值"}), 400
        if "minimize_to_tray" in body:
            db.set_setting("minimize_to_tray", "true" if bool(body.get("minimize_to_tray")) else "false")
        if "auto_evict_cache" in body:
            val = "true" if bool(body.get("auto_evict_cache")) else "false"
            db.set_setting("auto_evict_cache", val)
            if val == "true":
                service.enforce_cache_limit()
        return jsonify(_settings_payload(db.get_all_settings(), include_sources=True))

    @api.route("/settings/default-source", methods=["POST"])
    def set_default_source():
        body = request.get_json(silent=True) or {}
        source = str(body.get("source") or "").strip()
        if source not in SUPPORTED_SOURCES:
            return jsonify({"error": "不支持的音源"}), 400
        db.set_setting("default_source", source)
        return jsonify({"default_source": source, "sources": service.list_sources()})

    # ------------------------------------------------------------------
    # Search (SSE streaming)
    # ------------------------------------------------------------------
    @api.route("/search", methods=["GET"])
    def search_tracks():
        keyword = (request.args.get("q") or "").strip()
        if not keyword:
            return jsonify({"error": "请输入搜索关键词"}), 400
        raw_sources = (request.args.get("sources") or "").strip()
        if raw_sources:
            sources = [s for s in raw_sources.split(",") if s in SUPPORTED_SOURCES]
        else:
            sources = [db.get_setting("default_source", "QQMusicClient")]
        page = max(1, int(request.args.get("page", 1) or 1))
        singer_mid = (request.args.get("singer_mid") or "").strip()
        singer_name = (request.args.get("singer_name") or "").strip()
        return Response(
            stream_with_context(
                service.search_stream(
                    keyword, sources, page=page, singer_mid=singer_mid, singer_name=singer_name
                )
            ),
            mimetype="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    # ------------------------------------------------------------------
    # Artists & Albums (QQ Music Catalog)
    # ------------------------------------------------------------------
    @api.route("/artists/search", methods=["GET"])
    def search_artists():
        q = (request.args.get("q") or "").strip()
        if not q:
            return jsonify([])
        try:
            return jsonify(service.qq_search_singers(q))
        except Exception as err:
            return jsonify({"error": str(err)}), 502

    @api.route("/artists/<singer_mid>/albums", methods=["GET"])
    def get_artist_albums(singer_mid: str):
        begin = int(request.args.get("begin", 0) or 0)
        num = int(request.args.get("num", 40) or 40)
        try:
            return jsonify(service.qq_get_singer_albums(singer_mid, begin=begin, num=num))
        except Exception as err:
            return jsonify({"error": str(err)}), 502

    @api.route("/artists/songs", methods=["GET"])
    def get_artist_songs():
        name = (request.args.get("name") or "").strip()
        mid = (request.args.get("mid") or "").strip()
        page = max(1, int(request.args.get("page", 1) or 1))
        num = min(50, max(10, int(request.args.get("num", 30) or 30)))
        if not name:
            return jsonify([])
        try:
            tracks = service.qq_fast_search_songs(name, page=page, num=num, singer_mid=mid, singer_name=name)
            for t in tracks:
                db.upsert_track(t)
            if len(tracks) >= 15:
                service._schedule_source_prefetch("QQMusicClient", name, page + 1, num)
            return jsonify(tracks)
        except Exception as err:
            return jsonify({"error": str(err)}), 502

    @api.route("/albums/<album_mid>", methods=["GET"])
    def get_album_detail(album_mid: str):
        try:
            return jsonify(service.qq_get_album_tracks(album_mid))
        except Exception as err:
            return jsonify({"error": str(err)}), 502

    # ------------------------------------------------------------------
    # Audio Streaming & Lyrics
    # ------------------------------------------------------------------
    @api.route("/tracks/resolve", methods=["POST"])
    def resolve_track_endpoint():
        body = request.get_json(silent=True) or {}
        track_uid = str(body.get("track_uid") or "").strip()
        if not track_uid:
            return jsonify({"error": "缺少 track_uid"}), 400
        try:
            track, _ = service.resolve_track(track_uid, purpose="play")
            return jsonify(track)
        except Exception as err:
            return jsonify({"error": str(err)}), 502

    @api.route("/tracks/prefetch", methods=["POST"])
    def prefetch_track_endpoint():
        body = request.get_json(silent=True) or {}
        track_uid = str(body.get("track_uid") or "").strip()
        if track_uid:
            service.prefetch_track_async(track_uid)
        return jsonify({"ok": True})

    @api.route("/audio", methods=["GET"])
    def stream_audio():
        track_uid = (request.args.get("uid") or "").strip()
        if not track_uid:
            return jsonify({"error": "缺少 uid"}), 400

        # Instant local/cached playback without network resolution
        existing = db.get_track(track_uid)
        if existing:
            for fpath in (existing.get("local_path") or "", existing.get("cached_path") or ""):
                if fpath and os.path.isfile(fpath):
                    if fpath == existing.get("cached_path"):
                        with suppress(OSError):
                            os.utime(fpath, None)
                    ext = os.path.splitext(fpath)[1].lower().lstrip(".")
                    mime = EXT_TO_MIME.get(ext, "application/octet-stream")
                    return send_file(fpath, mimetype=mime, conditional=True)

        try:
            track, entry = service.resolve_track(track_uid, purpose="play")
        except Exception as err:
            return jsonify({"error": str(err)}), 502

        if not entry:
            try:
                track, entry = service.resolve_track(track_uid, force_refresh=True, purpose="play")
            except Exception as err:
                return jsonify({"error": str(err)}), 502

        song = entry["song_info"]
        url = getattr(song, "download_url", None)
        if not isinstance(url, str) or not url.startswith("http"):
            return jsonify({"error": "无可用播放流"}), 404

        req_headers = dict(entry.get("headers") or {})
        range_hdr = request.headers.get("Range")
        if range_hdr:
            req_headers["Range"] = range_hdr

        upstream = service.stream_get(
            url,
            headers=req_headers,
            cookies=entry.get("cookies") or {},
        )
        # If cached CDN URL expired (403/410), refresh once automatically
        if upstream.status_code in (403, 410):
            upstream.close()
            track, entry = service.resolve_track(track_uid, force_refresh=True, purpose="play")
            song = entry["song_info"]
            url = getattr(song, "download_url", "")
            req_headers = dict(entry.get("headers") or {})
            if range_hdr:
                req_headers["Range"] = range_hdr
            upstream = service.stream_get(
                url,
                headers=req_headers,
                cookies=entry.get("cookies") or {},
            )

        ext = (str(getattr(song, "ext", "") or track.get("ext") or "mp3")).lower().lstrip(".")
        mime = EXT_TO_MIME.get(ext, upstream.headers.get("Content-Type", "audio/mpeg"))

        resp_headers: dict[str, Any] = {"Accept-Ranges": "bytes"}
        for h in ("Content-Length", "Content-Range"):
            if h in upstream.headers:
                resp_headers[h] = upstream.headers[h]

        def generate():
            try:
                for chunk in upstream.iter_content(chunk_size=128 * 1024):
                    if chunk:
                        yield chunk
            finally:
                upstream.close()

        return Response(
            generate(),
            status=upstream.status_code,
            mimetype=mime,
            headers=resp_headers,
        )

    @api.route("/lyrics", methods=["GET"])
    def get_lyrics():
        track_uid = (request.args.get("uid") or "").strip()
        if not track_uid:
            return jsonify({"lyric": ""})
        return jsonify({"lyric": service.get_lyric(track_uid)})

    # ------------------------------------------------------------------
    # Local Library & Downloads
    # ------------------------------------------------------------------
    @api.route("/library", methods=["GET"])
    def get_local_library():
        return jsonify(db.list_local_tracks())

    @api.route("/library/scan", methods=["POST"])
    def scan_local_library_route():
        body = request.get_json(silent=True) or {}
        folder = str(body.get("folder") or "").strip()
        prune_missing = bool(body.get("prune_missing", True))
        if folder and not os.path.isdir(folder):
            return jsonify({"error": "指定的本地文件夹不存在"}), 400
        summary = service.scan_local_library(folder=folder, prune_missing=prune_missing)
        return jsonify({"summary": summary, "tracks": db.list_local_tracks()})

    @api.route("/window/show", methods=["POST"])
    def show_window_route():
        ctrl = current_app.config.get("WINDOW_CONTROLLER")
        if ctrl and callable(getattr(ctrl, "show", None)):
            ctrl.show()
            return jsonify({"ok": True})
        return jsonify({"ok": False}), 404

    @api.route("/window/quit", methods=["POST"])
    def quit_window_route():
        ctrl = current_app.config.get("WINDOW_CONTROLLER")
        if ctrl and callable(getattr(ctrl, "quit", None)):
            ctrl.quit()
            return jsonify({"ok": True})
        return jsonify({"ok": False}), 404

    @api.route("/library/remove", methods=["POST"])
    def remove_local_track():
        body = request.get_json(silent=True) or {}
        track_uid = str(body.get("track_uid") or "").strip()
        remove_file = bool(body.get("remove_file", True))
        if not track_uid:
            return jsonify({"error": "缺少 track_uid"}), 400
        ok = db.delete_local_track(track_uid, remove_file=remove_file)
        return jsonify({"ok": ok})

    @api.route("/cache/stats", methods=["GET"])
    def get_cache_stats_route():
        return jsonify(service.get_cache_stats())

    @api.route("/cache/commit", methods=["POST"])
    def commit_cache_route():
        body = request.get_json(silent=True) or {}
        track = body.get("track")
        if isinstance(track, dict) and track.get("song_name"):
            saved = db.upsert_track(track)
            track_uid = saved["track_uid"]
        else:
            track_uid = str(body.get("track_uid") or "").strip()
        if not track_uid:
            return jsonify({"error": "缺少 track_uid"}), 400
        return jsonify(service.cache_track(track_uid))

    @api.route("/cache/clear", methods=["POST"])
    def clear_cache_route():
        return jsonify({"stats": service.clear_cache()})

    @api.route("/downloads", methods=["GET"])
    def list_downloads():
        return jsonify(service.list_downloads())

    @api.route("/downloads", methods=["POST"])
    def start_download():
        body = request.get_json(silent=True) or {}
        tracks_batch = body.get("tracks")
        track_uids = body.get("track_uids")
        if isinstance(tracks_batch, list) or isinstance(track_uids, list):
            uids: list[str] = []
            seen: set[str] = set()
            if isinstance(tracks_batch, list):
                for t in tracks_batch:
                    if isinstance(t, dict) and t.get("song_name"):
                        saved = db.upsert_track(t)
                        u = saved["track_uid"]
                        if u not in seen:
                            seen.add(u)
                            uids.append(u)
            if isinstance(track_uids, list):
                for raw_u in track_uids:
                    u = str(raw_u or "").strip()
                    if u and u not in seen:
                        seen.add(u)
                        uids.append(u)
            started_ids: list[str] = []
            skipped_downloaded = 0
            skipped_downloading = 0
            for u in uids:
                res = service.start_download_checked(u)
                if res["skipped"] == "downloaded":
                    skipped_downloaded += 1
                elif res["skipped"] == "downloading":
                    skipped_downloading += 1
                elif res["download_id"]:
                    started_ids.append(res["download_id"])
            return jsonify({
                "download_ids": started_ids,
                "skipped_downloaded": skipped_downloaded,
                "skipped_downloading": skipped_downloading,
            })

        track = body.get("track")
        if isinstance(track, dict) and track.get("song_name"):
            saved = db.upsert_track(track)
            track_uid = saved["track_uid"]
        else:
            track_uid = str(body.get("track_uid") or "").strip()

        if not track_uid:
            return jsonify({"error": "缺少 track_uid"}), 400
        res = service.start_download_checked(track_uid)
        if res["skipped"] == "downloaded":
            return jsonify({"download_id": None, "already_downloaded": True, "message": "该歌曲已下载到本地"})
        if res["skipped"] == "downloading":
            return jsonify({"download_id": res["download_id"], "already_downloading": True, "message": "该歌曲正在下载中"})
        return jsonify({"download_id": res["download_id"]})

    @api.route("/downloads/<download_id>", methods=["GET"])
    def get_download_status(download_id: str):
        rec = service.get_download(download_id)
        if not rec:
            return jsonify({"error": "未找到下载任务"}), 404
        return jsonify(rec)

    # ------------------------------------------------------------------
    # Custom Playlists
    # ------------------------------------------------------------------
    @api.route("/playlists", methods=["GET"])
    def list_playlists():
        return jsonify(db.list_playlists())

    @api.route("/playlists", methods=["POST"])
    def create_playlist():
        body = request.get_json(silent=True) or {}
        name = str(body.get("name") or "").strip()
        if not name:
            return jsonify({"error": "歌单名称不能为空"}), 400
        desc = str(body.get("description") or "").strip()
        return jsonify(db.create_playlist(name, desc)), 201

    @api.route("/playlists/import", methods=["POST"])
    def import_shared_playlist():
        body = request.get_json(silent=True) or {}
        name = str(body.get("name") or "导入的分享歌单").strip() or "导入的分享歌单"
        desc = str(body.get("description") or "由分享歌单导入").strip()
        tracks = body.get("tracks") or []
        if not isinstance(tracks, list) or not tracks:
            return jsonify({"error": "分享歌单中没有有效曲目"}), 400
        pl = db.create_playlist(name, desc)
        added = 0
        for t in tracks:
            if isinstance(t, dict) and t.get("song_name"):
                db.add_track_to_playlist(pl["id"], t)
                added += 1
        return jsonify({"playlist": db.get_playlist(pl["id"]), "added": added}), 201

    @api.route("/playlists/<int:playlist_id>", methods=["GET"])
    def get_playlist(playlist_id: int):
        pl = db.get_playlist(playlist_id)
        if not pl:
            return jsonify({"error": "歌单不存在"}), 404
        return jsonify(pl)

    @api.route("/playlists/<int:playlist_id>", methods=["PATCH"])
    def update_playlist(playlist_id: int):
        body = request.get_json(silent=True) or {}
        name = str(body.get("name") or "").strip()
        if not name:
            return jsonify({"error": "歌单名称不能为空"}), 400
        desc = body.get("description")
        pl = db.rename_playlist(playlist_id, name, str(desc) if desc is not None else None)
        if not pl:
            return jsonify({"error": "歌单不存在"}), 404
        return jsonify(pl)

    @api.route("/playlists/<int:playlist_id>", methods=["DELETE"])
    def delete_playlist(playlist_id: int):
        ok = db.delete_playlist(playlist_id)
        return jsonify({"ok": ok})

    @api.route("/playlists/<int:playlist_id>/tracks", methods=["POST"])
    def add_track_to_playlist(playlist_id: int):
        body = request.get_json(silent=True) or {}
        tracks = body.get("tracks")
        if isinstance(tracks, list):
            added = [db.add_track_to_playlist(playlist_id, t) for t in tracks if isinstance(t, dict)]
            return jsonify({"added": len(added), "playlist": db.get_playlist(playlist_id)})
        track = body.get("track")
        if not isinstance(track, dict):
            uid = str(body.get("track_uid") or "").strip()
            track = db.get_track(uid) if uid else None
        if not track:
            return jsonify({"error": "缺少歌曲信息"}), 400
        saved = db.add_track_to_playlist(playlist_id, track)
        return jsonify({"track": saved, "playlist": db.get_playlist(playlist_id)})

    @api.route("/playlists/<int:playlist_id>/tracks/remove", methods=["POST"])
    def remove_track_from_playlist(playlist_id: int):
        body = request.get_json(silent=True) or {}
        uid = str(body.get("track_uid") or "").strip()
        if not uid:
            return jsonify({"error": "缺少 track_uid"}), 400
        ok = db.remove_track_from_playlist(playlist_id, uid)
        return jsonify({"ok": ok, "playlist": db.get_playlist(playlist_id)})

    @api.route("/playlists/reorder", methods=["POST"])
    def reorder_playlists():
        body = request.get_json(silent=True) or {}
        ids = body.get("ordered_ids") or []
        db.reorder_playlists([int(i) for i in ids])
        return jsonify(db.list_playlists())

    @api.route("/playlists/<int:playlist_id>/reorder", methods=["POST"])
    def reorder_playlist_tracks(playlist_id: int):
        body = request.get_json(silent=True) or {}
        uids = body.get("ordered_uids") or []
        db.reorder_playlist_tracks(playlist_id, [str(u) for u in uids])
        return jsonify(db.get_playlist(playlist_id))

    @api.route("/user-markers", methods=["GET"])
    def get_user_markers():
        return jsonify(db.get_user_markers())

    @api.route("/favorites/toggle-like", methods=["POST"])
    def toggle_liked_track():
        body = request.get_json(silent=True) or {}
        track = body.get("track")
        if not isinstance(track, dict):
            uid = str(body.get("track_uid") or "").strip()
            track = db.get_track(uid) if uid else None
        if not track:
            return jsonify({"error": "缺少歌曲信息"}), 400
        res = db.toggle_liked_track(track)
        res["markers"] = db.get_user_markers()
        return jsonify(res)

    # ------------------------------------------------------------------
    # Favorite Artists & Personal Artist Playlists
    # ------------------------------------------------------------------
    @api.route("/favorite-artists", methods=["GET"])
    def list_favorite_artists():
        return jsonify(db.list_favorite_artists())

    @api.route("/favorite-artists", methods=["POST"])
    def add_favorite_artist():
        body = request.get_json(silent=True) or {}
        singer_name = str(body.get("singer_name") or "").strip()
        if not singer_name:
            return jsonify({"error": "歌手名称不能为空"}), 400
        fa = db.add_favorite_artist(
            singer_name=singer_name,
            singer_mid=str(body.get("singer_mid") or ""),
            avatar_url=str(body.get("avatar_url") or ""),
            album_count=int(body.get("album_count") or 0),
        )
        return jsonify(fa), 201

    @api.route("/favorite-artists/<int:artist_id>", methods=["GET"])
    def get_favorite_artist(artist_id: int):
        fa = db.get_favorite_artist(artist_id)
        if not fa:
            return jsonify({"error": "喜好歌手不存在"}), 404
        return jsonify(fa)

    @api.route("/favorite-artists/<int:artist_id>", methods=["DELETE"])
    def delete_favorite_artist(artist_id: int):
        ok = db.delete_favorite_artist(artist_id)
        return jsonify({"ok": ok})

    @api.route("/favorite-artists/<int:artist_id>/tracks", methods=["POST"])
    def add_track_to_favorite_artist(artist_id: int):
        body = request.get_json(silent=True) or {}
        tracks = body.get("tracks")
        if isinstance(tracks, list):
            added = [db.add_track_to_favorite_artist(artist_id, t) for t in tracks if isinstance(t, dict)]
            return jsonify({"added": len(added), "artist": db.get_favorite_artist(artist_id)})
        track = body.get("track")
        if not isinstance(track, dict):
            uid = str(body.get("track_uid") or "").strip()
            track = db.get_track(uid) if uid else None
        if not track:
            return jsonify({"error": "缺少歌曲信息"}), 400
        saved = db.add_track_to_favorite_artist(artist_id, track)
        return jsonify({"track": saved, "artist": db.get_favorite_artist(artist_id)})

    @api.route("/favorite-artists/<int:artist_id>/tracks/remove", methods=["POST"])
    def remove_track_from_favorite_artist(artist_id: int):
        body = request.get_json(silent=True) or {}
        uid = str(body.get("track_uid") or "").strip()
        if not uid:
            return jsonify({"error": "缺少 track_uid"}), 400
        ok = db.remove_track_from_favorite_artist(artist_id, uid)
        return jsonify({"ok": ok, "artist": db.get_favorite_artist(artist_id)})

    @api.route("/favorite-artists/reorder", methods=["POST"])
    def reorder_favorite_artists():
        body = request.get_json(silent=True) or {}
        ids = body.get("ordered_ids") or []
        db.reorder_favorite_artists([int(i) for i in ids])
        return jsonify(db.list_favorite_artists())

    @api.route("/favorite-artists/<int:artist_id>/reorder", methods=["POST"])
    def reorder_favorite_artist_tracks(artist_id: int):
        body = request.get_json(silent=True) or {}
        uids = body.get("ordered_uids") or []
        db.reorder_favorite_artist_tracks(artist_id, [str(u) for u in uids])
        return jsonify(db.get_favorite_artist(artist_id))

    return api
