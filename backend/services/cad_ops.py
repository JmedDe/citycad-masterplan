from __future__ import annotations

from typing import Any

from shapely.geometry import GeometryCollection, MultiPolygon, Polygon
from shapely.ops import unary_union


def _round_ring(coords: Any) -> list[list[float]]:
    pts = list(coords)
    if len(pts) >= 2 and pts[0][0] == pts[-1][0] and pts[0][1] == pts[-1][1]:
        pts = pts[:-1]
    return [[round(float(x), 2), round(float(y), 2)] for x, y in pts]


def _to_polygon(data: dict[str, Any] | None) -> Polygon | None:
    if not isinstance(data, dict):
        return None
    outer = data.get("outer") or []
    if len(outer) < 3:
        return None
    holes_raw = data.get("holes") or []
    holes = [h for h in holes_raw if isinstance(h, list) and len(h) >= 3]
    poly = Polygon(outer, holes) if holes else Polygon(outer)
    if not poly.is_valid:
        fixed = poly.buffer(0)
        if isinstance(fixed, Polygon):
            poly = fixed
        elif isinstance(fixed, MultiPolygon):
            parts = [g for g in fixed.geoms if g.area >= 0.5]
            if not parts:
                return None
            poly = max(parts, key=lambda g: g.area)
        else:
            return None
    if poly.is_empty or poly.area < 0.5:
        return None
    return poly


def _collect_polygon_geoms(geom: Any, out: list[Polygon]) -> None:
    if geom is None or geom.is_empty:
        return
    if isinstance(geom, Polygon):
        if geom.area >= 1.0:
            out.append(geom)
    elif isinstance(geom, (MultiPolygon, GeometryCollection)):
        for sub in geom.geoms:
            _collect_polygon_geoms(sub, out)


def _extract_polygons(geom: Any) -> list[dict[str, Any]]:
    polys: list[Polygon] = []
    _collect_polygon_geoms(geom, polys)
    result: list[dict[str, Any]] = []
    for p in polys:
        outer = _round_ring(p.exterior.coords)
        if len(outer) < 3:
            continue
        holes: list[list[list[float]]] = []
        for interior in p.interiors:
            hr = _round_ring(interior.coords)
            if len(hr) >= 3:
                holes.append(hr)
        result.append({"outer": outer, "holes": holes})
    return result


def run_cad_op(op: str, payload: dict[str, Any]) -> dict[str, Any]:
    if op == "union":
        raw_list = payload.get("polygons") or []
        polys = [p for item in raw_list if (p := _to_polygon(item)) is not None]
        if len(polys) < 2:
            raise ValueError("La operación UNION requiere al menos 2 polígonos válidos.")
        return {"polygons": _extract_polygons(unary_union(polys))}

    if op == "subtract":
        base = _to_polygon(payload.get("base"))
        if base is None:
            raise ValueError("El polígono base para SUBTRACT no es válido.")
        cutters_raw = payload.get("cutters") or []
        cutters = [p for item in cutters_raw if (p := _to_polygon(item)) is not None]
        if not cutters:
            raise ValueError("La operación SUBTRACT requiere al menos 1 polígono sustractor.")
        diff = base.difference(unary_union(cutters))
        return {"polygons": _extract_polygons(diff)}

    if op == "intersect":
        raw_list = payload.get("polygons") or []
        polys = [p for item in raw_list if (p := _to_polygon(item)) is not None]
        if len(polys) < 2:
            raise ValueError("La operación INTERSECT requiere al menos 2 polígonos válidos.")
        acc: Any = polys[0]
        for nxt in polys[1:]:
            acc = acc.intersection(nxt)
            if acc.is_empty:
                return {"polygons": []}
        return {"polygons": _extract_polygons(acc)}

    if op == "offset":
        poly = _to_polygon(payload.get("polygon"))
        if poly is None:
            raise ValueError("El polígono para OFFSET no es válido.")
        distance_m = float(payload.get("distance_m", 0.0))
        join_style = str(payload.get("join_style", "mitre")).lower()
        if join_style not in ("mitre", "round", "bevel"):
            join_style = "mitre"
        buffered = poly.buffer(
            distance_m,
            join_style=join_style,  # type: ignore[arg-type]
            mitre_limit=4.0,
            quad_segs=8,
        )
        return {"polygons": _extract_polygons(buffered)}

    if op == "courtyard_offset":
        poly = _to_polygon(payload.get("polygon"))
        if poly is None:
            raise ValueError("El polígono para patio interior no es válido.")
        wing_width_m = abs(float(payload.get("wing_width_m", 10.0)))
        if wing_width_m <= 0:
            raise ValueError("wing_width_m debe ser mayor a 0.")
        inner = poly.buffer(
            -wing_width_m,
            join_style="mitre",
            mitre_limit=4.0,
            quad_segs=8,
        )
        inner_polys: list[Polygon] = []
        _collect_polygon_geoms(inner, inner_polys)
        holes: list[list[list[float]]] = []
        for ip in inner_polys:
            ring = _round_ring(ip.exterior.coords)
            if len(ring) >= 3:
                holes.append(ring)
        return {"holes": holes}

    raise ValueError(f"Operación CAD desconocida: {op}")
