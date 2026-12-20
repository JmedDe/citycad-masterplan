from __future__ import annotations

import math
import re
from datetime import datetime
from html import escape
from pathlib import Path
from typing import Any

import ezdxf

from backend.services.project_store import (
    atomic_write_json,
    atomic_write_text,
    open_project,
)


def _is_y_up(index_data: dict[str, Any]) -> bool:
    coords = index_data.get("coordenadas") or {}
    return coords.get("sistema", "blender_cad_y_up") == "blender_cad_y_up"


def _building_rect_corners(rect: dict[str, Any], y_up: bool) -> list[list[float]]:
    x = float(rect.get("x", 0.0))
    y = float(rect.get("y", 0.0))
    w = float(rect.get("width", 0.0))
    h = float(rect.get("height", 0.0))
    rot_deg = float(rect.get("rotation", 0.0))
    rad = math.radians(rot_deg)
    cos_r = math.cos(rad)
    sin_r = math.sin(rad)

    local = [(0.0, 0.0), (w, 0.0), (w, h), (0.0, h)]
    corners: list[list[float]] = []
    for lx, ly in local:
        dx = lx * cos_r - ly * sin_r
        dy = lx * sin_r + ly * cos_r
        wx = round(x + dx, 3)
        wy = round((y - dy) if y_up else (y + dy), 3)
        corners.append([wx, wy])
    return corners


def _building_outer_and_holes(
    b: dict[str, Any],
    y_up: bool,
) -> tuple[list[list[float]], list[list[list[float]]]]:
    rect = b.get("rect")
    if rect:
        return _building_rect_corners(rect, y_up), []
    outer = b.get("poligono") or []
    holes = b.get("huecos") or []
    return outer, holes


def _export_dest_path(
    project_dir: Path,
    project_name: str,
    ext: str,
    custom_name: str | None = None,
) -> Path:
    exports_dir = project_dir / "exports"
    exports_dir.mkdir(parents=True, exist_ok=True)
    base_raw = (custom_name or "").strip() or project_name or "masterplan"
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", base_raw).strip("_").lower()[:40] or "masterplan"
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    return exports_dir / f"{slug}_{ts}.{ext.lstrip('.')}"


def _close_ring(pts: list[list[float]]) -> list[list[float]]:
    if len(pts) < 3:
        return pts
    first = [float(pts[0][0]), float(pts[0][1])]
    last = [float(pts[-1][0]), float(pts[-1][1])]
    out = [[float(p[0]), float(p[1])] for p in pts]
    if abs(first[0] - last[0]) > 1e-6 or abs(first[1] - last[1]) > 1e-6:
        out.append(first)
    return out


def export_project_dxf(folder_path: str) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    loaded = open_project(str(project_dir))
    index_data = loaded.get("index", {})
    y_up = _is_y_up(index_data)
    districts = loaded.get("districts", [])
    roads = (loaded.get("roads") or {}).get("caminos", [])
    zones = (loaded.get("landscape") or {}).get("zonas", [])
    pois = (loaded.get("events") or {}).get("pois", [])

    doc = ezdxf.new("R2010")
    doc.header["$INSUNITS"] = 6  # metros

    layer_defs = [
        ("DISTRITOS", 2),
        ("PAISAJE", 3),
        ("CAMINOS", 4),
        ("EDIFICIOS", 1),
        ("EDIFICIOS_HUECOS", 8),
        ("POIS", 6),
        ("ETIQUETAS", 7),
    ]
    for name, aci in layer_defs:
        if name not in doc.layers:
            doc.layers.add(name=name, color=aci)

    msp = doc.modelspace()
    counts = {"distritos": 0, "paisaje": 0, "caminos": 0, "edificios": 0, "pois": 0}

    for d in districts:
        meta = d.get("meta") or {}
        geo = d.get("geometry") or {}
        poly = geo.get("poligono") or []
        if len(poly) >= 3:
            msp.add_lwpolyline(
                [(float(p[0]), float(p[1])) for p in poly],
                close=True,
                dxfattribs={"layer": "DISTRITOS"},
            )
            counts["distritos"] += 1
            cen = meta.get("centroide") or [0.0, 0.0]
            msp.add_text(
                str(meta.get("id", "")),
                dxfattribs={"layer": "ETIQUETAS", "height": 4.0},
            ).set_placement((float(cen[0]), float(cen[1])))

        for b in geo.get("edificios") or []:
            outer, holes = _building_outer_and_holes(b, y_up)
            if len(outer) >= 3:
                msp.add_lwpolyline(
                    [(float(p[0]), float(p[1])) for p in outer],
                    close=True,
                    dxfattribs={"layer": "EDIFICIOS"},
                )
                counts["edificios"] += 1
            for h in holes:
                if len(h) >= 3:
                    msp.add_lwpolyline(
                        [(float(p[0]), float(p[1])) for p in h],
                        close=True,
                        dxfattribs={"layer": "EDIFICIOS_HUECOS"},
                    )

    for z in zones:
        poly = z.get("poligono") or []
        if len(poly) >= 3:
            msp.add_lwpolyline(
                [(float(p[0]), float(p[1])) for p in poly],
                close=True,
                dxfattribs={"layer": "PAISAJE"},
            )
            counts["paisaje"] += 1

    for r in roads:
        pts = r.get("puntos") or []
        if len(pts) >= 2:
            msp.add_lwpolyline(
                [(float(p[0]), float(p[1])) for p in pts],
                close=bool(r.get("cerrado")) and len(pts) >= 3,
                dxfattribs={"layer": "CAMINOS"},
            )
            counts["caminos"] += 1

    for poi in pois:
        px = float(poi.get("x", 0.0))
        py = float(poi.get("y", 0.0))
        msp.add_circle((px, py), radius=4.0, dxfattribs={"layer": "POIS"})
        msp.add_text(
            str(poi.get("id", "")),
            dxfattribs={"layer": "ETIQUETAS", "height": 3.0},
        ).set_placement((px + 5.0, py + 2.0))
        counts["pois"] += 1

    out_path = _export_dest_path(project_dir, str(index_data.get("nombre", "masterplan")), "dxf")
    doc.saveas(str(out_path))

    return {
        "path": str(out_path),
        "format": "dxf",
        "size_bytes": out_path.stat().st_size,
        "counts": counts,
    }


