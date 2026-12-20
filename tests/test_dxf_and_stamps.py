from __future__ import annotations

import json
from pathlib import Path

import ezdxf
import pytest

from backend.services import project_store
from backend.services.dxf_importer import audit_dxf_file, import_dxf_to_project
from backend.services.project_store import create_project, open_project, save_changes


@pytest.fixture(autouse=True)
def _isolate_user_config(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        project_store, "_get_config_file", lambda: tmp_path / "test_config.json"
    )


def _make_sample_dxf(path: Path) -> Path:
    doc = ezdxf.new("R2018")
    doc.layers.add("07_ESTRUCTURAS", color=1)
    doc.layers.add("03_CALLES", color=3)
    doc.layers.add("01_EJES", color=5)

    msp = doc.modelspace()
    msp.add_lwpolyline([(10, 10), (50, 10), (50, 40), (10, 40)], close=True, dxfattribs={"layer": "07_ESTRUCTURAS"})
    msp.add_circle((80, 25), radius=10, dxfattribs={"layer": "07_ESTRUCTURAS"})
    msp.add_lwpolyline([(0, 0), (100, 0), (120, 40)], close=False, dxfattribs={"layer": "03_CALLES"})
    msp.add_line((0, -20), (120, -20), dxfattribs={"layer": "01_EJES"})
    doc.saveas(path)
    return path


def test_audit_dxf_and_selective_import(tmp_path: Path) -> None:
    dxf_path = _make_sample_dxf(tmp_path / "plano_test.dxf")
    audit = audit_dxf_file(str(dxf_path))

    assert audit["total_entities"] == 4
    layer_names = {l["name"]: l for l in audit["layers"]}
    assert layer_names["07_ESTRUCTURAS"]["entity_count"] == 2
    assert layer_names["07_ESTRUCTURAS"]["closed_count"] == 2
    assert layer_names["07_ESTRUCTURAS"]["suggested_target"] == "building"
    assert layer_names["03_CALLES"]["suggested_target"] == "road"
    assert layer_names["01_EJES"]["suggested_target"] == "overlay_only"

    proj_dir = tmp_path / "mi_mapa"
    create_project(str(proj_dir), "Mapa DXF Test", include_demo=False)

    res = import_dxf_to_project(
        str(proj_dir),
        str(dxf_path),
        layer_mappings=[
            {"layer_name": "07_ESTRUCTURAS", "target": "building", "default_height_m": 18.0},
            {"layer_name": "03_CALLES", "target": "road", "default_width_m": 10.0},
            {"layer_name": "01_EJES", "target": "overlay_only"},
        ],
    )

    summary = res["summary"]
    assert summary["buildings"] == 2
    assert summary["roads"] == 1
    assert summary["overlay_layers"] == 3
    assert (proj_dir / "referencias_cad" / "plano_test.dxf").is_file()
    assert (proj_dir / "referencias_cad" / "cad_overlay.json").is_file()

    reloaded = open_project(str(proj_dir))
    overlay_layers = {l["name"]: l for l in reloaded["cad_overlay"]["layers"]}
    assert overlay_layers["01_EJES"]["visible"] is True
    assert overlay_layers["07_ESTRUCTURAS"]["visible"] is False
    assert overlay_layers["03_CALLES"]["visible"] is False
    assert len(reloaded["roads"]["caminos"]) == 1
    assert reloaded["roads"]["caminos"][0]["ancho_m"] == 10.0


def test_dwg_error_when_missing_dxf_and_fallback_when_present(tmp_path: Path) -> None:
    dwg_only = tmp_path / "solo_dwg.dwg"
    dwg_only.write_bytes(b"AC1032_BINARY_DWG")
    with pytest.raises(ValueError, match="AutoCAD 2018 DXF"):
        audit_dxf_file(str(dwg_only))

    dwg_pair = tmp_path / "con_hermano.dwg"
    dwg_pair.write_bytes(b"AC1032_BINARY_DWG")
    _make_sample_dxf(tmp_path / "con_hermano.dxf")
    audit = audit_dxf_file(str(dwg_pair))
    assert audit["resolved_dxf_path"].endswith("con_hermano.dxf")


