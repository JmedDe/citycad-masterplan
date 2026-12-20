from __future__ import annotations

import math
import re
import shutil
from pathlib import Path
from typing import Any

import ezdxf
from ezdxf import colors as ezdxf_colors
from ezdxf import path as ezdxf_path
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union

from backend.models.schemas import (
    BuildingEntity,
    CadOverlayFile,
    CadOverlayItem,
    CadOverlayLayer,
    DistrictGeometry,
    DistrictMeta,
    LandscapeFile,
    LandscapeZone,
    ProjectIndex,
    RoadEntity,
    RoadsFile,
)
from backend.services.project_store import (
    atomic_write_json,
    atomic_write_text,
    compute_polygon_metrics,
    open_project,
)


def _slug_id(prefix: str, raw: str, idx: int) -> str:
    clean = re.sub(r"[^A-Za-z0-9]+", "_", raw).strip("_").upper()
    if not clean:
        clean = "CAD"
    return f"{prefix}_{clean[:20]}_{idx:03d}"


def _aci_to_hex(aci: int | None, fallback: str = "#38bdf8") -> str:
    if aci is None or aci < 1 or aci > 255:
        return fallback
    try:
        r, g, b = ezdxf_colors.aci2rgb(int(aci))
        return f"#{r:02x}{g:02x}{b:02x}"
    except Exception:
        return fallback


def _resolve_dxf_path(file_path: str) -> Path:
    src = Path(file_path).expanduser().resolve()
    if not src.exists() or not src.is_file():
        raise FileNotFoundError(f"No se encontró el archivo CAD: '{src}'.")

    suffix = src.suffix.lower()
    if suffix == ".dxf":
        return src

    if suffix == ".dwg":
        sibling_dxf = src.with_suffix(".dxf")
        if sibling_dxf.is_file():
            return sibling_dxf
        raise ValueError(
            f"'{src.name}' es un archivo .dwg binario propietario y no existe '{sibling_dxf.name}' "
            "ni ODA File Converter en el sistema. Abre el .dwg en AutoCAD / BricsCAD / ODA y "
            "expórtalo como AutoCAD 2018 DXF (.dxf) para auditarlo e importarlo."
        )

    raise ValueError(f"Formato no compatible '{src.suffix}'. Selecciona un archivo .dxf.")


def _dedup_points(pts: list[list[float]], closed: bool) -> list[list[float]]:
    out: list[list[float]] = []
    for x, y in pts:
        rx = round(float(x), 3)
        ry = round(float(y), 3)
        if not out or math.hypot(rx - out[-1][0], ry - out[-1][1]) > 1e-3:
            out.append([rx, ry])
    if closed and len(out) > 2 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) <= 1e-3:
        out.pop()
    return out


def _flatten_entity(entity: Any, depth: int = 0) -> list[tuple[str, list[list[float]], bool]]:
    """Extrae una o más polilíneas 2D desde una entidad DXF."""
    dxftype = entity.dxftype()

    if dxftype == "INSERT" and depth < 2:
        results: list[tuple[str, list[list[float]], bool]] = []
        try:
            for sub in entity.virtual_entities():
                results.extend(_flatten_entity(sub, depth + 1))
        except Exception:
            return []
        return results

    supported = {"LINE", "LWPOLYLINE", "POLYLINE", "CIRCLE", "ARC", "ELLIPSE", "SPLINE"}
    if dxftype not in supported:
        return []

    is_closed = bool(getattr(entity, "closed", False))
    if dxftype == "CIRCLE":
        is_closed = True
    elif dxftype == "ELLIPSE":
        try:
            is_closed = abs(float(entity.dxf.end_param) - float(entity.dxf.start_param)) >= (2 * math.pi - 1e-3)
        except Exception:
            is_closed = False

    try:
        path_obj = ezdxf_path.make_path(entity)
        raw_pts = [[v.x, v.y] for v in path_obj.flattening(0.5)]
    except Exception:
        return []

    if len(raw_pts) >= 3 and not is_closed:
        if math.hypot(raw_pts[0][0] - raw_pts[-1][0], raw_pts[0][1] - raw_pts[-1][1]) <= 0.05:
            is_closed = True

    pts = _dedup_points(raw_pts, is_closed)
    min_pts = 3 if is_closed else 2
    if len(pts) < min_pts:
        return []

    return [(dxftype, pts, is_closed)]


