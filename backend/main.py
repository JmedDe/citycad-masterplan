from __future__ import annotations

import argparse
import ctypes
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import webview

from backend.api import MasterplanAPI


def get_resource_path(relative_path: str) -> Path:
    base = Path(getattr(sys, "_MEIPASS", ROOT_DIR))
    return base / relative_path


def main() -> None:
    parser = argparse.ArgumentParser(description="CityCad Masterplan Desktop")
    parser.add_argument("--dev", action="store_true", help="Conectar a Vite en localhost:5173")
    parser.add_argument("--smoke", action="store_true", help="Validar carga sin abrir GUI")
    args = parser.parse_args()

    api = MasterplanAPI()

    if args.dev:
        url = "http://127.0.0.1:5173"
        http_server = False
    else:
        dist_index = get_resource_path("frontend/dist/index.html")
        if not dist_index.is_file():
            raise FileNotFoundError(
                f"No se encontró el frontend compilado en {dist_index}. Ejecuta npm run build."
            )
        url = str(dist_index)
        http_server = True

    if args.smoke:
        info = api.get_app_info()
        print("SMOKE OK:", info["ok"], "URL:", url)
        return

    if sys.platform == "win32":
        try:
            ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(
                "CityCad.Masterplan.Desktop.1.0"
            )
        except Exception:
            pass

    window = webview.create_window(
        title="CityCad Masterplan",
        url=url,
        js_api=api,
        width=1440,
        height=900,
        min_size=(1024, 680),
        background_color="#0B0D11",
        frameless=True,
        easy_drag=False,
    )
    api.set_window(window)
    window.events.closing += api.should_allow_close

    icon_path = get_resource_path("assets/icon.ico")
    if not icon_path.is_file():
        icon_path = get_resource_path("assets/icon.png")

    webview.start(
        debug=args.dev,
        http_server=http_server,
        icon=str(icon_path) if icon_path.is_file() else None,
    )


if __name__ == "__main__":
    main()