def export_project_svg(folder_path: str) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    loaded = open_project(str(project_dir))
    index_data = loaded.get("index", {})
    y_up = _is_y_up(index_data)
    lim = (index_data.get("coordenadas") or {}).get("limites_m") or {
        "min_x": -600,
        "max_x": 600,
        "min_y": -600,
        "max_y": 600,
    }
    districts = loaded.get("districts", [])
    roads = (loaded.get("roads") or {}).get("caminos", [])
    zones = (loaded.get("landscape") or {}).get("zonas", [])
    pois = (loaded.get("events") or {}).get("pois", [])

    margin = 20.0
    min_x = float(lim.get("min_x", -600)) - margin
    max_x = float(lim.get("max_x", 600)) + margin
    min_y = float(lim.get("min_y", -600)) - margin
    max_y = float(lim.get("max_y", 600)) + margin
    vw = max(100.0, max_x - min_x)
    vh = max(100.0, max_y - min_y)

    def to_svg(pt: list[float]) -> tuple[float, float]:
        sx = float(pt[0])
        sy = -float(pt[1]) if y_up else float(pt[1])
        return sx, sy

    vb_y = -max_y if y_up else min_y
    lines: list[str] = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{min_x:.2f} {vb_y:.2f} {vw:.2f} {vh:.2f}" width="1920" height="{int(round(1920 * vh / vw))}">',
        f'  <title>{escape(str(index_data.get("nombre", "CityCad Masterplan")))}</title>',
        f'  <rect x="{min_x:.2f}" y="{vb_y:.2f}" width="{vw:.2f}" height="{vh:.2f}" fill="#0B0D11" />',
    ]

    # Grilla métrica sutil cada 100m
    lines.append('  <g id="grilla" stroke="#1E2532" stroke-width="0.8">')
    gx = math.floor(min_x / 100.0) * 100.0
    while gx <= max_x:
        lines.append(f'    <line x1="{gx:.2f}" y1="{vb_y:.2f}" x2="{gx:.2f}" y2="{vb_y + vh:.2f}" />')
        gx += 100.0
    gy = math.floor(vb_y / 100.0) * 100.0
    while gy <= vb_y + vh:
        lines.append(f'    <line x1="{min_x:.2f}" y1="{gy:.2f}" x2="{min_x + vw:.2f}" y2="{gy:.2f}" />')
        gy += 100.0
    lines.append("  </g>")

    counts = {"distritos": 0, "paisaje": 0, "caminos": 0, "edificios": 0, "pois": 0}

    # Distritos
    lines.append('  <g id="distritos">')
    for d in districts:
        meta = d.get("meta") or {}
        poly = (d.get("geometry") or {}).get("poligono") or []
        if len(poly) >= 3:
            pts_str = " ".join(f"{to_svg(p)[0]:.2f},{to_svg(p)[1]:.2f}" for p in poly)
            color = escape(str(meta.get("color") or "#E5A93C"))
            did = escape(str(meta.get("id", "")))
            lines.append(
                f'    <polygon id="{did}" points="{pts_str}" fill="{color}" fill-opacity="0.16" stroke="{color}" stroke-width="2" />'
            )
            counts["distritos"] += 1
    lines.append("  </g>")

    # Paisaje
    land_colors = {
        "area_verde": "#10B981",
        "agua": "#0EA5E9",
        "fuente": "#38BDF8",
        "plaza": "#94A3B8",
        "terreno_estepa": "#A3A36F",
    }
    lines.append('  <g id="paisaje">')
    for z in zones:
        poly = z.get("poligono") or []
        if len(poly) >= 3:
            pts_str = " ".join(f"{to_svg(p)[0]:.2f},{to_svg(p)[1]:.2f}" for p in poly)
            color = escape(str(z.get("color") or land_colors.get(str(z.get("tipo")), "#34D399")))
            zid = escape(str(z.get("id", "")))
            lines.append(
                f'    <polygon id="{zid}" points="{pts_str}" fill="{color}" fill-opacity="0.28" stroke="{color}" stroke-width="1.2" />'
            )
            counts["paisaje"] += 1
    lines.append("  </g>")

    # Caminos
    lines.append('  <g id="caminos" fill="none" stroke-linecap="round" stroke-linejoin="round">')
    for r in roads:
        pts = r.get("puntos") or []
        if len(pts) >= 2:
            d_parts = [f"M {to_svg(pts[0])[0]:.2f} {to_svg(pts[0])[1]:.2f}"]
            for p in pts[1:]:
                sx, sy = to_svg(p)
                d_parts.append(f"L {sx:.2f} {sy:.2f}")
            if r.get("cerrado") and len(pts) >= 3:
                d_parts.append("Z")
            w = max(1.0, float(r.get("ancho_m", 6.0)))
            color = "#38BDF8" if r.get("tipo") == "ruta_skate" else "#FB923C" if r.get("tipo") == "acceso_servicio" else "#64748B"
            rid = escape(str(r.get("id", "")))
            lines.append(
                f'    <path id="{rid}" d="{" ".join(d_parts)}" stroke="{color}" stroke-width="{w:.2f}" stroke-opacity="0.85" />'
            )
            counts["caminos"] += 1
    lines.append("  </g>")

    # Edificios (evenodd para huecos/patios)
    lines.append('  <g id="edificios">')
    for d in districts:
        for b in (d.get("geometry") or {}).get("edificios") or []:
            outer, holes = _building_outer_and_holes(b, y_up)
            if len(outer) < 3:
                continue
            d_parts = [f"M {to_svg(outer[0])[0]:.2f} {to_svg(outer[0])[1]:.2f}"]
            for p in outer[1:]:
                sx, sy = to_svg(p)
                d_parts.append(f"L {sx:.2f} {sy:.2f}")
            d_parts.append("Z")
            for h in holes:
                if len(h) >= 3:
                    hx0, hy0 = to_svg(h[0])
                    d_parts.append(f"M {hx0:.2f} {hy0:.2f}")
                    for p in h[1:]:
                        sx, sy = to_svg(p)
                        d_parts.append(f"L {sx:.2f} {sy:.2f}")
                    d_parts.append("Z")
            bid = escape(str(b.get("id", "")))
            lines.append(
                f'    <path id="{bid}" d="{" ".join(d_parts)}" fill="#1E2532" stroke="#E5A93C" stroke-width="1.2" fill-rule="evenodd" />'
            )
            counts["edificios"] += 1
    lines.append("  </g>")

    # POIs
    lines.append('  <g id="pois">')
    for poi in pois:
        sx, sy = to_svg([float(poi.get("x", 0.0)), float(poi.get("y", 0.0))])
        pid = escape(str(poi.get("id", "")))
        lines.append(
            f'    <circle id="{pid}" cx="{sx:.2f}" cy="{sy:.2f}" r="5" fill="#F43F5E" stroke="#FFFFFF" stroke-width="1.2" />'
        )
        lines.append(
            f'    <text x="{sx + 7:.2f}" y="{sy + 3:.2f}" fill="#EDF0F5" font-family="monospace" font-size="9">{pid}</text>'
        )
        counts["pois"] += 1
    lines.append("  </g>")
    lines.append("</svg>")

    out_path = _export_dest_path(project_dir, str(index_data.get("nombre", "masterplan")), "svg")
    atomic_write_text(out_path, "\n".join(lines) + "\n")

    return {
        "path": str(out_path),
        "format": "svg",
        "size_bytes": out_path.stat().st_size,
        "counts": counts,
    }