def _suggest_layer_target(layer_name: str, stats: dict[str, Any]) -> tuple[str, str]:
    upper = layer_name.upper()
    closed_count = int(stats.get("closed_count", 0))
    open_count = int(stats.get("open_count", 0))
    entity_count = int(stats.get("entity_count", 0))

    if entity_count == 0:
        return "ignore", "Sin vectores 2D extraíbles (ej. REGION/texto)."

    if any(k in upper for k in ("EJE", "AXIS", "GRID", "SUBTERR", "INTERNAL", "AUX", "DEFPOINTS")):
        return "overlay_only", "Referencia técnica o ejes auxiliares: útil como calco apagable."

    if any(k in upper for k in ("CALLES", "ROAD", "CALLE", "AUTOPISTA", "PUENTE", "VIA", "PASEO", "RUTA")):
        if open_count > 0 and closed_count > open_count * 2:
            return "overlay_only", "Contiene muchos contornos cerrados de calzada/bordes; conviene como calco o revisión."
        return "road", "Capa vial detectada: migrable a caminos."

    if any(k in upper for k in ("ESTRUCT", "EDIF", "TORRE", "CASA", "BUILD", "VOLUMEN", "MASAS")):
        if closed_count > 0:
            return "building", "Polígonos cerrados arquitectónicos: migrables a edificios."
        return "overlay_only", "Trazos abiertos estructurales: conservar como calco."

    if any(k in upper for k in ("MANZANA", "DISTRITO", "LIMITE", "PERIM", "ZONA", "SECTOR", "BLOQUE")):
        if closed_count > 0:
            return "district", "Contornos de sector/manzana: migrables a distritos."
        return "overlay_only", "Perímetro abierto: útil como calco de referencia."

    if any(k in upper for k in ("VERDE", "PARQUE", "PLAZA", "AGUA", "FUENTE", "ARBOL", "PAISAJ")):
        if closed_count > 0:
            return "landscape", "Áreas abiertas/verdes/plazas: migrables a paisaje."
        return "overlay_only", "Líneas abiertas de paisajismo: conservar como calco."

    if closed_count > 0 and open_count == 0:
        return "building", "Polígonos cerrados genéricos: migrables o dejables como calco."

    return "overlay_only", "Capa mixta o sin categoría obvia: dejar como calco apagable."


def _extract_dxf_layers(dxf_path: Path) -> tuple[str, dict[str, dict[str, Any]], list[float]]:
    doc = ezdxf.readfile(str(dxf_path))
    msp = doc.modelspace()

    layers_map: dict[str, dict[str, Any]] = {}
    g_min_x = float("inf")
    g_min_y = float("inf")
    g_max_x = float("-inf")
    g_max_y = float("-inf")

    for layer_def in doc.layers:
        lname = layer_def.dxf.name
        aci = getattr(layer_def.dxf, "color", 7)
        layers_map[lname] = {
            "name": lname,
            "color": _aci_to_hex(abs(int(aci)) if aci else 7),
            "entity_count": 0,
            "closed_count": 0,
            "open_count": 0,
            "entity_types": {},
            "skipped_types": {},
            "items": [],
            "min_x": float("inf"),
            "min_y": float("inf"),
            "max_x": float("-inf"),
            "max_y": float("-inf"),
        }

    for entity in msp:
        lname = getattr(entity.dxf, "layer", "0") or "0"
        if lname not in layers_map:
            layers_map[lname] = {
                "name": lname,
                "color": "#38bdf8",
                "entity_count": 0,
                "closed_count": 0,
                "open_count": 0,
                "entity_types": {},
                "skipped_types": {},
                "items": [],
                "min_x": float("inf"),
                "min_y": float("inf"),
                "max_x": float("-inf"),
                "max_y": float("-inf"),
            }
        bucket = layers_map[lname]
        extracted = _flatten_entity(entity)
        if not extracted:
            et = entity.dxftype()
            bucket["skipped_types"][et] = bucket["skipped_types"].get(et, 0) + 1
            continue

        for kind, pts, is_closed in extracted:
            bucket["entity_count"] += 1
            if is_closed:
                bucket["closed_count"] += 1
            else:
                bucket["open_count"] += 1
            bucket["entity_types"][kind] = bucket["entity_types"].get(kind, 0) + 1
            bucket["items"].append({"puntos": pts, "closed": is_closed, "kind": kind.lower()})

            for x, y in pts:
                bucket["min_x"] = min(bucket["min_x"], x)
                bucket["min_y"] = min(bucket["min_y"], y)
                bucket["max_x"] = max(bucket["max_x"], x)
                bucket["max_y"] = max(bucket["max_y"], y)
                g_min_x = min(g_min_x, x)
                g_min_y = min(g_min_y, y)
                g_max_x = max(g_max_x, x)
                g_max_y = max(g_max_y, y)

    global_bbox = (
        [0.0, 0.0, 0.0, 0.0]
        if g_min_x == float("inf")
        else [round(g_min_x, 2), round(g_min_y, 2), round(g_max_x, 2), round(g_max_y, 2)]
    )
    return str(doc.dxfversion), layers_map, global_bbox


