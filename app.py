"""
MusicBox Desktop Application Entry Point.

Runs a local Flask API server powered by musicdl and hosts a modern,
lossless-capable music player inside a native PyWebView (Edge WebView2) window.
"""
from __future__ import annotations

import argparse
import ctypes
import os
import socket
import threading
import time
import urllib.request

from flask import Flask, send_from_directory

from backend.db import MusicDatabase
from backend.music_service import MusicService
from backend.routes import create_api_blueprint

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(HERE, "static")
DATA_DIR = os.path.join(HERE, "data")
DOWNLOAD_DIR = os.path.join(HERE, "downloads")
DB_PATH = os.path.join(DATA_DIR, "library.db")
ICON_PATH = os.path.join(STATIC_DIR, "musicbox.ico")


def create_app() -> tuple[Flask, MusicDatabase]:
    app = Flask(__name__, static_folder=None)
    db = MusicDatabase(DB_PATH)
    service = MusicService(db=db, download_dir=DOWNLOAD_DIR)
    app.register_blueprint(create_api_blueprint(db, service))

    @app.route("/")
    def index():
        return send_from_directory(STATIC_DIR, "index.html")

    @app.route("/static/<path:fname>")
    def static_files(fname: str):
        return send_from_directory(STATIC_DIR, fname)

    @app.route("/favicon.ico")
    def favicon():
        return send_from_directory(STATIC_DIR, "musicbox.ico", mimetype="image/x-icon")

    return app, db


def _try_wake_existing_instance(preferred: int = 5892) -> bool:
    """If an existing MusicBox desktop instance is listening on preferred port, wake it."""
    try:
        req = urllib.request.Request(f"http://127.0.0.1:{preferred}/api/window/show", data=b"{}", method="POST")
        with urllib.request.urlopen(req, timeout=0.9) as resp:
            return resp.status == 200
    except Exception:
        return False


def find_free_port(preferred: int = 5892) -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        if sock.connect_ex(("127.0.0.1", preferred)) != 0:
            return preferred
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_server(url: str, timeout: float = 10.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=1) as resp:
                if resp.status < 500:
                    return
        except Exception:
            time.sleep(0.08)


def _apply_win32_taskbar_icon(win, icon_path: str) -> None:
    """Explicitly bind multi-size HICONs to the WinForms/Win32 window for taskbar display."""
    if not os.path.isfile(icon_path):
        return
    try:
        native = getattr(win, "native", None)
        if native is None:
            return
        hwnd = int(native.Handle.ToInt64())
        user32 = ctypes.windll.user32
        WM_SETICON = 0x0080
        ICON_SMALL = 0
        ICON_BIG = 1
        IMAGE_ICON = 1
        LR_LOADFROMFILE = 0x0010
        h_small = user32.LoadImageW(None, icon_path, IMAGE_ICON, 16, 16, LR_LOADFROMFILE)
        h_big = user32.LoadImageW(None, icon_path, IMAGE_ICON, 48, 48, LR_LOADFROMFILE)
        if h_small:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_SMALL, h_small)
        if h_big:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_BIG, h_big)
    except Exception:
        pass


