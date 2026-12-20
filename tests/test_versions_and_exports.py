from __future__ import annotations

import json
from pathlib import Path

import ezdxf

from backend.services.exporters import (
    export_project_dxf,
    export_project_geojson,
    export_project_svg,
)
from backend.services.project_store import (
    create_project,
    create_project_version,
    delete_project_version,
    list_project_versions,
    open_project,
    restore_project_version,
    save_changes,
    save_project_as,
)


def _make_demo(tmp_path: Path, name: str = "Demo QoL"):
    proj_dir = tmp_path / "proj_a"
    created = create_project(str(proj_dir), name, "Prueba de versiones y export", include_demo=True)
    return proj_dir, created


def test_versions_ab_create_list_restore_with_auto_backup_and_delete(tmp_path: Path):
    proj_dir, created = _make_demo(tmp_path, "Proyecto Base A")

    # Crear snapshot inicial A
    snap_a = create_project_version(str(proj_dir), "Propuesta_A", "Estado inicial")
    v_a_id = snap_a["version"]["id"]
    assert snap_a["version"]["stats"]["distritos"] == len(created["districts"])
    assert len(list_project_versions(str(proj_dir))) == 1

    # Modificar nombre del proyecto y guardar
    save_changes(str(proj_dir), {"project_settings": {"nombre": "Proyecto Modificado B"}})
    assert open_project(str(proj_dir))["index"]["nombre"] == "Proyecto Modificado B"

    # Restaurar snapshot A (debe crear respaldo automático previo)
    restored = restore_project_version(str(proj_dir), v_a_id)
    assert restored["project"]["index"]["nombre"] == "Proyecto Base A"
    versions_after = restored["versions"]
    assert len(versions_after) == 2
    assert any(v["nombre"].startswith("auto_antes_de_") for v in versions_after)

    # Eliminar snapshot A
    remaining = delete_project_version(str(proj_dir), v_a_id)
    assert all(v["id"] != v_a_id for v in remaining)


def test_save_project_as_clones_and_renames(tmp_path: Path):
    proj_dir, _ = _make_demo(tmp_path, "Ciudad Original")
    create_project_version(str(proj_dir), "Snap_Original", "No copiar por defecto")

    clone_dir = tmp_path / "proj_clone"
    res = save_project_as(str(proj_dir), str(clone_dir), new_name="Ciudad Clonada", include_versions=False)

    assert Path(res["target_path"]).resolve() == clone_dir.resolve()
    assert res["project"]["index"]["nombre"] == "Ciudad Clonada"
    assert not (clone_dir / "versiones").exists()
    assert (clone_dir / "index.json").is_file()
    # El origen permanece intacto
    assert open_project(str(proj_dir))["index"]["nombre"] == "Ciudad Original"


def test_export_dxf_svg_geojson(tmp_path: Path):
    proj_dir, _ = _make_demo(tmp_path, "Ciudad Export Test")

    # 1. DXF válido con capas en metros
    dxf_res = export_project_dxf(str(proj_dir))
    dxf_path = Path(dxf_res["path"])
    assert dxf_res["format"] == "dxf"
    assert dxf_path.is_file()
    doc = ezdxf.readfile(str(dxf_path))
    assert doc.header.get("$INSUNITS") == 6
    assert "DISTRITOS" in doc.layers
    assert "EDIFICIOS" in doc.layers
    assert "CAMINOS" in doc.layers
    assert dxf_res["counts"]["edificios"] > 0

    # 2. SVG válido con grupos de capas
    svg_res = export_project_svg(str(proj_dir))
    svg_path = Path(svg_res["path"])
    assert svg_res["format"] == "svg"
    assert svg_path.is_file()
    svg_text = svg_path.read_text(encoding="utf-8")
    assert "<svg " in svg_text
    assert 'id="distritos"' in svg_text
    assert 'id="edificios"' in svg_text
    assert 'id="caminos"' in svg_text
    assert 'fill-rule="evenodd"' in svg_text

    # 3. GeoJSON FeatureCollection válido
    gj_res = export_project_geojson(str(proj_dir))
    gj_path = Path(gj_res["path"])
    assert gj_res["format"] == "geojson"
    assert gj_path.is_file()
    gj_data = json.loads(gj_path.read_text(encoding="utf-8"))
    assert gj_data["type"] == "FeatureCollection"
    layers_seen = {f["properties"]["layer"] for f in gj_data["features"]}
    assert {"distrito", "edificio", "camino", "poi"}.issubset(layers_seen)