def audit_dxf_file(file_path: str) -> dict[str, Any]:
    """Audita capas, conteos, dimensiones y previsualización de un archivo DXF sin modificar el proyecto."""
    dxf_path = _resolve_dxf_path(file_path)
    dxf_version, layers_map, global_bbox = _extract_dxf_layers(dxf_path)

    layer_summaries: list[dict[str, Any]] = []
    total_entities = 0
    for lname, data in sorted(layers_map.items(), key=lambda kv: (-kv[1]["entity_count"], kv[0])):
        cnt = data["entity_count"]
        if cnt == 0 and not data["skipped_types"]:
            continue
        total_entities += cnt
        bbox = (
            [0.0, 0.0, 0.0, 0.0]
            if data["min_x"] == float("inf")
            else [
                round(data["min_x"], 2),
                round(data["min_y"], 2),
                round(data["max_x"], 2),
                round(data["max_y"], 2),
            ]
        )
        span_x = bbox[2] - bbox[0]
        span_y = bbox[3] - bbox[1]
        suggested, reason = _suggest_layer_target(lname, data)

        # Muestra reducida (hasta 48 entidades, <=24 pts c/u) para preview SVG instantáneo en el modal
        preview_items = []
        step = max(1, len(data["items"]) // 48)
        for it in data["items"][::step][:48]:
            pts = it["puntos"]
            if len(pts) > 24:
                pstep = max(1, len(pts) // 24)
                pts = pts[::pstep]
            preview_items.append({"puntos": pts, "closed": it["closed"]})

        layer_summaries.append(
            {
                "name": lname,
                "color": data["color"],
                "entity_count": cnt,
                "closed_count": data["closed_count"],
                "open_count": data["open_count"],
                "entity_types": data["entity_types"],
                "skipped_types": data["skipped_types"],
                "bbox": bbox,
                "span_w_m": round(span_x, 2),
                "span_h_m": round(span_y, 2),
                "suggested_target": suggested,
                "reason": reason,
                "preview_items": preview_items,
            }
        )

    return {
        "source_path": str(Path(file_path).resolve()),
        "resolved_dxf_path": str(dxf_path),
        "file_name": dxf_path.name,
        "dxf_version": dxf_version,
        "total_entities": total_entities,
        "global_bbox": global_bbox,
        "layers": layer_summaries,
    }


def _point_in_poly(x: float, y: float, poly: list[list[float]]) -> bool:
    inside = False
    n = len(poly)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        intersect = (yi > y) != (yj > y) and (
            x < ((xj - xi) * (y - yi)) / ((yj - yi) or 1e-12) + xi
        )
        if intersect:
            inside = not inside
        j = i
    return inside


def _transform_points(
    pts: list[list[float]],
    scale_factor: float,
    dx: float,
    dy: float,
) -> list[list[float]]:
    return [
        [round(p[0] * scale_factor + dx, 2), round(p[1] * scale_factor + dy, 2)]
        for p in pts
    ]


def _in_clip_bbox(pts: list[list[float]], clip_bbox: list[float] | None) -> bool:
    if not clip_bbox or len(clip_bbox) != 4 or not pts:
        return True
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    return clip_bbox[0] <= cx <= clip_bbox[2] and clip_bbox[1] <= cy <= clip_bbox[3]


def _extract_strip_centerline(
    pts: list[list[float]], min_w: float = 3.5, max_w: float = 8.5
) -> tuple[list[list[float]], float] | None:
    """Extrae el eje central y ancho real desde un polígono rectangular tipo tira vial."""
    if len(pts) < 4:
        return None
    try:
        poly = Polygon(pts)
        area = abs(poly.area)
        if area < 2.0:
            return None
        mrr = poly.minimum_rotated_rectangle
        if not isinstance(mrr, Polygon):
            return None
        coords = list(mrr.exterior.coords)
        if len(coords) < 5:
            return None
        p0, p1, p2, p3 = coords[0], coords[1], coords[2], coords[3]
        d01 = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        d12 = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        w = min(d01, d12)
        l = max(d01, d12)
        rect_area = d01 * d12
        if rect_area <= 1e-3:
            return None
        if abs(area - rect_area) / rect_area >= 0.12:
            return None
        if not (min_w <= w <= max_w and l >= w * 1.4):
            return None
        if d01 <= d12:
            m1 = [round((p0[0] + p1[0]) * 0.5, 2), round((p0[1] + p1[1]) * 0.5, 2)]
            m2 = [round((p2[0] + p3[0]) * 0.5, 2), round((p2[1] + p3[1]) * 0.5, 2)]
        else:
            m1 = [round((p1[0] + p2[0]) * 0.5, 2), round((p1[1] + p2[1]) * 0.5, 2)]
            m2 = [round((p3[0] + p0[0]) * 0.5, 2), round((p3[1] + p0[1]) * 0.5, 2)]
        return [m1, m2], round(w, 1)
    except Exception:
        return None


def _recover_open_polygons(
    open_items: list[list[list[float]]], existing_polys: list[Polygon]
) -> list[list[list[float]]]:
    """Reconstruye polígonos cerrados desde trazos abiertos mediante shapely polygonize."""
    lines = [LineString(pts) for pts in open_items if len(pts) >= 2]
    if not lines:
        return []
    recovered: list[list[list[float]]] = []
    try:
        candidates = list(polygonize(unary_union(lines)))
    except Exception:
        return []
    for poly in candidates:
        if not poly.is_valid or poly.area < 4.0:
            continue
        duplicate = False
        for ep in existing_polys:
            if not ep.is_valid or ep.area < 1.0:
                continue
            try:
                if ep.intersection(poly).area / poly.area > 0.75:
                    duplicate = True
                    break
            except Exception:
                continue
        if duplicate:
            continue
        coords = [[round(float(x), 2), round(float(y), 2)] for x, y in list(poly.exterior.coords)[:-1]]
        if len(coords) >= 3:
            recovered.append(coords)
    return recovered


def import_dxf_to_project(
    project_dir_str: str,
    file_path: str,
    layer_mappings: list[dict[str, Any]] | None = None,
    scale_factor: float = 1.0,
    offset_x: float = 0.0,
    offset_y: float = 0.0,
    center_at_origin: bool = False,
    clip_bbox: list[float] | None = None,
) -> dict[str, Any]:
    """Importa el DXF: copia fuente a referencias_cad/, guarda calco apagable cad_overlay.json y migra capas elegidas."""
    project_dir = Path(project_dir_str).resolve()
    index_path = project_dir / "index.json"
    if not index_path.is_file():
        raise FileNotFoundError(f"Proyecto no válido en '{project_dir}'.")

    dxf_path = _resolve_dxf_path(file_path)
    dxf_version, layers_map, raw_bbox = _extract_dxf_layers(dxf_path)

    if scale_factor <= 0:
        scale_factor = 1.0

    dx = float(offset_x)
    dy = float(offset_y)
    if center_at_origin and raw_bbox != [0.0, 0.0, 0.0, 0.0]:
        cx = (raw_bbox[0] + raw_bbox[2]) * 0.5 * scale_factor
        cy = (raw_bbox[1] + raw_bbox[3]) * 0.5 * scale_factor
        dx -= cx
        dy -= cy

    # Copiar DXF intacto a referencias_cad/
    refs_dir = project_dir / "referencias_cad"
    refs_dir.mkdir(parents=True, exist_ok=True)
    dest_dxf = refs_dir / dxf_path.name
    if dest_dxf.resolve() != dxf_path.resolve():
        shutil.copy2(dxf_path, dest_dxf)

    mapping_by_layer: dict[str, dict[str, Any]] = {}
    for entry in layer_mappings or []:
        lname = str(entry.get("layer_name", ""))
        if lname:
            mapping_by_layer[lname] = entry

    loaded = open_project(str(project_dir))
    base_index = ProjectIndex.model_validate(loaded["index"])
    districts_bundles: dict[str, tuple[DistrictMeta, DistrictGeometry, str]] = {}
    for b in loaded["districts"]:
        meta = DistrictMeta.model_validate(b["meta"])
        geom = DistrictGeometry.model_validate(b["geometry"])
        districts_bundles[meta.id] = (meta, geom, str(b.get("notes", "")))

    roads_file = RoadsFile.model_validate(loaded["roads"])
    landscape_file = LandscapeFile.model_validate(loaded["landscape"])

    overlay_layers: list[CadOverlayLayer] = []
    imported_counts = {
        "overlay_layers": 0,
        "districts": 0,
        "buildings": 0,
        "landscape": 0,
        "roads": 0,
    }
    pending_buildings: list[tuple[str, str, list[list[float]], float, str, str]] = []

    g_min_x, g_min_y = float("inf"), float("inf")
    g_max_x, g_max_y = float("-inf"), float("-inf")

    for lname, data in layers_map.items():
        if data["entity_count"] == 0:
            continue
        cfg = mapping_by_layer.get(lname, {})
        suggested, _ = _suggest_layer_target(lname, data)
        target = str(cfg.get("target") or suggested)
        if target == "ignore":
            continue

        default_h = float(cfg.get("default_height_m") or 12.0)
        default_w = float(cfg.get("default_width_m") or 6.0)
        polygonize_open = bool(cfg.get("polygonize_open", False))
        extract_road_strips = bool(cfg.get("extract_road_strips", False))
        keep_overlay_visible = cfg.get("keep_overlay_visible")
        asset_state = str(cfg.get("asset_state") or "placeholder")
        building_type = str(cfg.get("building_type") or "edificio")
        color_override = cfg.get("color_override")
        landscape_type_override = cfg.get("landscape_type")
        road_type_override = cfg.get("road_type")
        apto_skate = bool(cfg.get("apto_skate", True))
        densidad_override = cfg.get("densidad_arboles")

        layer_color = str(color_override or data["color"])

        overlay_items: list[CadOverlayItem] = []
        closed_shapes_for_poly: list[Polygon] = []
        open_paths_for_poly: list[list[list[float]]] = []

        def _migrate_closed_entity(idx_tag: str, poly_pts: list[list[float]]) -> None:
            if not _in_clip_bbox(poly_pts, clip_bbox):
                return
            if target == "district" and len(poly_pts) >= 3:
                did = _slug_id("D_CAD", lname, len(districts_bundles) + 1)
                while did in districts_bundles:
                    did = f"{did}_X"
                bbox, cent, area = compute_polygon_metrics(poly_pts)
                if area < 4.0:
                    return
                meta = DistrictMeta(
                    id=did,
                    nombre=f"{lname} #{idx_tag}",
                    color=layer_color,
                    trama="solid",
                    resumen=f"Migrado desde capa CAD '{lname}'.",
                    tags=["cad_import", lname.lower()],
                    bbox=bbox,
                    centroide=cent,
                    area_m2=area,
                )
                geom = DistrictGeometry(
                    distrito_id=did,
                    poligono=poly_pts,
                    edificios=[],
                )
                notes = f"# {did}\n\nImportado desde `{dxf_path.name}` (capa `{lname}`).\n"
                districts_bundles[did] = (meta, geom, notes)
                imported_counts["districts"] += 1

            elif target == "building" and len(poly_pts) >= 3:
                _, _, area = compute_polygon_metrics(poly_pts)
                if area < 2.0:
                    return
                pending_buildings.append(
                    (lname, layer_color, poly_pts, default_h, building_type, asset_state)
                )

            elif target == "landscape" and len(poly_pts) >= 3:
                _, _, area = compute_polygon_metrics(poly_pts)
                if area < 2.0:
                    return
                if landscape_type_override:
                    l_tipo = str(landscape_type_override)
                else:
                    upper = lname.upper()
                    l_tipo = "area_verde"
                    if "PLAZA" in upper:
                        l_tipo = "plaza"
                    elif "AGUA" in upper or "LAGO" in upper or "RIO" in upper:
                        l_tipo = "agua"
                    elif "FUENTE" in upper:
                        l_tipo = "fuente"
                dens = (
                    float(densidad_override)
                    if densidad_override is not None
                    else (0.55 if l_tipo == "area_verde" else 0.0)
                )
                zid = _slug_id("PAIS_CAD", lname, len(landscape_file.zonas) + 1)
                landscape_file.zonas.append(
                    LandscapeZone(
                        id=zid,
                        nombre=f"{lname} #{idx_tag}",
                        tipo=l_tipo,  # type: ignore[arg-type]
                        poligono=poly_pts,
                        color=layer_color,
                        densidad_arboles=max(0.0, min(1.0, dens)),
                        area_m2=area,
                        notas=f"Migrado desde capa CAD '{lname}'.",
                    )
                )
                imported_counts["landscape"] += 1

        for idx, raw_it in enumerate(data["items"], start=1):
            t_pts = _transform_points(raw_it["puntos"], scale_factor, dx, dy)
            in_bounds = _in_clip_bbox(t_pts, clip_bbox)
            if in_bounds:
                for px, py in t_pts:
                    g_min_x = min(g_min_x, px)
                    g_min_y = min(g_min_y, py)
                    g_max_x = max(g_max_x, px)
                    g_max_y = max(g_max_y, py)

            is_closed = bool(raw_it["closed"])
            overlay_items.append(
                CadOverlayItem(
                    id=f"{lname}_{idx}",
                    puntos=t_pts,
                    closed=is_closed,
                    kind=str(raw_it["kind"]),
                )
            )

            if not in_bounds:
                continue

            if is_closed and len(t_pts) >= 3:
                try:
                    closed_shapes_for_poly.append(Polygon(t_pts).buffer(0))
                except Exception:
                    pass
                if target in ("district", "building", "landscape"):
                    _migrate_closed_entity(str(idx), t_pts)
                elif target == "road":
                    if extract_road_strips:
                        strip = _extract_strip_centerline(t_pts)
                        if strip is not None:
                            pts_road, strip_w = strip
                            r_tipo = str(road_type_override or "paseo")
                            rid = _slug_id("CAM_CAD", lname, len(roads_file.caminos) + 1)
                            roads_file.caminos.append(
                                RoadEntity(
                                    id=rid,
                                    nombre=f"{lname} #{idx}",
                                    tipo=r_tipo,  # type: ignore[arg-type]
                                    ancho_m=strip_w,
                                    apto_skate=apto_skate,
                                    puntos=pts_road,
                                    notas=f"Eje extraído (tira {strip_w} m) desde capa CAD '{lname}'.",
                                )
                            )
                            imported_counts["roads"] += 1
                    else:
                        upper = lname.upper()
                        r_tipo = str(road_type_override or "paseo")
                        if not road_type_override:
                            if "AUTOPISTA" in upper or "SERV" in upper:
                                r_tipo = "acceso_servicio"
                            elif "BULEVAR" in upper or "CALLE" in upper:
                                r_tipo = "bulevar_peatonal"
                            elif "SKATE" in upper:
                                r_tipo = "ruta_skate"
                            elif "PASAJE" in upper:
                                r_tipo = "pasaje"
                        pts_road = t_pts + [t_pts[0]]
                        rid = _slug_id("CAM_CAD", lname, len(roads_file.caminos) + 1)
                        roads_file.caminos.append(
                            RoadEntity(
                                id=rid,
                                nombre=f"{lname} #{idx}",
                                tipo=r_tipo,  # type: ignore[arg-type]
                                ancho_m=max(1.0, default_w),
                                apto_skate=apto_skate,
                                puntos=pts_road,
                                notas=f"Migrado desde capa CAD '{lname}'.",
                            )
                        )
                        imported_counts["roads"] += 1
            elif len(t_pts) >= 2:
                open_paths_for_poly.append(t_pts)
                if target == "road" and not extract_road_strips:
                    upper = lname.upper()
                    r_tipo = str(road_type_override or "paseo")
                    if not road_type_override:
                        if "AUTOPISTA" in upper or "SERV" in upper:
                            r_tipo = "acceso_servicio"
                        elif "BULEVAR" in upper or "CALLE" in upper:
                            r_tipo = "bulevar_peatonal"
                        elif "SKATE" in upper:
                            r_tipo = "ruta_skate"
                        elif "PASAJE" in upper:
                            r_tipo = "pasaje"
                    rid = _slug_id("CAM_CAD", lname, len(roads_file.caminos) + 1)
                    roads_file.caminos.append(
                        RoadEntity(
                            id=rid,
                            nombre=f"{lname} #{idx}",
                            tipo=r_tipo,  # type: ignore[arg-type]
                            ancho_m=max(1.0, default_w),
                            apto_skate=apto_skate,
                            puntos=t_pts,
                            notas=f"Migrado desde capa CAD '{lname}'.",
                        )
                    )
                    imported_counts["roads"] += 1

        if polygonize_open and target in ("district", "building", "landscape") and open_paths_for_poly:
            recovered_polys = _recover_open_polygons(open_paths_for_poly, closed_shapes_for_poly)
            for r_idx, r_pts in enumerate(recovered_polys, start=1):
                _migrate_closed_entity(f"REC_{r_idx}", r_pts)

        layer_visible = (
            bool(keep_overlay_visible)
            if keep_overlay_visible is not None
            else (target == "overlay_only")
        )
        overlay_layers.append(
            CadOverlayLayer(
                name=lname,
                color=data["color"],
                visible=layer_visible,
                opacity=0.65,
                target=target,
                items=overlay_items,
            )
        )
        imported_counts["overlay_layers"] += 1

    # Asignar edificios importados al distrito que los contiene (o al más cercano si cae en un borde)
    if pending_buildings:
        catchall_id = "D_CAD_ESTRUCTURAS"
        district_shapely = {
            did: Polygon(geom.poligono).buffer(0)
            for did, (_m, geom, _n) in districts_bundles.items()
            if len(geom.poligono) >= 3
        }
        for idx, (lname, color, poly, default_h, b_type, b_state) in enumerate(pending_buildings, start=1):
            bbox, cent, area = compute_polygon_metrics(poly)
            host_id: str | None = None
            for did, (_meta, geom, _notes) in districts_bundles.items():
                if _point_in_poly(cent[0], cent[1], geom.poligono):
                    host_id = did
                    break
            if host_id is None and district_shapely:
                pt = Point(cent[0], cent[1])
                best_did = None
                best_dist = float("inf")
                for did, sp in district_shapely.items():
                    dist = sp.distance(pt)
                    if dist < best_dist:
                        best_dist = dist
                        best_did = did
                if best_did is not None and best_dist <= 120.0:
                    host_id = best_did
            if host_id is None:
                if catchall_id not in districts_bundles:
                    pad = 25.0
                    minx = g_min_x - pad if g_min_x != float("inf") else -300.0
                    miny = g_min_y - pad if g_min_y != float("inf") else -300.0
                    maxx = g_max_x + pad if g_max_x != float("-inf") else 300.0
                    maxy = g_max_y + pad if g_max_y != float("-inf") else 300.0
                    c_poly = [[minx, miny], [maxx, miny], [maxx, maxy], [minx, maxy]]
                    c_bbox, c_cent, c_area = compute_polygon_metrics(c_poly)
                    districts_bundles[catchall_id] = (
                        DistrictMeta(
                            id=catchall_id,
                            nombre="Sector CAD Importado",
                            color="#38bdf8",
                            trama="dots",
                            resumen="Contenedor automático para edificios CAD fuera de manzanas declaradas.",
                            tags=["cad_import"],
                            bbox=c_bbox,
                            centroide=c_cent,
                            area_m2=c_area,
                        ),
                        DistrictGeometry(distrito_id=catchall_id, poligono=c_poly, edificios=[]),
                        f"# {catchall_id}\n\nDistrito contenedor generado al importar `{dxf_path.name}`.\n",
                    )
                    imported_counts["districts"] += 1
                host_id = catchall_id

            _h_meta, h_geom, _ = districts_bundles[host_id]
            bid = _slug_id("ED_CAD", lname, idx)
            h_geom.edificios.append(
                BuildingEntity(
                    id=bid,
                    nombre=f"{lname} #{idx}",
                    tipo=b_type,
                    rect=None,
                    poligono=poly,
                    forma="poligono",
                    altura_m=default_h,
                    color=color,
                    estado_activo=b_state,  # type: ignore[arg-type]
                    notas=f"Migrado desde capa CAD '{lname}'.",
                )
            )
            imported_counts["buildings"] += 1

    # Guardar módulos modificados en disco
    for did, (meta, geom, notes) in districts_bundles.items():
        d_dir = project_dir / "distritos" / did
        d_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(d_dir / "meta.json", meta.model_dump(mode="json"))
        atomic_write_json(d_dir / "geometria.json", geom.model_dump(mode="json"))
        if not (d_dir / "notas.md").is_file():
            atomic_write_text(d_dir / "notas.md", notes)

    if imported_counts["roads"] > 0:
        atomic_write_json(project_dir / "red_vial" / "caminos.json", roads_file.model_dump(mode="json"))
    if imported_counts["landscape"] > 0:
        atomic_write_json(project_dir / "entorno" / "paisaje.json", landscape_file.model_dump(mode="json"))

    overlay_bbox = (
        [0.0, 0.0, 0.0, 0.0]
        if g_min_x == float("inf")
        else [round(g_min_x, 2), round(g_min_y, 2), round(g_max_x, 2), round(g_max_y, 2)]
    )
    cad_overlay = CadOverlayFile(
        source_file=f"referencias_cad/{dxf_path.name}",
        dxf_version=dxf_version,
        bbox=overlay_bbox,
        layers=overlay_layers,
    )
    atomic_write_json(refs_dir / "cad_overlay.json", cad_overlay.model_dump(mode="json"))

    # Ampliar límites visibles del proyecto si la referencia DXF excede los actuales
    if overlay_bbox != [0.0, 0.0, 0.0, 0.0]:
        lim = base_index.coordenadas.limites_m
        lim.min_x = min(lim.min_x, math.floor((overlay_bbox[0] - 80.0) / 50.0) * 50.0)
        lim.min_y = min(lim.min_y, math.floor((overlay_bbox[1] - 80.0) / 50.0) * 50.0)
        lim.max_x = max(lim.max_x, math.ceil((overlay_bbox[2] + 80.0) / 50.0) * 50.0)
        lim.max_y = max(lim.max_y, math.ceil((overlay_bbox[3] + 80.0) / 50.0) * 50.0)

    # Reconstruir index.json sincronizado
    from backend.services.project_store import _rebuild_index

    _rebuild_index(project_dir, base_index)

    return {
        "project": open_project(str(project_dir)),
        "summary": {
            **imported_counts,
            "copied_dxf": f"referencias_cad/{dxf_path.name}",
            "overlay_bbox": overlay_bbox,
        },
    }