def test_incremental_stamps_and_cad_overlay_persistence(tmp_path: Path) -> None:
    proj_dir = tmp_path / "sellos_proj"
    create_project(str(proj_dir), "Sellos Test", include_demo=True)
    loaded = open_project(str(proj_dir))
    assert len(loaded["stamps"]["sellos"]) >= 10

    stamps_payload = {
        "schema_version": 1,
        "sellos": [
            *loaded["stamps"]["sellos"],
            {
                "id": "SELLO_TEST_CUSTOM",
                "nombre": "Bunker 20x12",
                "categoria": "Custom",
                "ancho_m": 20.0,
                "largo_m": 12.0,
                "altura_m": 6.0,
                "forma": "rect",
                "asset_ref": "BP_Bunker",
                "asset_state": "placeholder",
                "tags": ["test"],
                "notas": "",
            },
        ],
    }
    res = save_changes(str(proj_dir), {"stamps": stamps_payload})
    assert res["saved_files"] == ["catalogo_sellos.json"]

    raw_stamps = json.loads((proj_dir / "catalogo_sellos.json").read_text(encoding="utf-8"))
    assert any(s["id"] == "SELLO_TEST_CUSTOM" for s in raw_stamps["sellos"])


def test_dxf_cleanup_polygonize_road_strips_and_clip_bbox(tmp_path: Path) -> None:
    doc = ezdxf.new("R2018")
    doc.layers.add("02_PT_CASAS", color=2)
    doc.layers.add("03_CALLES", color=4)
    msp = doc.modelspace()

    # Parcela formada por 4 líneas abiertas dentro del mapa
    msp.add_line((10, 10), (60, 10), dxfattribs={"layer": "02_PT_CASAS"})
    msp.add_line((60, 10), (60, 50), dxfattribs={"layer": "02_PT_CASAS"})
    msp.add_line((60, 50), (10, 50), dxfattribs={"layer": "02_PT_CASAS"})
    msp.add_line((10, 50), (10, 10), dxfattribs={"layer": "02_PT_CASAS"})
    # Objeto suelto fuera de clip_bbox
    msp.add_lwpolyline([(500, 500), (530, 500), (530, 530), (500, 530)], close=True, dxfattribs={"layer": "02_PT_CASAS"})

    # Tira limpia de calle de 5 m de ancho x 80 m de largo
    msp.add_lwpolyline([(0, -2.5), (80, -2.5), (80, 2.5), (0, 2.5)], close=True, dxfattribs={"layer": "03_CALLES"})
    # Polígono complejo agrupado (en L) que NO debe convertirse en camino sino permanecer en calco
    msp.add_lwpolyline([(0, 20), (40, 20), (40, 40), (20, 40), (20, 60), (0, 60)], close=True, dxfattribs={"layer": "03_CALLES"})

    dxf_path = tmp_path / "cleanup.dxf"
    doc.saveas(dxf_path)

    proj_dir = tmp_path / "clean_proj"
    create_project(str(proj_dir), "Cleanup Test", include_demo=False)
    res = import_dxf_to_project(
        str(proj_dir),
        str(dxf_path),
        layer_mappings=[
            {
                "layer_name": "02_PT_CASAS",
                "target": "building",
                "polygonize_open": True,
                "default_height_m": 1.5,
                "building_type": "parcela_relleno",
                "asset_state": "libre",
            },
            {
                "layer_name": "03_CALLES",
                "target": "road",
                "extract_road_strips": True,
                "road_type": "paseo",
                "keep_overlay_visible": True,
            },
        ],
        clip_bbox=[-100.0, -100.0, 100.0, 100.0],
    )

    assert res["summary"]["buildings"] == 1
    assert res["summary"]["roads"] == 1

    reloaded = open_project(str(proj_dir))
    ed = reloaded["districts"][0]["geometry"]["edificios"][0]
    assert ed["tipo"] == "parcela_relleno"
    assert ed["estado_activo"] == "libre"
    assert ed["altura_m"] == 1.5

    road = reloaded["roads"]["caminos"][0]
    assert road["ancho_m"] == 5.0
    assert len(road["puntos"]) == 2
    assert {l["name"]: l["visible"] for l in reloaded["cad_overlay"]["layers"]}["03_CALLES"] is True