def export_project_geojson(folder_path: str) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    loaded = open_project(str(project_dir))
    index_data = loaded.get("index", {})
    y_up = _is_y_up(index_data)
    districts = loaded.get("districts", [])
    roads = (loaded.get("roads") or {}).get("caminos", [])
    zones = (loaded.get("landscape") or {}).get("zonas", [])
    pois = (loaded.get("events") or {}).get("pois", [])

    features: list[dict[str, Any]] = []
    counts = {"distritos": 0, "paisaje": 0, "caminos": 0, "edificios": 0, "pois": 0}

    for d in districts:
        meta = d.get("meta") or {}
        geo = d.get("geometry") or {}
        poly = geo.get("poligono") or []
        did = str(meta.get("id", ""))
        if len(poly) >= 3:
            features.append(
                {
                    "type": "Feature",
                    "geometry": {"type": "Polygon", "coordinates": [_close_ring(poly)]},
                    "properties": {
                        "layer": "distrito",
                        "id": did,
                        "nombre": meta.get("nombre", ""),
                        "color": meta.get("color", ""),
                        "estado_narrativo": meta.get("estado_narrativo", ""),
                        "mood_tension": meta.get("mood_tension", 3),
                    },
                }
            )
            counts["distritos"] += 1

        for b in geo.get("edificios") or []:
            outer, holes = _building_outer_and_holes(b, y_up)
            if len(outer) >= 3:
                rings = [_close_ring(outer)]
                for h in holes:
                    if len(h) >= 3:
                        rings.append(_close_ring(h))
                features.append(
                    {
                        "type": "Feature",
                        "geometry": {"type": "Polygon", "coordinates": rings},
                        "properties": {
                            "layer": "edificio",
                            "id": b.get("id", ""),
                            "distrito_id": did,
                            "nombre": b.get("nombre", ""),
                            "tipo": b.get("tipo", ""),
                            "altura_m": b.get("altura_m", 0),
                            "cota_m": b.get("cota_m", 0),
                            "blueprint": b.get("blueprint", ""),
                            "estado_narrativo": b.get("estado_narrativo", ""),
                        },
                    }
                )
                counts["edificios"] += 1

    for z in zones:
        poly = z.get("poligono") or []
        if len(poly) >= 3:
            features.append(
                {
                    "type": "Feature",
                    "geometry": {"type": "Polygon", "coordinates": [_close_ring(poly)]},
                    "properties": {
                        "layer": "paisaje",
                        "id": z.get("id", ""),
                        "nombre": z.get("nombre", ""),
                        "tipo": z.get("tipo", ""),
                        "cota_m": z.get("cota_m", 0),
                    },
                }
            )
            counts["paisaje"] += 1

    for r in roads:
        pts = r.get("puntos") or []
        if len(pts) >= 2:
            is_closed = bool(r.get("cerrado")) and len(pts) >= 3
            coords = _close_ring(pts) if is_closed else [[float(p[0]), float(p[1])] for p in pts]
            features.append(
                {
                    "type": "Feature",
                    "geometry": {"type": "LineString", "coordinates": coords},
                    "properties": {
                        "layer": "camino",
                        "id": r.get("id", ""),
                        "nombre": r.get("nombre", ""),
                        "tipo": r.get("tipo", ""),
                        "ancho_m": r.get("ancho_m", 6.0),
                        "cerrado": is_closed,
                        "skate_apto": bool(r.get("skate_apto", True)),
                        "cota_m": r.get("cota_m", 0),
                        "estado_narrativo": r.get("estado_narrativo", ""),
                    },
                }
            )
            counts["caminos"] += 1

    for poi in pois:
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [float(poi.get("x", 0.0)), float(poi.get("y", 0.0))],
                },
                "properties": {
                    "layer": "poi",
                    "id": poi.get("id", ""),
                    "nombre": poi.get("nombre", ""),
                    "tipo": poi.get("tipo", ""),
                    "distrito_id": poi.get("distrito_id"),
                    "cota_m": poi.get("cota_m", 0),
                    "estado_narrativo": poi.get("estado_narrativo", ""),
                },
            }
        )
        counts["pois"] += 1

    doc = {
        "type": "FeatureCollection",
        "properties": {
            "proyecto": index_data.get("nombre", ""),
            "unidades": "metros",
            "sistema": (index_data.get("coordenadas") or {}).get("sistema", "blender_cad_y_up"),
            "exportado_con": "CityCad Masterplan",
        },
        "features": features,
    }

    out_path = _export_dest_path(project_dir, str(index_data.get("nombre", "masterplan")), "geojson")
    atomic_write_json(out_path, doc)

    return {
        "path": str(out_path),
        "format": "geojson",
        "size_bytes": out_path.stat().st_size,
        "counts": counts,
    }
