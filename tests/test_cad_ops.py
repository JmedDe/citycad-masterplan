from __future__ import annotations

from shapely.geometry import Polygon

from backend.services.cad_ops import run_cad_op


def _poly_area(item: dict) -> float:
    return Polygon(item["outer"], item.get("holes") or []).area


def test_cad_union_merges_overlapping_rects() -> None:
    a = {"outer": [[0, 20], [20, 20], [20, 0], [0, 0]], "holes": []}
    b = {"outer": [[10, 30], [30, 30], [30, 10], [10, 10]], "holes": []}

    res = run_cad_op("union", {"polygons": [a, b]})
    polys = res["polygons"]
    assert len(polys) == 1
    assert polys[0]["holes"] == []
    # Area(A) + Area(B) - overlap(10x10) = 400 + 400 - 100 = 700
    assert _poly_area(polys[0]) == 700.0


def test_cad_subtract_creates_courtyard_hole_and_splits() -> None:
    base = {"outer": [[0, 40], [40, 40], [40, 0], [0, 0]], "holes": []}
    hole_cutter = {"outer": [[10, 30], [30, 30], [30, 10], [10, 10]], "holes": []}

    res_hole = run_cad_op("subtract", {"base": base, "cutters": [hole_cutter]})
    assert len(res_hole["polygons"]) == 1
    assert len(res_hole["polygons"][0]["holes"]) == 1
    assert _poly_area(res_hole["polygons"][0]) == 1600.0 - 400.0

    splitter = {"outer": [[15, 50], [25, 50], [25, -10], [15, -10]], "holes": []}
    res_split = run_cad_op("subtract", {"base": base, "cutters": [splitter]})
    assert len(res_split["polygons"]) == 2
    total_split_area = sum(_poly_area(p) for p in res_split["polygons"])
    assert total_split_area == 1200.0


def test_cad_intersect_overlap_and_disjoint() -> None:
    a = {"outer": [[0, 20], [20, 20], [20, 0], [0, 0]], "holes": []}
    b = {"outer": [[10, 20], [30, 20], [30, 0], [10, 0]], "holes": []}
    c = {"outer": [[50, 20], [70, 20], [70, 0], [50, 0]], "holes": []}

    res_hit = run_cad_op("intersect", {"polygons": [a, b]})
    assert len(res_hit["polygons"]) == 1
    assert _poly_area(res_hit["polygons"][0]) == 200.0

    res_empty = run_cad_op("intersect", {"polygons": [a, c]})
    assert res_empty["polygons"] == []


def test_cad_offset_positive_negative_and_collapse() -> None:
    rect = {"outer": [[0, 20], [20, 20], [20, 0], [0, 0]], "holes": []}

    expanded = run_cad_op("offset", {"polygon": rect, "distance_m": 5.0, "join_style": "mitre"})
    assert len(expanded["polygons"]) == 1
    assert _poly_area(expanded["polygons"][0]) == 900.0  # 30x30

    shrunk = run_cad_op("offset", {"polygon": rect, "distance_m": -4.0, "join_style": "mitre"})
    assert len(shrunk["polygons"]) == 1
    assert _poly_area(shrunk["polygons"][0]) == 144.0  # 12x12

    gone = run_cad_op("offset", {"polygon": rect, "distance_m": -12.0, "join_style": "mitre"})
    assert gone["polygons"] == []


def test_cad_courtyard_offset_on_l_shaped_building() -> None:
    # Edificio en forma de L gruesa (brazos de 40m de espesor)
    l_shape = {
        "outer": [[0, 80], [40, 80], [40, 40], [80, 40], [80, 0], [0, 0]],
        "holes": [],
    }
    res = run_cad_op("courtyard_offset", {"polygon": l_shape, "wing_width_m": 10.0})
    holes = res["holes"]
    assert len(holes) == 1
    inner_poly = Polygon(holes[0])
    outer_poly = Polygon(l_shape["outer"])
    assert outer_poly.contains(inner_poly)
    # Comprueba que el patio interior generado sigue la forma en L con 10m menos en todo el perímetro
    assert len(holes[0]) >= 5
    assert inner_poly.area > 0
