from __future__ import annotations

import os
import subprocess
import sys
import threading
from pathlib import Path
from typing import Any

import webview

from backend.services import cad_ops, dxf_importer, exporters, project_store


def _ok(data: Any) -> dict[str, Any]:
    return {"ok": True, "data": data}


def _err(exc: Exception) -> dict[str, Any]:
    return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}


def _get_default_demo_root() -> Path:
    if getattr(sys, "frozen", False):
        return Path.home() / "Documents" / "CityCad Masterplan" / "Demos"
    return (Path(__file__).resolve().parents[1] / "proyectos_prueba").resolve()


class MasterplanAPI:
    def __init__(self) -> None:
        self._window: webview.Window | None = None
        self._has_unsaved_changes: bool = False
        self._allow_force_close: bool = False
        self._is_maximized: bool = False

    def set_window(self, window: webview.Window) -> None:
        self._window = window

    def set_unsaved_state(self, has_unsaved: bool) -> dict[str, Any]:
        self._has_unsaved_changes = bool(has_unsaved)
        return _ok({"has_unsaved": self._has_unsaved_changes})

    def _destroy_window_safe(self) -> None:
        win = self._window
        if win is not None:
            try:
                win.destroy()
            except Exception:
                pass

    def _notify_unsaved_close(self) -> None:
        win = self._window
        if win is not None:
            try:
                win.evaluate_js(
                    "window.dispatchEvent(new CustomEvent('citycad:request-close'))"
                )
            except Exception:
                pass

    def confirm_close_app(self) -> dict[str, Any]:
        self._allow_force_close = True
        self._has_unsaved_changes = False
        timer = threading.Timer(0.08, self._destroy_window_safe)
        timer.daemon = True
        timer.start()
        return _ok({"closing": True})

    def window_minimize(self) -> dict[str, Any]:
        win = self._window
        if win is not None:
            def _do_min() -> None:
                try:
                    win.minimize()
                except Exception:
                    pass
            t = threading.Timer(0.01, _do_min)
            t.daemon = True
            t.start()
        return _ok({"minimized": True})

    def window_toggle_maximize(self) -> dict[str, Any]:
        win = self._window
        self._is_maximized = not self._is_maximized
        target_max = self._is_maximized
        if win is not None:
            def _do_max() -> None:
                try:
                    if target_max:
                        win.maximize()
                    else:
                        win.restore()
                except Exception:
                    pass
            t = threading.Timer(0.01, _do_max)
            t.daemon = True
            t.start()
        return _ok({"maximized": target_max})

    def window_close(self) -> dict[str, Any]:
        if self._has_unsaved_changes:
            t = threading.Timer(0.01, self._notify_unsaved_close)
            t.daemon = True
            t.start()
            return _ok({"closing": False, "prompted": True})
        return self.confirm_close_app()

    def should_allow_close(self) -> bool:
        if self._allow_force_close or not self._has_unsaved_changes:
            return True
        timer = threading.Timer(0.01, self._notify_unsaved_close)
        timer.daemon = True
        timer.start()
        return False

    def get_app_info(self) -> dict[str, Any]:
        try:
            default_demo_root = str(_get_default_demo_root())
            return _ok(
                {
                    "app_name": "CityCad Masterplan",
                    "version": "1.1.0",
                    "recent_projects": project_store.get_recent_projects(),
                    "default_demo_root": default_demo_root,
                }
            )
        except Exception as exc:
            return _err(exc)

    def pick_folder(self, title: str = "Seleccionar carpeta de proyecto") -> dict[str, Any]:
        try:
            if self._window is None:
                raise RuntimeError("Ventana principal no inicializada")
            dialog_enum = getattr(webview, "FileDialog", None)
            dialog_type = (
                dialog_enum.FOLDER
                if dialog_enum is not None
                else getattr(webview, "FOLDER_DIALOG")
            )
            result = self._window.create_file_dialog(dialog_type, directory="")
            if not result:
                return _ok({"path": None})
            selected = result[0] if isinstance(result, (list, tuple)) else str(result)
            return _ok({"path": str(Path(selected).resolve())})
        except Exception as exc:
            return _err(exc)

    def create_project(
        self,
        folder_path: str,
        name: str,
        description: str = "",
        bounds_m: dict[str, float] | None = None,
        include_demo: bool = False,
    ) -> dict[str, Any]:
        try:
            data = project_store.create_project(
                folder_path=folder_path,
                name=name,
                description=description,
                bounds_m=bounds_m,
                include_demo=include_demo,
            )
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def create_demo_project(self, custom_name: str = "Demo Urbano") -> dict[str, Any]:
        try:
            base_dir = _get_default_demo_root()
            base_dir.mkdir(parents=True, exist_ok=True)
            slug = "demo_urbano"
            candidate = base_dir / slug
            counter = 1
            while (candidate / "index.json").exists():
                counter += 1
                candidate = base_dir / f"{slug}_{counter:02d}"
            data = project_store.create_project(
                folder_path=str(candidate),
                name=custom_name if counter == 1 else f"{custom_name} #{counter}",
                description="Proyecto demo de prueba para explorar edición de distritos, red vial, métricas y exportación.",
                bounds_m={"min_x": -500, "max_x": 500, "min_y": -500, "max_y": 500},
                include_demo=True,
            )
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def open_project(self, folder_path: str) -> dict[str, Any]:
        try:
            data = project_store.open_project(folder_path)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def save_changes(
        self, folder_path: str, dirty_payload: dict[str, Any]
    ) -> dict[str, Any]:
        try:
            data = project_store.save_changes(folder_path, dirty_payload)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def export_ai_package(
        self,
        folder_path: str,
        png_base64: str,
        dirty_payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        try:
            data = project_store.export_ai_package(
                folder_path=folder_path,
                png_base64=png_base64,
                dirty_payload=dirty_payload,
            )
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def remove_recent_project(self, folder_path: str) -> dict[str, Any]:
        try:
            recents = project_store.remove_recent_project(folder_path)
            return _ok({"recent_projects": recents})
        except Exception as exc:
            return _err(exc)

    def open_in_explorer(self, target_path: str) -> dict[str, Any]:
        try:
            p = Path(target_path).resolve()
            if os.name == "nt":
                if p.is_file():
                    subprocess.Popen(["explorer", "/select,", str(p)])
                elif p.is_dir():
                    os.startfile(str(p))  # type: ignore[attr-defined]
            return _ok({"opened": str(p)})
        except Exception as exc:
            return _err(exc)

    def pick_image(self, title: str = "Seleccionar imagen de fondo") -> dict[str, Any]:
        try:
            if self._window is None:
                raise RuntimeError("Ventana principal no inicializada")
            dialog_enum = getattr(webview, "FileDialog", None)
            dialog_type = (
                dialog_enum.OPEN
                if dialog_enum is not None
                else getattr(webview, "OPEN_DIALOG")
            )
            result = self._window.create_file_dialog(
                dialog_type,
                allow_multiple=False,
                file_types=("Imágenes (*.png;*.jpg;*.jpeg;*.webp)",),
            )
            if not result:
                return _ok({"path": None})
            selected = result[0] if isinstance(result, (list, tuple)) else str(result)
            return _ok({"path": str(Path(selected).resolve())})
        except Exception as exc:
            return _err(exc)

    def import_custom_backdrop(
        self, folder_path: str, source_image_path: str
    ) -> dict[str, Any]:
        try:
            data = project_store.import_custom_backdrop(folder_path, source_image_path)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def get_project_image_data_url(
        self, folder_path: str, rel_path: str
    ) -> dict[str, Any]:
        try:
            data_url = project_store.read_project_image_data_url(folder_path, rel_path)
            return _ok({"data_url": data_url})
        except Exception as exc:
            return _err(exc)

    def pick_dxf(self) -> dict[str, Any]:
        try:
            if self._window is None:
                raise RuntimeError("Ventana principal no inicializada")
            dialog_enum = getattr(webview, "FileDialog", None)
            dialog_type = (
                dialog_enum.OPEN
                if dialog_enum is not None
                else getattr(webview, "OPEN_DIALOG")
            )
            result = self._window.create_file_dialog(
                dialog_type,
                allow_multiple=False,
                file_types=(
                    "Planos CAD DXF (*.dxf;*.dwg)",
                    "Archivos DXF (*.dxf)",
                    "Todos los archivos (*.*)",
                ),
            )
            if not result:
                return _ok({"path": None})
            selected = result[0] if isinstance(result, (list, tuple)) else str(result)
            return _ok({"path": str(Path(selected).resolve())})
        except Exception as exc:
            return _err(exc)

    def audit_dxf(self, file_path: str) -> dict[str, Any]:
        try:
            data = dxf_importer.audit_dxf_file(file_path)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def import_dxf(
        self,
        folder_path: str,
        file_path: str,
        layer_mappings: list[dict[str, Any]] | None = None,
        scale_factor: float = 1.0,
        offset_x: float = 0.0,
        offset_y: float = 0.0,
        center_at_origin: bool = False,
    ) -> dict[str, Any]:
        try:
            data = dxf_importer.import_dxf_to_project(
                folder_path,
                file_path,
                layer_mappings=layer_mappings,
                scale_factor=scale_factor,
                offset_x=offset_x,
                offset_y=offset_y,
                center_at_origin=center_at_origin,
            )
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def cad_geometry_op(self, op: str, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            data = cad_ops.run_cad_op(op, payload)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def save_project_as(
        self,
        source_folder: str,
        target_folder: str,
        new_name: str | None = None,
        include_versions: bool = False,
    ) -> dict[str, Any]:
        try:
            data = project_store.save_project_as(
                source_folder,
                target_folder,
                new_name=new_name,
                include_versions=include_versions,
            )
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def list_versions(self, folder_path: str) -> dict[str, Any]:
        try:
            data = project_store.list_project_versions(folder_path)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def create_version(
        self,
        folder_path: str,
        label: str,
        note: str = "",
    ) -> dict[str, Any]:
        try:
            data = project_store.create_project_version(folder_path, label, note=note)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def restore_version(self, folder_path: str, version_id: str) -> dict[str, Any]:
        try:
            data = project_store.restore_project_version(folder_path, version_id)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def delete_version(self, folder_path: str, version_id: str) -> dict[str, Any]:
        try:
            data = project_store.delete_project_version(folder_path, version_id)
            return _ok(data)
        except Exception as exc:
            return _err(exc)

    def export_format(self, folder_path: str, fmt: str) -> dict[str, Any]:
        try:
            key = (fmt or "").strip().lower()
            if key == "dxf":
                return _ok(exporters.export_project_dxf(folder_path))
            if key == "svg":
                return _ok(exporters.export_project_svg(folder_path))
            if key == "geojson":
                return _ok(exporters.export_project_geojson(folder_path))
            raise ValueError(f"Formato de exportación no soportado: '{fmt}'")
        except Exception as exc:
            return _err(exc)
