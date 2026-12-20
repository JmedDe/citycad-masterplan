from __future__ import annotations

import base64
import io
import json
import time
from pathlib import Path

from PIL import Image
import pytest

from backend.services import project_store


@pytest.fixture(autouse=True)
def _isolate_user_config(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        project_store, "_get_config_file", lambda: tmp_path / "test_config.json"
    )


def _make_sample_png_base64() -> str:
    img = Image.new("RGBA", (64, 64), (255, 212, 59, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_create_empty_and_demo_projects(tmp_path: Path) -> None:
    empty_dir = tmp_path / "proyecto_vacio"
    res_empty = project_store.create_project(
        folder_path=str(empty_dir),
        name="Proyecto Vacio",
        description="Prueba limpia",
        include_demo=False,
    )
    assert res_empty["index"]["nombre"] == "Proyecto Vacio"
    assert (empty_dir / "index.json").is_file()
    assert (empty_dir / "METRICAS_ESCALA.md").is_file()
    assert (empty_dir / "red_vial" / "caminos.json").is_file()
    assert (empty_dir / "narrativa" / "eventos.json").is_file()
    assert not (empty_dir / "editor").exists()

    demo_dir = tmp_path / "proyecto_demo"
    res_demo = project_store.create_project(
        folder_path=str(demo_dir),
        name="Demo Estepa",
        include_demo=True,
    )
    assert len(res_demo["districts"]) == 4
    assert len(res_demo["roads"]["caminos"]) == 4
    assert len(res_demo["events"]["pois"]) == 5

    index_size = (demo_dir / "index.json").stat().st_size
    assert index_size < 6000, f"index.json debe ser ligero, fue {index_size} bytes"

    d01_summary = next(
        d for d in res_demo["index"]["distritos"] if d["id"] == "D01_TORRES_CENTRALES"
    )
    # Poligono [-160..160] x [-80..180] = 320 * 260 = 83200 m2
    assert d01_summary["area_m2"] == 83200.0
    assert d01_summary["bbox"] == [-160.0, -80.0, 160.0, 180.0]
    assert d01_summary["centroide"] == [0.0, 50.0]


def test_incremental_save_only_touches_modified_files(tmp_path: Path) -> None:
    demo_dir = tmp_path / "demo_incremental"
    loaded = project_store.create_project(
        folder_path=str(demo_dir),
        name="Incremental Test",
        include_demo=True,
    )

    d1_notes = demo_dir / "distritos" / "D01_TORRES_CENTRALES" / "notas.md"
    d1_geo = demo_dir / "distritos" / "D01_TORRES_CENTRALES" / "geometria.json"
    d2_geo = demo_dir / "distritos" / "D02_EJE_COMERCIAL" / "geometria.json"
    roads_file = demo_dir / "red_vial" / "caminos.json"
    index_file = demo_dir / "index.json"

    mtimes_before = {
        "d1_notes": d1_notes.stat().st_mtime_ns,
        "d1_geo": d1_geo.stat().st_mtime_ns,
        "d2_geo": d2_geo.stat().st_mtime_ns,
        "roads": roads_file.stat().st_mtime_ns,
        "index": index_file.stat().st_mtime_ns,
    }

    time.sleep(0.03)

    # Caso 1: editar SOLO notas.md de D01
    res_notes = project_store.save_changes(
        str(demo_dir),
        {"districts_notes": {"D01_TORRES_CENTRALES": "# Nota editada\n"}},
    )
    assert res_notes["saved_files"] == ["distritos/D01_TORRES_CENTRALES/notas.md"]
    assert d1_notes.stat().st_mtime_ns > mtimes_before["d1_notes"]
    assert d1_geo.stat().st_mtime_ns == mtimes_before["d1_geo"]
    assert d2_geo.stat().st_mtime_ns == mtimes_before["d2_geo"]
    assert roads_file.stat().st_mtime_ns == mtimes_before["roads"]
    assert index_file.stat().st_mtime_ns == mtimes_before["index"]

    time.sleep(0.03)
    mtimes_before["d1_notes"] = d1_notes.stat().st_mtime_ns

    # Caso 2: editar geometría de D01 (debe actualizar D01 + index.json, NO D02 ni caminos)
    d1 = next(d for d in loaded["districts"] if d["meta"]["id"] == "D01_TORRES_CENTRALES")
    geo_edited = dict(d1["geometry"])
    geo_edited["poligono"] = [[-100, 100], [100, 100], [100, -100], [-100, -100]]

    res_geo = project_store.save_changes(
        str(demo_dir),
        {"districts_geometry": {"D01_TORRES_CENTRALES": geo_edited}},
    )
    assert "distritos/D01_TORRES_CENTRALES/geometria.json" in res_geo["saved_files"]
    assert "index.json" in res_geo["saved_files"]
    assert d1_geo.stat().st_mtime_ns > mtimes_before["d1_geo"]
    assert index_file.stat().st_mtime_ns > mtimes_before["index"]
    assert d2_geo.stat().st_mtime_ns == mtimes_before["d2_geo"]
    assert roads_file.stat().st_mtime_ns == mtimes_before["roads"]

    d1_idx = next(
        d for d in res_geo["index"]["distritos"] if d["id"] == "D01_TORRES_CENTRALES"
    )
    assert d1_idx["area_m2"] == 40000.0
    assert d1_idx["centroide"] == [0.0, 0.0]


def test_export_ai_package_creates_valid_png_and_syncs_index(tmp_path: Path) -> None:
    demo_dir = tmp_path / "demo_export"
    project_store.create_project(
        folder_path=str(demo_dir),
        name="Export Test",
        include_demo=True,
    )

    result = project_store.export_ai_package(
        folder_path=str(demo_dir),
        png_base64=_make_sample_png_base64(),
        dirty_payload=None,
    )
    png_path = Path(result["png_path"])
    assert png_path.is_file()
    with Image.open(png_path) as im:
        assert im.format == "PNG"
        assert im.size == (64, 64)
    assert result["index_size_bytes"] > 100
    loaded_index = json.loads((demo_dir / "index.json").read_text(encoding="utf-8"))
    assert loaded_index["nombre"] == "Export Test"


def test_atmosphere_icons_and_custom_backdrop_persistence(tmp_path: Path) -> None:
    import pytest

    demo_dir = tmp_path / "demo_atmo"
    loaded = project_store.create_project(
        folder_path=str(demo_dir),
        name="Atmosfera Test",
        include_demo=True,
    )
    assert loaded["index"]["ambientacion"]["fondo_preset"] == "estepa_fria"
    d1 = next(d for d in loaded["districts"] if d["meta"]["id"] == "D01_TORRES_CENTRALES")
    assert d1["geometry"]["edificios"][0]["icono"] == "torre"
    assert d1["geometry"]["edificios"][0]["skin"] == "techo_torre"
    assert d1["geometry"]["edificios"][0]["skin_modo"] == "estirar"
    assert loaded["roads"]["caminos"][0]["skin"] == "via_adoquin"
    assert loaded["events"]["pois"][0]["icono"] == "narrativa"

    # Crear imagen externa y cargarla como fondo personalizado
    src_img = tmp_path / "boceto_terreno.jpg"
    Image.new("RGB", (3000, 1500), (20, 28, 38)).save(src_img, format="JPEG")

    res = project_store.import_custom_backdrop(str(demo_dir), str(src_img))
    assert res["rel_path"] == "referencias_cad/fondo_personalizado.png"
    assert res["data_url"].startswith("data:image/png;base64,")
    assert res["index"]["ambientacion"]["fondo_preset"] == "personalizado"

    stored_png = demo_dir / "referencias_cad" / "fondo_personalizado.png"
    assert stored_png.is_file()
    with Image.open(stored_png) as im:
        assert max(im.size) <= 2560

    read_back = project_store.read_project_image_data_url(str(demo_dir), res["rel_path"])
    assert read_back.startswith("data:image/png;base64,")

    # Bloqueo estricto de path traversal
    with pytest.raises(PermissionError):
        project_store.read_project_image_data_url(str(demo_dir), "../boceto_terreno.jpg")


def test_landscape_zones_incremental_save_and_area(tmp_path: Path) -> None:
    demo_dir = tmp_path / "demo_landscape"
    loaded = project_store.create_project(
        folder_path=str(demo_dir),
        name="Paisaje Test",
        include_demo=True,
    )
    assert len(loaded["landscape"]["zonas"]) == 3
    assert loaded["index"]["estadisticas"]["paisaje"] == 3

    d1_geo = demo_dir / "distritos" / "D01_TORRES_CENTRALES" / "geometria.json"
    roads_file = demo_dir / "red_vial" / "caminos.json"
    d1_mtime = d1_geo.stat().st_mtime_ns
    roads_mtime = roads_file.stat().st_mtime_ns

    time.sleep(0.03)
    new_landscape = {
        "schema_version": 1,
        "zonas": [
            {
                "id": "PAIS_AGUA_01",
                "nombre": "Laguna Estepa",
                "tipo": "agua",
                "poligono": [[0, 0], [50, 0], [50, 40], [0, 40]],
                "cota_m": -1.0,
                "densidad_arboles": 0.0,
                "area_m2": 0.0,
                "notas": "",
            }
        ],
    }
    res = project_store.save_changes(str(demo_dir), {"landscape": new_landscape})
    assert "entorno/paisaje.json" in res["saved_files"]
    assert "index.json" in res["saved_files"]
    assert d1_geo.stat().st_mtime_ns == d1_mtime
    assert roads_file.stat().st_mtime_ns == roads_mtime
    assert res["index"]["estadisticas"]["paisaje"] == 1

    reopened = project_store.open_project(str(demo_dir))
    assert reopened["landscape"]["zonas"][0]["area_m2"] == 2000.0


def test_polygon_circle_and_courtyard_buildings_persistence(tmp_path: Path) -> None:
    demo_dir = tmp_path / "demo_shapes"
    loaded = project_store.create_project(
        folder_path=str(demo_dir),
        name="Shapes Test",
        include_demo=True,
    )

    d1 = next(d for d in loaded["districts"] if d["meta"]["id"] == "D01_TORRES_CENTRALES")
    d2_geo = demo_dir / "distritos" / "D02_EJE_COMERCIAL" / "geometria.json"
    d2_mtime = d2_geo.stat().st_mtime_ns
    index_file = demo_dir / "index.json"
    index_mtime = index_file.stat().st_mtime_ns

    geo_edited = dict(d1["geometry"])
    geo_edited["edificios"] = [
        *geo_edited["edificios"],
        {
            "id": "ED_CHAFLAN_01",
            "nombre": "Bloque Chaflán 45°",
            "tipo": "edificio",
            "forma": "poligono",
            "rect": None,
            "poligono": [[0.0, 40.0], [50.0, 40.0], [65.0, 15.0], [50.0, -10.0], [0.0, -10.0]],
            "huecos": [],
            "altura_m": 22.0,
            "cota_base_m": 2.0,
            "color": None,
            "estado_activo": "placeholder",
            "asset_ref": "",
            "blueprint": "",
            "stamp_id": None,
            "mood_tension": None,
            "estado_narrativo": None,
            "icono": "",
            "skin": "techo_comercial",
            "skin_modo": "auto",
            "notas": "",
        },
        {
            "id": "ED_ROTONDA_01",
            "nombre": "Anillo Plaza Central",
            "tipo": "edificio",
            "forma": "anillo",
            "rect": None,
            "poligono": [[20.0, 0.0], [0.0, 20.0], [-20.0, 0.0], [0.0, -20.0]],
            "huecos": [[[10.0, 0.0], [0.0, 10.0], [-10.0, 0.0], [0.0, -10.0]]],
            "altura_m": 16.0,
            "cota_base_m": 2.0,
            "color": None,
            "estado_activo": "en_curso",
            "asset_ref": "",
            "blueprint": "",
            "stamp_id": None,
            "mood_tension": None,
            "estado_narrativo": None,
            "icono": "parque",
            "skin": "techo_plaza",
            "skin_modo": "auto",
            "notas": "Edificio que encierra una plaza interior",
        },
    ]

    time.sleep(0.03)
    res = project_store.save_changes(
        str(demo_dir),
        {"districts_geometry": {"D01_TORRES_CENTRALES": geo_edited}},
    )
    assert "distritos/D01_TORRES_CENTRALES/geometria.json" in res["saved_files"]
    assert "index.json" in res["saved_files"]
    assert d2_geo.stat().st_mtime_ns == d2_mtime
    assert index_file.stat().st_mtime_ns > index_mtime

    reopened = project_store.open_project(str(demo_dir))
    d1_re = next(d for d in reopened["districts"] if d["meta"]["id"] == "D01_TORRES_CENTRALES")
    by_id = {b["id"]: b for b in d1_re["geometry"]["edificios"]}

    assert by_id["ED_TORRE_EON"]["rect"] is not None
    assert by_id["ED_TORRE_EON"]["forma"] == "rect"

    assert by_id["ED_CHAFLAN_01"]["rect"] is None
    assert by_id["ED_CHAFLAN_01"]["forma"] == "poligono"
    assert by_id["ED_CHAFLAN_01"]["poligono"] == [
        [0.0, 40.0],
        [50.0, 40.0],
        [65.0, 15.0],
        [50.0, -10.0],
        [0.0, -10.0],
    ]
    assert by_id["ED_CHAFLAN_01"]["huecos"] == []

    assert by_id["ED_ROTONDA_01"]["rect"] is None
    assert by_id["ED_ROTONDA_01"]["forma"] == "anillo"
    assert by_id["ED_ROTONDA_01"]["huecos"] == [
        [[10.0, 0.0], [0.0, 10.0], [-10.0, 0.0], [0.0, -10.0]]
    ]


def test_non_destructive_cad_mod_persistence(tmp_path: Path) -> None:
    demo_dir = tmp_path / "demo_cad_mod"
    loaded = project_store.create_project(
        folder_path=str(demo_dir),
        name="CadMod Test",
        include_demo=True,
    )

    # Entidades legacy sin cad_mod deben abrir con cad_mod = None
    assert loaded["roads"]["caminos"][0]["cad_mod"] is None
    d1 = next(d for d in loaded["districts"] if d["meta"]["id"] == "D01_TORRES_CENTRALES")
    assert d1["geometry"]["cad_mod"] is None
    assert d1["geometry"]["edificios"][0]["cad_mod"] is None

    # Añadir cad_mod no destructivo a camino, edificio y paisaje
    roads_edited = dict(loaded["roads"])
    base_road_pts = [[0.0, 0.0], [80.0, 0.0], [80.0, 60.0]]
    roads_edited["caminos"] = [
        {**roads_edited["caminos"][0], "puntos": base_road_pts, "cad_mod": {"tipo": "fillet", "valor": 12.0}},
        *roads_edited["caminos"][1:],
    ]

    land_edited = dict(loaded["landscape"])
    land_edited["zonas"] = [
        {**land_edited["zonas"][0], "cad_mod": {"tipo": "smooth", "valor": 2.0}},
        *land_edited["zonas"][1:],
    ]

    geo_edited = dict(d1["geometry"])
    geo_edited["edificios"] = [
        {
            **geo_edited["edificios"][0],
            "forma": "poligono",
            "rect": None,
            "poligono": [[0.0, 20.0], [30.0, 20.0], [30.0, 0.0], [0.0, 0.0]],
            "huecos": [],
            "cad_mod": {"tipo": "chamfer", "valor": 5.0},
        },
        *geo_edited["edificios"][1:],
    ]

    project_store.save_changes(
        str(demo_dir),
        {
            "roads": roads_edited,
            "landscape": land_edited,
            "districts_geometry": {"D01_TORRES_CENTRALES": geo_edited},
        },
    )

    reopened = project_store.open_project(str(demo_dir))
    assert reopened["roads"]["caminos"][0]["puntos"] == base_road_pts
    assert reopened["roads"]["caminos"][0]["cad_mod"] == {"tipo": "fillet", "valor": 12.0}
    assert reopened["landscape"]["zonas"][0]["cad_mod"] == {"tipo": "smooth", "valor": 2.0}
    d1_re = next(d for d in reopened["districts"] if d["meta"]["id"] == "D01_TORRES_CENTRALES")
    assert d1_re["geometry"]["edificios"][0]["cad_mod"] == {"tipo": "chamfer", "valor": 5.0}