class _DesktopWindowController:
    """Manages single-instance wakeup, minimize-to-tray, and WinForms system tray icon."""

    def __init__(self, win, db: MusicDatabase, icon_path: str) -> None:
        self.win = win
        self.db = db
        self.icon_path = icon_path
        self.allow_close = False
        self.tray_icon = None

    def show(self) -> None:
        if self.win is None:
            return
        try:
            self.win.show()
        except Exception:
            pass
        try:
            self.win.restore()
        except Exception:
            pass
        try:
            native = getattr(self.win, "native", None)
            if native is not None:
                hwnd = int(native.Handle.ToInt64())
                ctypes.windll.user32.ShowWindow(hwnd, 9)  # SW_RESTORE
                ctypes.windll.user32.SetForegroundWindow(hwnd)
        except Exception:
            pass

    def hide(self) -> None:
        if self.win is None:
            return
        try:
            self.win.hide()
        except Exception:
            pass

    def eval_js(self, code: str) -> None:
        if self.win is None:
            return
        try:
            self.win.evaluate_js(code)
        except Exception:
            pass

    def quit(self) -> None:
        self.allow_close = True
        try:
            if self.tray_icon is not None:
                self.tray_icon.Visible = False
                self.tray_icon.Dispose()
                self.tray_icon = None
        except Exception:
            pass
        if self.win is not None:
            try:
                self.win.destroy()
            except Exception:
                pass

    def on_closing(self, *args) -> bool:
        if self.allow_close:
            return False
        if self.db.get_setting("minimize_to_tray", "true").lower() == "true" and self.tray_icon is not None:
            self.hide()
            return True
        self.quit()
        return False

    def setup_tray(self) -> None:
        if self.win is None or self.tray_icon is not None:
            return
        try:
            import clr

            clr.AddReference("System")
            clr.AddReference("System.Windows.Forms")
            clr.AddReference("System.Drawing")
            from System import Action
            from System.Drawing import Icon
            from System.Windows.Forms import ContextMenuStrip, NotifyIcon, ToolStripMenuItem

            native = getattr(self.win, "native", None)
            if native is None:
                return

            def _create() -> None:
                if self.tray_icon is not None:
                    return
                ni = NotifyIcon()
                ni.Text = "MusicBox · 无损音乐播放器"
                if os.path.isfile(self.icon_path):
                    ni.Icon = Icon(self.icon_path)
                menu = ContextMenuStrip()

                def add_item(label: str, cb) -> None:
                    item = ToolStripMenuItem(label)
                    item.Click += lambda _s, _e: cb()
                    menu.Items.Add(item)

                add_item("显示 MusicBox 主窗口", self.show)
                add_item("播放 / 暂停", lambda: threading.Thread(target=self.eval_js, args=("window.MusicBox?.togglePlayPause?.()",), daemon=True).start())
                add_item("上一曲", lambda: threading.Thread(target=self.eval_js, args=("window.MusicBox?.prevTrack?.()",), daemon=True).start())
                add_item("下一曲", lambda: threading.Thread(target=self.eval_js, args=("window.MusicBox?.nextTrack?.()",), daemon=True).start())
                add_item("退出 MusicBox", self.quit)

                ni.ContextMenuStrip = menu
                ni.DoubleClick += lambda _s, _e: self.show()
                ni.Visible = True
                self.tray_icon = ni

            native.Invoke(Action(_create))
        except Exception:
            self.tray_icon = None


def main() -> None:
    parser = argparse.ArgumentParser(description="MusicBox Desktop Player")
    parser.add_argument("--web", action="store_true", help="Run as local web server without pywebview window")
    parser.add_argument("--port", type=int, default=0, help="Port to bind")
    args = parser.parse_args()

    if not args.web and args.port == 0 and _try_wake_existing_instance(5892):
        print("Woke existing MusicBox instance on port 5892.")
        return

    app, db = create_app()
    port = args.port or find_free_port(5892)
    base_url = f"http://127.0.0.1:{port}"

    if args.web:
        print(f"MusicBox running at {base_url}")
        app.run(host="127.0.0.1", port=port, threaded=True, use_reloader=False)
        return

    try:
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("MusicBox.Desktop.Player")
    except Exception:
        pass

    import webview

    class WindowApi:
        def __init__(self) -> None:
            self._win = None
            self._fullscreen = False

        def set_window(self, win) -> None:
            self._win = win

        def toggle_fullscreen(self) -> bool:
            if self._win is not None:
                self._win.toggle_fullscreen()
                self._fullscreen = not self._fullscreen
            return self._fullscreen

        def pick_folder(self) -> str:
            if self._win is None:
                return ""
            try:
                folder_flag = getattr(getattr(webview, "FileDialog", None), "FOLDER", webview.FOLDER_DIALOG)
                res = self._win.create_file_dialog(folder_flag)
                if res and len(res) > 0:
                    return str(res[0])
            except Exception:
                pass
            return ""

    js_api = WindowApi()

    server_thread = threading.Thread(
        target=lambda: app.run(host="127.0.0.1", port=port, threaded=True, use_reloader=False),
        daemon=True,
    )
    server_thread.start()
    wait_for_server(f"{base_url}/api/sources")

    win = webview.create_window(
        title="MusicBox · 无损音乐播放器",
        url=base_url,
        width=1320,
        height=840,
        min_size=(1040, 680),
        background_color="#0b0d13",
        js_api=js_api,
    )
    js_api.set_window(win)
    controller = _DesktopWindowController(win, db, ICON_PATH)
    app.config["WINDOW_CONTROLLER"] = controller
    if win is not None:
        win.events.shown += lambda *_: (_apply_win32_taskbar_icon(win, ICON_PATH), controller.setup_tray())
        win.events.closing += controller.on_closing

    webview.start(gui="edgechromium", icon=ICON_PATH if os.path.isfile(ICON_PATH) else None)


if __name__ == "__main__":
    main()
