from __future__ import annotations

import base64
import io
import json
import os
import re
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image
from shapely.geometry import Polygon

from backend.models.schemas import (
    AtmosphereConfig,
    BoundsMeters,
    BuildingEntity,
    BuildingRect,
    BuildingStamp,
    CadOverlayFile,
    CoordsConfig,
    DistrictGeometry,
    DistrictGeometry,
    DistrictMeta,
    EventsFile,
    IndexDistrictSummary,
    IndexPoiSummary,
    LandscapeFile,
    LandscapeZone,
    MobilityConfig,
    PoiEntity,
    ProjectIndex,
    RoadEntity,
    RoadsFile,
    StampsFile,
)

MAX_RECENT_PROJECTS = 12


def _now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _safe_id(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_\-]+", "_", raw.strip())
    return cleaned.strip("_") or "ITEM"


def _get_config_file() -> Path:
    appdata = os.environ.get("APPDATA")
    if appdata:
        cfg_dir = Path(appdata) / "CityCadMasterplan"
    else:
        cfg_dir = Path(__file__).resolve().parents[1] / "config"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    return cfg_dir / "config.json"


def atomic_write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=str(path.parent),
        prefix=f".{path.name}.",
        suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(content)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def atomic_write_json(path: Path, data: Any) -> None:
    payload = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    atomic_write_text(path, payload)


def atomic_write_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        dir=str(path.parent),
        prefix=f".{path.name}.",
        suffix=".tmp",
    )
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def compute_polygon_metrics(
    points: list[list[float]],
) -> tuple[list[float], list[float], float]:
    if len(points) < 3:
        if not points:
            return [0.0, 0.0, 0.0, 0.0], [0.0, 0.0], 0.0
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        bbox = [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)]
        centroid = [round(sum(xs) / len(xs), 2), round(sum(ys) / len(ys), 2)]
        return bbox, centroid, 0.0

    poly = Polygon(points)
    if not poly.is_valid:
        fixed = poly.buffer(0)
        if not fixed.is_empty:
            poly = fixed
    if poly.is_empty:
        return [0.0, 0.0, 0.0, 0.0], [0.0, 0.0], 0.0

    minx, miny, maxx, maxy = poly.bounds
    c = poly.centroid
    return (
        [round(minx, 2), round(miny, 2), round(maxx, 2), round(maxy, 2)],
        [round(c.x, 2), round(c.y, 2)],
        round(float(poly.area), 2),
    )


def _read_config() -> dict[str, Any]:
    cfg_file = _get_config_file()
    if not cfg_file.exists():
        return {"recent_projects": []}
    try:
        data = json.loads(cfg_file.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return {"recent_projects": []}
        recents = data.get("recent_projects", [])
        if not isinstance(recents, list):
            recents = []
        return {"recent_projects": recents}
    except Exception:
        return {"recent_projects": []}


def prune_missing_recent_projects() -> list[dict[str, Any]]:
    cfg = _read_config()
    raw = cfg.get("recent_projects", [])
    cleaned = [
        entry
        for entry in raw
        if isinstance(entry, dict)
        and str(entry.get("path", "")).strip()
        and "pytest-of-" not in str(entry.get("path", ""))
    ]
    if len(cleaned) != len(raw):
        atomic_write_json(_get_config_file(), {"recent_projects": cleaned})
    return cleaned


def get_recent_projects() -> list[dict[str, Any]]:
    entries = prune_missing_recent_projects()
    items: list[dict[str, Any]] = []
    for entry in entries:
        p = str(entry.get("path", "")).strip()
        folder = Path(p)
        items.append(
            {
                "path": str(folder),
                "name": str(entry.get("name") or folder.name),
                "last_opened": str(entry.get("last_opened") or ""),
                "exists": (folder / "index.json").is_file(),
            }
        )
    return items


def record_recent_project(folder_path: str | Path, name: str) -> list[dict[str, Any]]:
    norm = str(Path(folder_path).resolve())
    cfg = _read_config()
    existing = [
        item
        for item in cfg.get("recent_projects", [])
        if isinstance(item, dict) and str(Path(item.get("path", "")).resolve()) != norm
    ]
    new_entry = {
        "path": norm,
        "name": name,
        "last_opened": _now_iso(),
    }
    updated = [new_entry, *existing][:MAX_RECENT_PROJECTS]
    atomic_write_json(_get_config_file(), {"recent_projects": updated})
    return get_recent_projects()


def remove_recent_project(folder_path: str) -> list[dict[str, Any]]:
    target = str(Path(folder_path).resolve())
    cfg = _read_config()
    updated = [
        item
        for item in cfg.get("recent_projects", [])
        if isinstance(item, dict)
        and str(Path(item.get("path", "")).resolve()) != target
    ]
    atomic_write_json(_get_config_file(), {"recent_projects": updated})
    return get_recent_projects()


def _render_metrics_md(
    name: str, coords: CoordsConfig, mobility: MobilityConfig
) -> str:
    b = coords.limites_m
    width = round(b.max_x - b.min_x, 2)
    height = round(b.max_y - b.min_y, 2)
    axis_label = (
        "+Y Norte / arriba (Blender y CAD), +X Este / derecha"
        if coords.sistema == "blender_cad_y_up"
        else "+Y Sur / abajo (Unreal Engine), +X Este / derecha"
    )
    return (
        f"# Métricas y Escala — {name}\n\n"
        f"- **Unidad base:** metros (`m`), escala Unreal `1 m = {coords.unreal_escala_cm} uu (cm)`.\n"
        f"- **Sistema de ejes:** {axis_label}.\n"
        f"- **Límites del mapa:** X `[{b.min_x}, {b.max_x}]` m · Y `[{b.min_y}, {b.max_y}]` m (`{width} × {height} m`).\n"
        f"- **Origen:** `{coords.origen_m}` m.\n\n"
        f"## Velocidades de movilidad (para regla de distancias)\n\n"
        f"- **Caminata:** `{mobility.caminata_ms}` m/s (~{round(mobility.caminata_ms * 3.6, 1)} km/h)\n"
        f"- **Trote:** `{mobility.trote_ms}` m/s (~{round(mobility.trote_ms * 3.6, 1)} km/h)\n"
        f"- **Skate:** `{mobility.skate_ms}` m/s (~{round(mobility.skate_ms * 3.6, 1)} km/h)\n"
    )


def _rebuild_index(
    project_dir: Path,
    base_index: ProjectIndex | None = None,
) -> ProjectIndex:
    index_path = project_dir / "index.json"
    if base_index is None:
        if index_path.is_file():
            base_index = ProjectIndex.model_validate(
                json.loads(index_path.read_text(encoding="utf-8"))
            )
        else:
            base_index = ProjectIndex(
                nombre=project_dir.name,
                actualizado_el=_now_iso(),
            )

    districts_dir = project_dir / "distritos"
    district_summaries: list[IndexDistrictSummary] = []
    total_buildings = 0

    if districts_dir.is_dir():
        for sub in sorted(districts_dir.iterdir(), key=lambda p: p.name):
            if not sub.is_dir():
                continue
            meta_file = sub / "meta.json"
            geo_file = sub / "geometria.json"
            if not meta_file.is_file():
                continue
            meta = DistrictMeta.model_validate(
                json.loads(meta_file.read_text(encoding="utf-8"))
            )
            edificios_count = 0
            if geo_file.is_file():
                geo = DistrictGeometry.model_validate(
                    json.loads(geo_file.read_text(encoding="utf-8"))
                )
                edificios_count = len(geo.edificios)
                if geo.poligono:
                    bbox, centroid, area = compute_polygon_metrics(geo.poligono)
                    if (
                        meta.bbox != bbox
                        or meta.centroide != centroid
                        or meta.area_m2 != area
                    ):
                        meta.bbox = bbox
                        meta.centroide = centroid
                        meta.area_m2 = area
                        atomic_write_json(meta_file, meta.model_dump(mode="json"))

            total_buildings += edificios_count
            district_summaries.append(
                IndexDistrictSummary(
                    id=meta.id,
                    nombre=meta.nombre,
                    color=meta.color,
                    trama=meta.trama,
                    bbox=meta.bbox,
                    centroide=meta.centroide,
                    area_m2=meta.area_m2,
                    resumen=meta.resumen,
                    mood_tension=meta.mood_tension,
                    estado_narrativo=meta.estado_narrativo,
                    tags=meta.tags,
                    edificios_count=edificios_count,
                    ruta=f"distritos/{sub.name}",
                )
            )

    events_file = project_dir / "narrativa" / "eventos.json"
    pois_summary: list[IndexPoiSummary] = []
    sightlines_count = 0
    if events_file.is_file():
        events = EventsFile.model_validate(
            json.loads(events_file.read_text(encoding="utf-8"))
        )
        sightlines_count = len(events.sightlines)
        for poi in events.pois:
            pois_summary.append(
                IndexPoiSummary(
                    id=poi.id,
                    nombre=poi.nombre,
                    tipo=poi.tipo,
                    x=poi.x,
                    y=poi.y,
                    distrito_id=poi.distrito_id,
                    estado_narrativo=poi.estado_narrativo,
                )
            )

    roads_file = project_dir / "red_vial" / "caminos.json"
    roads_count = 0
    if roads_file.is_file():
        roads = RoadsFile.model_validate(
            json.loads(roads_file.read_text(encoding="utf-8"))
        )
        roads_count = len(roads.caminos)

    landscape_file = project_dir / "entorno" / "paisaje.json"
    landscape_count = 0
    if landscape_file.is_file():
        land = LandscapeFile.model_validate(
            json.loads(landscape_file.read_text(encoding="utf-8"))
        )
        landscape_count = len(land.zonas)

    rebuilt = base_index.model_copy(
        update={
            "actualizado_el": _now_iso(),
            "estadisticas": {
                "distritos": len(district_summaries),
                "edificios": total_buildings,
                "caminos": roads_count,
                "paisaje": landscape_count,
                "pois": len(pois_summary),
                "sightlines": sightlines_count,
            },
            "distritos": district_summaries,
            "hitos_clave": pois_summary,
        }
    )
    atomic_write_json(index_path, rebuilt.model_dump(mode="json"))
    return rebuilt


def _seed_demo_data(project_dir: Path) -> None:
    demo_districts: list[tuple[DistrictMeta, DistrictGeometry, str]] = [
        (
            DistrictMeta(
                id="D01_TORRES_CENTRALES",
                nombre="Núcleo de Torres Corporativas",
                color="#FFD43B",
                trama="solid",
                resumen="Eje monumental donde inicia el jugador; torres simétricas sobre explanada vacía.",
                descripcion="Centro geométrico de la ciudad corporativa. Escala abrumadora, silencio y viento de estepa.",
                mood_tension=4,
                estado_narrativo="vacia",
                cota_base_m=2.0,
                tags=["inicio", "verticalidad", "corporativo"],
                activos_vinculados=["BP_TorreEON", "BP_TowerHotel_40x40x200"],
            ),
            DistrictGeometry(
                distrito_id="D01_TORRES_CENTRALES",
                poligono=[[-160, 180], [160, 180], [160, -80], [-160, -80]],
                edificios=[
                    BuildingEntity(
                        id="ED_TORRE_EON",
                        nombre="Torre EON (Inicio)",
                        tipo="torre",
                        rect=BuildingRect(x=-85, y=120, width=48, height=48, rotation=0),
                        altura_m=185.0,
                        cota_base_m=2.0,
                        estado_activo="real_en_motor",
                        blueprint="BP_TorreEON",
                        asset_ref="Torre_EON__r009_Base_Importacion.blend",
                        icono="torre",
                        skin="techo_torre",
                        skin_modo="estirar",
                        notas="Punto de descenso inexplicable del protagonista.",
                    ),
                    BuildingEntity(
                        id="ED_TORRE_HOTEL",
                        nombre="Torre Hotel Norte",
                        tipo="torre",
                        rect=BuildingRect(x=45, y=120, width=40, height=40, rotation=0),
                        altura_m=200.0,
                        cota_base_m=2.0,
                        estado_activo="real_en_motor",
                        blueprint="BP_TowerHotel_40x40x200",
                        asset_ref="Tower_40x40x200_03_Panos_Completos.blend",
                        icono="torre",
                        skin="techo_torre",
                        skin_modo="estirar",
                        notas="Hito visible desde toda la ciudad.",
                    ),
                    BuildingEntity(
                        id="ED_PLAZA_MODERNA",
                        nombre="Plaza Moderna A",
                        tipo="plaza",
                        rect=BuildingRect(x=-25, y=35, width=50, height=50, rotation=0),
                        altura_m=3.0,
                        cota_base_m=2.0,
                        color="#22D3EE",
                        estado_activo="real_en_motor",
                        blueprint="PMA_Group",
                        asset_ref="Plaza_Moderna_A__r006_Alcorques_y_Mobiliario.blend",
                        icono="parque",
                        skin="techo_plaza",
                        skin_modo="mosaico",
                        notas="Explanada de piedra con alcorques y 7 luminarias.",
                    ),
                ],
            ),
            "# D01 — Núcleo de Torres Corporativas\n\n- Sensación: desproporción arquitectónica y aislamiento.\n- El jugador baja desde la Torre EON hacia la Plaza Moderna A.\n",
        ),
        (
            DistrictMeta(
                id="D02_EJE_COMERCIAL",
                nombre="Corredor Comercial Este",
                color="#FB923C",
                trama="diagonal",
                resumen="Galerías comerciales de 45 y 50 m con pérgolas y callejón técnico.",
                descripcion="Franja comercial demasiado limpia; persianas cerradas al principio y señales de actividad después.",
                mood_tension=3,
                estado_narrativo="transicion",
                cota_base_m=0.0,
                tags=["comercial", "galerias", "skate"],
                activos_vinculados=["BP_CB16_B01", "BP_CB14_Callejon_B04_Caseta"],
            ),
            DistrictGeometry(
                distrito_id="D02_EJE_COMERCIAL",
                poligono=[[185, 190], [430, 190], [430, -160], [185, -160]],
                edificios=[
                    BuildingEntity(
                        id="ED_CB16_B01",
                        nombre="Comercial Bajo B01",
                        tipo="comercial",
                        rect=BuildingRect(x=220, y=130, width=47.5, height=45, rotation=0),
                        altura_m=9.5,
                        estado_activo="real_en_motor",
                        blueprint="BP_CB16_B01_Comercial_47p5x45",
                        icono="comercial",
                        skin="techo_comercial",
                        skin_modo="mosaico",
                        notas="Fachada con pérgola frontal.",
                    ),
                    BuildingEntity(
                        id="ED_CB14_B02",
                        nombre="Comercial Alto B02",
                        tipo="comercial",
                        rect=BuildingRect(x=310, y=125, width=55, height=50, rotation=0),
                        altura_m=13.4,
                        estado_activo="real_en_motor",
                        blueprint="BP_CB14_B02_55x50_H13p4",
                        icono="comercial",
                        skin="techo_comercial",
                        skin_modo="mosaico",
                        notas="Incluye acceso lateral hacia callejón B04.",
                    ),
                    BuildingEntity(
                        id="ED_PABELLON_B03",
                        nombre="Pabellón Servicio B03",
                        tipo="servicio",
                        rect=BuildingRect(x=275, y=-45, width=30, height=16, rotation=0),
                        altura_m=9.0,
                        estado_activo="real_en_motor",
                        blueprint="BP_PabellonB03B04",
                        icono="comercial",
                        skin="techo_servicio",
                        skin_modo="mosaico",
                    ),
                ],
            ),
            "# D02 — Corredor Comercial Este\n\n- Conecta con la ruta rápida en skate.\n- Mantener callejón B04 como atajo tenso.\n",
        ),
        (
            DistrictMeta(
                id="D03_RESIDENCIAL_BRUTALISTA",
                nombre="Residencial Brutalista Sur",
                color="#A78BFA",
                trama="cross",
                resumen="Villas pareadas tras muro perimetral de 12 m con tres arcos monumentales.",
                descripcion="Sector cerrado por muro perimetral; casas patio repetidas con inquietante simetría.",
                mood_tension=5,
                estado_narrativo="llena",
                cota_base_m=0.0,
                tags=["residencial", "muro_12m", "terror"],
                activos_vinculados=["BP_RBA_MuroPerimetral", "BP_VillaPareada_A"],
            ),
            DistrictGeometry(
                distrito_id="D03_RESIDENCIAL_BRUTALISTA",
                poligono=[[-220, -130], [160, -130], [160, -420], [-220, -420]],
                edificios=[
                    BuildingEntity(
                        id="ED_RBA_MURO",
                        nombre="Muro Perimetral 290x100",
                        tipo="infraestructura",
                        rect=BuildingRect(x=-175, y=-175, width=290, height=100, rotation=0),
                        altura_m=12.0,
                        estado_activo="real_en_motor",
                        blueprint="BP_RBA_MuroPerimetral",
                        icono="residencial",
                        skin="techo_residencial",
                        skin_modo="mosaico",
                        notas="Tres arcos de entrada 15 / 10 / 15 m.",
                    ),
                    BuildingEntity(
                        id="ED_VILLA_BLOQUE_N",
                        nombre="Villas Pareadas (Fila Norte)",
                        tipo="residencial",
                        rect=BuildingRect(x=-120, y=-315, width=180, height=25, rotation=0),
                        altura_m=7.5,
                        estado_activo="real_en_motor",
                        blueprint="BP_VillaPareada_Par",
                        icono="residencial",
                        skin="techo_residencial",
                        skin_modo="mosaico",
                    ),
                ],
            ),
            "# D03 — Residencial Brutalista Sur\n\n- Zona de mayor tensión psicológica cuando la ciudad empieza a poblarse.\n",
        ),
        (
            DistrictMeta(
                id="D04_PARQUE_ESTEPA",
                nombre="Parque de Estepa y Skatepark",
                color="#34D399",
                trama="dots",
                resumen="Llanura fría oeste con vegetación seca, explanada de hormigón y skatepark.",
                descripcion="Borde abierto hacia la estepa fría. Contrasta la amplitud vacía con los bloques cerrados.",
                mood_tension=2,
                estado_narrativo="vacia",
                cota_base_m=-1.5,
                tags=["estepa", "skatepark", "abierto"],
                activos_vinculados=["Skatepark_A"],
            ),
            DistrictGeometry(
                distrito_id="D04_PARQUE_ESTEPA",
                poligono=[[-440, 220], [-195, 220], [-195, -240], [-440, -240]],
                edificios=[
                    BuildingEntity(
                        id="ED_SKATEPARK_A",
                        nombre="Skatepark A (60x40m)",
                        tipo="equipamiento",
                        rect=BuildingRect(x=-360, y=50, width=60, height=40, rotation=0),
                        altura_m=3.5,
                        color="#22D3EE",
                        estado_activo="real_en_motor",
                        asset_ref="Skatepark_A__r006_Luces_Pergola_Alineadas.blend",
                        icono="skate",
                        skin="techo_skate",
                        skin_modo="estirar",
                        notas="Zona clave para practicar movilidad con skate.",
                    ),
                    BuildingEntity(
                        id="ED_MIRADOR_RESERVA",
                        nombre="Mirador Estepa (Reserva)",
                        tipo="placeholder",
                        rect=BuildingRect(x=-390, y=-130, width=36, height=24, rotation=15),
                        altura_m=6.0,
                        estado_activo="libre",
                        icono="parque",
                        skin="techo_plaza",
                        skin_modo="mosaico",
                        notas="Espacio reservado para bloque narrativo futuro.",
                    ),
                ],
            ),
            "# D04 — Parque de Estepa y Skatepark\n\n- Vegetación de estepa fría (abedules secos / pastizal bajo), sin flora tropical.\n",
        ),
    ]

    for meta, geo, notes in demo_districts:
        bbox, centroid, area = compute_polygon_metrics(geo.poligono)
        meta.bbox = bbox
        meta.centroide = centroid
        meta.area_m2 = area
        d_dir = project_dir / "distritos" / meta.id
        d_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(d_dir / "meta.json", meta.model_dump(mode="json"))
        atomic_write_json(d_dir / "geometria.json", geo.model_dump(mode="json"))
        atomic_write_text(d_dir / "notas.md", notes)

    roads = RoadsFile(
        caminos=[
            RoadEntity(
                id="CAM_BULEVAR_CENTRAL",
                nombre="Bulevar Eje Monumental",
                tipo="bulevar_peatonal",
                puntos=[[-30, 210], [-30, 35], [-30, -135]],
                ancho_m=24.0,
                skate_apto=True,
                estado_narrativo="vacia",
                skin="via_adoquin",
                notas="Eje peatonal monumental Norte-Sur.",
            ),
            RoadEntity(
                id="CAM_RUTA_SKATE_EJE",
                nombre="Eje Rápido Skate (Este-Oeste)",
                tipo="ruta_skate",
                puntos=[[-330, 30], [-25, 30], [210, 30], [390, 30]],
                ancho_m=10.0,
                skate_apto=True,
                estado_narrativo="transicion",
                skin="via_skate",
                notas="Pavimento liso pensado para recorrer la ciudad en skate sin abusar del sprint.",
            ),
            RoadEntity(
                id="CAM_PASAJE_RESIDENCIAL",
                nombre="Pasaje al Muro Sur",
                tipo="pasaje",
                puntos=[[-30, -135], [-30, -175]],
                ancho_m=15.0,
                skate_apto=True,
                estado_narrativo="llena",
                skin="via_adoquin",
            ),
            RoadEntity(
                id="CAM_SERVICIO_B04",
                nombre="Acceso Servicio Carga B04",
                tipo="acceso_servicio",
                puntos=[[410, 180], [410, -45], [310, -45]],
                ancho_m=7.5,
                skate_apto=False,
                estado_narrativo="vacia",
                skin="via_servicio",
                notas="Único acceso técnico de vehículos de servicio para bodegas comerciales.",
            ),
        ]
    )
    atomic_write_json(project_dir / "red_vial" / "caminos.json", roads.model_dump(mode="json"))

    events = EventsFile(
        pois=[
            PoiEntity(
                id="POI_SPAWN_EON",
                nombre="Llegada desde Torre EON",
                tipo="spawn",
                x=-61,
                y=95,
                cota_m=2.0,
                distrito_id="D01_TORRES_CENTRALES",
                mood_tension=4,
                estado_narrativo="vacia",
                icono="narrativa",
                descripcion="El protagonista aparece al pie de las torres más altas sin recordar el ascenso.",
            ),
            PoiEntity(
                id="POI_PLAZA_ECO",
                nombre="Plaza Moderna (Primer Eco)",
                tipo="evento",
                x=0,
                y=10,
                cota_m=2.0,
                distrito_id="D01_TORRES_CENTRALES",
                mood_tension=3,
                estado_narrativo="vacia",
                icono="narrativa",
                descripcion="Luminarias encendidas en pleno día nublado.",
            ),
            PoiEntity(
                id="POI_SKATE_OBTENER",
                nombre="Hallazgo del Skate",
                tipo="mision",
                x=-330,
                y=30,
                cota_m=-1.5,
                distrito_id="D04_PARQUE_ESTEPA",
                mood_tension=2,
                estado_narrativo="vacia",
                icono="skate",
                descripcion="Desbloquea desplazamiento rápido por ejes pavimentados.",
            ),
            PoiEntity(
                id="POI_CALLEJON_B04",
                nombre="Caseta B04 — Nota Corporativa",
                tipo="mision",
                x=290,
                y=-45,
                cota_m=0.0,
                distrito_id="D02_EJE_COMERCIAL",
                mood_tension=4,
                estado_narrativo="transicion",
                icono="comercial",
                descripcion="Primer indicio de que la ciudad espera ocupantes.",
            ),
            PoiEntity(
                id="POI_ARCOS_MURO",
                nombre="Umbral de los Tres Arcos",
                tipo="hito",
                x=-30,
                y=-175,
                cota_m=0.0,
                distrito_id="D03_RESIDENCIAL_BRUTALISTA",
                mood_tension=5,
                estado_narrativo="llena",
                icono="residencial",
                descripcion="Entrada monumental al sector residencial cerrado.",
            ),
        ],
        sightlines=[],
    )
    atomic_write_json(project_dir / "narrativa" / "eventos.json", events.model_dump(mode="json"))

    arco = (
        "# Arco Narrativo Global (Demo de Prueba)\n\n"
        "1. **Ciudad vacía:** Desproporción arquitectónica, silencio de estepa fría y descubrimiento del skate.\n"
        "2. **Transición:** Luces que cambian de patrón, ecos lejanos y pistas en el corredor comercial.\n"
        "3. **Ciudad llena:** El sector residencial y las plazas cobran presencia inquietante.\n"
    )
    atomic_write_text(project_dir / "narrativa" / "arco_global.md", arco)

    demo_landscape = LandscapeFile(
        zonas=[
            LandscapeZone(
                id="PAIS_ESTEPA_OESTE",
                nombre="Arboleda Seca de Estepa",
                tipo="area_verde",
                poligono=[[-430, 200], [-210, 200], [-210, 105], [-430, 105]],
                cota_m=-1.5,
                densidad_arboles=0.6,
                notas="Vegetación fría de estepa (abedules secos y pastizal bajo).",
            ),
            LandscapeZone(
                id="PAIS_FUENTE_CENTRAL",
                nombre="Espejo de Agua y Fuente Norte",
                tipo="fuente",
                poligono=[[-35, 118], [35, 118], [35, 78], [-35, 78]],
                cota_m=2.0,
                densidad_arboles=0.0,
                notas="Estanque geométrico brutalista frente a las torres.",
            ),
            LandscapeZone(
                id="PAIS_EXPLANADA_SUR",
                nombre="Explanada Hormigón Muro Sur",
                tipo="plaza",
                poligono=[[-165, -92], [115, -92], [115, -126], [-165, -126]],
                cota_m=0.0,
                densidad_arboles=0.15,
                notas="Antesala monumental al muro perimetral de 12 m.",
            ),
        ]
    )
    for z in demo_landscape.zonas:
        _, _, z_area = compute_polygon_metrics(z.poligono)
        z.area_m2 = z_area
    atomic_write_json(
        project_dir / "entorno" / "paisaje.json",
        demo_landscape.model_dump(mode="json"),
    )

    demo_stamps = StampsFile(
        sellos=[
            BuildingStamp(
                id="SELLO_TORRE_EON",
                nombre="Torre EON",
                categoria="Torre Corporativa",
                ancho_m=45.0,
                largo_m=45.0,
                altura_m=240.0,
                forma="rect",
                color="#e11d48",
                asset_ref="BP_TorreEON",
                asset_state="real_en_motor",
                tags=["torre", "eon", "spawn", "hito"],
                notas="Edificio de origen/descenso del protagonista.",
            ),
            BuildingStamp(
                id="SELLO_HOTEL_TORRE",
                nombre="Tower Hotel 40x40",
                categoria="Torre Corporativa",
                ancho_m=40.0,
                largo_m=40.0,
                altura_m=200.0,
                forma="rect",
                color="#f43f5e",
                asset_ref="BP_TowerHotel_40x40x200",
                asset_state="real_en_motor",
                tags=["torre", "hotel"],
            ),
            BuildingStamp(
                id="SELLO_HOTEL_ESPIRAL",
                nombre="Tower Hotel Spiral",
                categoria="Torre Corporativa",
                ancho_m=40.0,
                largo_m=40.0,
                altura_m=200.0,
                forma="circulo",
                color="#fb7185",
                asset_ref="BP_TowerHotel_40x40x200_Spiral",
                asset_state="real_en_motor",
                tags=["torre", "spiral", "hito"],
            ),
            BuildingStamp(
                id="SELLO_PABELLON_B03",
                nombre="Pabellón B03/B04",
                categoria="Comercial / Pabellón",
                ancho_m=30.0,
                largo_m=16.0,
                altura_m=9.0,
                forma="rect",
                color="#3b82f6",
                asset_ref="BP_PabellonB03B04",
                asset_state="real_en_motor",
                tags=["comercial", "pabellon"],
            ),
            BuildingStamp(
                id="SELLO_CB16",
                nombre="Bloque CB16 (45m)",
                categoria="Corporativo / Bloques",
                ancho_m=45.0,
                largo_m=22.0,
                altura_m=45.0,
                forma="rect",
                color="#64748b",
                asset_ref="BP_CB16",
                asset_state="real_en_motor",
                tags=["cb16", "bloque"],
            ),
            BuildingStamp(
                id="SELLO_CB14",
                nombre="Bloque CB14 (50m)",
                categoria="Corporativo / Bloques",
                ancho_m=50.0,
                largo_m=22.0,
                altura_m=50.0,
                forma="rect",
                color="#475569",
                asset_ref="BP_CB14",
                asset_state="real_en_motor",
                tags=["cb14", "bloque"],
            ),
            BuildingStamp(
                id="SELLO_VILLA_PAREADA",
                nombre="Villa Pareada A/B",
                categoria="Residencial",
                ancho_m=15.0,
                largo_m=25.0,
                altura_m=8.0,
                forma="rect",
                color="#f59e0b",
                asset_ref="BP_VillaPareada_A",
                asset_state="real_en_motor",
                tags=["residencial", "villa"],
            ),
            BuildingStamp(
                id="SELLO_CASA_PATIO",
                nombre="Casa Patio 10x20",
                categoria="Residencial",
                ancho_m=10.0,
                largo_m=20.0,
                altura_m=4.5,
                forma="patio",
                hueco_ratio=0.42,
                color="#fbbf24",
                asset_ref="Casa_Patio_10x20",
                asset_state="real_en_motor",
                tags=["residencial", "patio"],
            ),
            BuildingStamp(
                id="SELLO_PLAZA_MODERNA",
                nombre="Plaza Moderna A",
                categoria="Plazas y Skate",
                ancho_m=50.0,
                largo_m=50.0,
                altura_m=1.5,
                forma="anillo",
                hueco_ratio=0.58,
                color="#14b8a6",
                asset_ref="Plaza_Moderna_A",
                asset_state="real_en_motor",
                tags=["plaza", "centro"],
            ),
            BuildingStamp(
                id="SELLO_SKATEPARK",
                nombre="Skatepark A",
                categoria="Plazas y Skate",
                ancho_m=60.0,
                largo_m=40.0,
                altura_m=2.0,
                forma="rect",
                color="#06b6d4",
                asset_ref="Skatepark_A",
                asset_state="real_en_motor",
                tags=["skate", "plaza"],
            ),
        ]
    )
    atomic_write_json(
        project_dir / "catalogo_sellos.json",
        demo_stamps.model_dump(mode="json"),
    )


def create_project(
    folder_path: str,
    name: str,
    description: str = "",
    bounds_m: dict[str, float] | None = None,
    include_demo: bool = False,
) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    project_dir.mkdir(parents=True, exist_ok=True)
    if (project_dir / "index.json").exists():
        raise ValueError(
            "La carpeta ya contiene un proyecto (index.json existe). Ábrelo en lugar de sobrescribirlo."
        )

    bounds = BoundsMeters(**bounds_m) if bounds_m else BoundsMeters()
    coords = CoordsConfig(limites_m=bounds)
    mobility = MobilityConfig()

    for sub in ("distritos", "red_vial", "entorno", "narrativa", "referencias_cad", "exports", "variantes"):
        (project_dir / sub).mkdir(parents=True, exist_ok=True)

    atomic_write_text(
        project_dir / "METRICAS_ESCALA.md",
        _render_metrics_md(name, coords, mobility),
    )
    atomic_write_json(
        project_dir / "catalogo_sellos.json",
        StampsFile().model_dump(mode="json"),
    )
    atomic_write_json(
        project_dir / "red_vial" / "caminos.json",
        RoadsFile().model_dump(mode="json"),
    )
    atomic_write_json(
        project_dir / "entorno" / "paisaje.json",
        LandscapeFile().model_dump(mode="json"),
    )
    atomic_write_json(
        project_dir / "narrativa" / "eventos.json",
        EventsFile().model_dump(mode="json"),
    )
    atomic_write_text(
        project_dir / "narrativa" / "arco_global.md",
        f"# Arco Narrativo — {name}\n\nDescribe aquí la progresión narrativa del mapa.\n",
    )

    if include_demo:
        _seed_demo_data(project_dir)

    base_index = ProjectIndex(
        nombre=name.strip() or project_dir.name,
        descripcion=description.strip(),
        actualizado_el=_now_iso(),
        coordenadas=coords,
        movilidad=mobility,
        ambientacion=AtmosphereConfig(
            fondo_preset="estepa_fria",
            fondo_opacidad=0.48 if include_demo else 0.42,
        ),
    )
    _rebuild_index(project_dir, base_index)
    record_recent_project(project_dir, base_index.nombre)
    return open_project(str(project_dir))


def open_project(folder_path: str) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    index_path = project_dir / "index.json"
    if not index_path.is_file():
        raise FileNotFoundError(
            f"No se encontró index.json en '{project_dir}'. Selecciona una carpeta de proyecto válida."
        )

    index = ProjectIndex.model_validate(
        json.loads(index_path.read_text(encoding="utf-8"))
    )

    districts: list[dict[str, Any]] = []
    districts_dir = project_dir / "distritos"
    if districts_dir.is_dir():
        for sub in sorted(districts_dir.iterdir(), key=lambda p: p.name):
            if not sub.is_dir():
                continue
            meta_file = sub / "meta.json"
            geo_file = sub / "geometria.json"
            notes_file = sub / "notas.md"
            if not meta_file.is_file():
                continue
            meta = DistrictMeta.model_validate(
                json.loads(meta_file.read_text(encoding="utf-8"))
            )
            if geo_file.is_file():
                geo = DistrictGeometry.model_validate(
                    json.loads(geo_file.read_text(encoding="utf-8"))
                )
            else:
                geo = DistrictGeometry(distrito_id=meta.id)
            notes = notes_file.read_text(encoding="utf-8") if notes_file.is_file() else ""
            districts.append(
                {
                    "meta": meta.model_dump(mode="json"),
                    "geometry": geo.model_dump(mode="json"),
                    "notes": notes,
                }
            )

    roads_path = project_dir / "red_vial" / "caminos.json"
    roads = (
        RoadsFile.model_validate(json.loads(roads_path.read_text(encoding="utf-8")))
        if roads_path.is_file()
        else RoadsFile()
    )

    events_path = project_dir / "narrativa" / "eventos.json"
    events = (
        EventsFile.model_validate(json.loads(events_path.read_text(encoding="utf-8")))
        if events_path.is_file()
        else EventsFile()
    )

    arc_path = project_dir / "narrativa" / "arco_global.md"
    narrative_arc = arc_path.read_text(encoding="utf-8") if arc_path.is_file() else ""

    stamps_path = project_dir / "catalogo_sellos.json"
    stamps = (
        StampsFile.model_validate(json.loads(stamps_path.read_text(encoding="utf-8")))
        if stamps_path.is_file()
        else StampsFile()
    )

    overlay_path = project_dir / "referencias_cad" / "cad_overlay.json"
    cad_overlay = (
        CadOverlayFile.model_validate(json.loads(overlay_path.read_text(encoding="utf-8")))
        if overlay_path.is_file()
        else CadOverlayFile()
    )

    landscape_path = project_dir / "entorno" / "paisaje.json"
    landscape = (
        LandscapeFile.model_validate(json.loads(landscape_path.read_text(encoding="utf-8")))
        if landscape_path.is_file()
        else LandscapeFile()
    )

    record_recent_project(project_dir, index.nombre)

    return {
        "project_path": str(project_dir),
        "index": index.model_dump(mode="json"),
        "districts": districts,
        "roads": roads.model_dump(mode="json"),
        "landscape": landscape.model_dump(mode="json"),
        "events": events.model_dump(mode="json"),
        "narrative_arc": narrative_arc,
        "stamps": stamps.model_dump(mode="json"),
        "cad_overlay": cad_overlay.model_dump(mode="json"),
    }


def save_changes(
    folder_path: str, dirty_payload: dict[str, Any] | None
) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    index_path = project_dir / "index.json"
    if not index_path.is_file():
        raise FileNotFoundError(f"Proyecto no válido en '{project_dir}'")

    payload = dirty_payload or {}
    saved_files: list[str] = []
    index_dirty = False
    base_index = ProjectIndex.model_validate(
        json.loads(index_path.read_text(encoding="utf-8"))
    )

    # 1. Ajustes generales del proyecto
    if "project_settings" in payload and isinstance(payload["project_settings"], dict):
        ps = payload["project_settings"]
        if "nombre" in ps:
            base_index.nombre = str(ps["nombre"]).strip() or base_index.nombre
        if "descripcion" in ps:
            base_index.descripcion = str(ps["descripcion"])
        if "coordenadas" in ps:
            base_index.coordenadas = CoordsConfig.model_validate(ps["coordenadas"])
        if "movilidad" in ps:
            base_index.movilidad = MobilityConfig.model_validate(ps["movilidad"])
        if "ambientacion" in ps:
            base_index.ambientacion = AtmosphereConfig.model_validate(ps["ambientacion"])

        atomic_write_text(
            project_dir / "METRICAS_ESCALA.md",
            _render_metrics_md(base_index.nombre, base_index.coordenadas, base_index.movilidad),
        )
        saved_files.append("METRICAS_ESCALA.md")
        index_dirty = True

    # 2. Distritos eliminados (respaldo seguro en .backups/)
    deleted_ids = payload.get("deleted_districts") or []
    if isinstance(deleted_ids, list) and deleted_ids:
        backup_root = project_dir / ".backups"
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        for raw_id in deleted_ids:
            did = _safe_id(str(raw_id))
            d_dir = project_dir / "distritos" / did
            if d_dir.is_dir():
                backup_root.mkdir(parents=True, exist_ok=True)
                shutil.move(str(d_dir), str(backup_root / f"deleted_{stamp}_{did}"))
                saved_files.append(f".backups/deleted_{stamp}_{did}")
                index_dirty = True

    # 3. Geometría de distritos modificada (recalcula métricas Shapely y sincroniza meta)
    districts_geo = payload.get("districts_geometry") or {}
    districts_meta = payload.get("districts_meta") or {}

    handled_meta_ids: set[str] = set()
    if isinstance(districts_geo, dict):
        for raw_id, geo_raw in districts_geo.items():
            did = _safe_id(str(raw_id))
            geo = DistrictGeometry.model_validate(geo_raw)
            geo.distrito_id = did
            d_dir = project_dir / "distritos" / did
            d_dir.mkdir(parents=True, exist_ok=True)
            atomic_write_json(d_dir / "geometria.json", geo.model_dump(mode="json"))
            saved_files.append(f"distritos/{did}/geometria.json")

            bbox, centroid, area = compute_polygon_metrics(geo.poligono)
            meta_file = d_dir / "meta.json"
            if isinstance(districts_meta, dict) and raw_id in districts_meta:
                meta = DistrictMeta.model_validate(districts_meta[raw_id])
                handled_meta_ids.add(str(raw_id))
            elif meta_file.is_file():
                meta = DistrictMeta.model_validate(
                    json.loads(meta_file.read_text(encoding="utf-8"))
                )
            else:
                meta = DistrictMeta(id=did, nombre=did)

            meta.id = did
            meta.bbox = bbox
            meta.centroide = centroid
            meta.area_m2 = area
            atomic_write_json(meta_file, meta.model_dump(mode="json"))
            saved_files.append(f"distritos/{did}/meta.json")
            index_dirty = True

    # 4. Metadatos de distritos modificados sin cambio de geometría
    if isinstance(districts_meta, dict):
        for raw_id, meta_raw in districts_meta.items():
            if str(raw_id) in handled_meta_ids:
                continue
            did = _safe_id(str(raw_id))
            d_dir = project_dir / "distritos" / did
            d_dir.mkdir(parents=True, exist_ok=True)
            meta = DistrictMeta.model_validate(meta_raw)
            meta.id = did
            atomic_write_json(d_dir / "meta.json", meta.model_dump(mode="json"))
            saved_files.append(f"distritos/{did}/meta.json")
            index_dirty = True

    # 5. Notas Markdown de distritos (NO ensucia JSONs ni index.json si solo cambió el texto)
    districts_notes = payload.get("districts_notes") or {}
    if isinstance(districts_notes, dict):
        for raw_id, notes_text in districts_notes.items():
            did = _safe_id(str(raw_id))
            d_dir = project_dir / "distritos" / did
            d_dir.mkdir(parents=True, exist_ok=True)
            atomic_write_text(d_dir / "notas.md", str(notes_text))
            saved_files.append(f"distritos/{did}/notas.md")

    # 6. Red vial
    if "roads" in payload and payload["roads"] is not None:
        roads = RoadsFile.model_validate(payload["roads"])
        atomic_write_json(
            project_dir / "red_vial" / "caminos.json",
            roads.model_dump(mode="json"),
        )
        saved_files.append("red_vial/caminos.json")
        index_dirty = True

    # 6b. Paisaje y entorno (áreas verdes, agua, fuentes, plazas)
    if "landscape" in payload and payload["landscape"] is not None:
        landscape = LandscapeFile.model_validate(payload["landscape"])
        for z in landscape.zonas:
            _, _, z_area = compute_polygon_metrics(z.poligono)
            z.area_m2 = z_area
        atomic_write_json(
            project_dir / "entorno" / "paisaje.json",
            landscape.model_dump(mode="json"),
        )
        saved_files.append("entorno/paisaje.json")
        index_dirty = True

    # 7. Eventos y POIs
    if "events" in payload and payload["events"] is not None:
        events = EventsFile.model_validate(payload["events"])
        atomic_write_json(
            project_dir / "narrativa" / "eventos.json",
            events.model_dump(mode="json"),
        )
        saved_files.append("narrativa/eventos.json")
        index_dirty = True

    # 8. Arco narrativo global
    if "narrative_arc" in payload and payload["narrative_arc"] is not None:
        atomic_write_text(
            project_dir / "narrativa" / "arco_global.md",
            str(payload["narrative_arc"]),
        )
        saved_files.append("narrativa/arco_global.md")

    # 9. Catálogo de sellos
    if "stamps" in payload and payload["stamps"] is not None:
        stamps = StampsFile.model_validate(payload["stamps"])
        atomic_write_json(
            project_dir / "catalogo_sellos.json",
            stamps.model_dump(mode="json"),
        )
        saved_files.append("catalogo_sellos.json")

    # 10. Estado de calco CAD apagable (visibilidad/opacidad por capa)
    if "cad_overlay" in payload and payload["cad_overlay"] is not None:
        cad_overlay = CadOverlayFile.model_validate(payload["cad_overlay"])
        refs_dir = project_dir / "referencias_cad"
        refs_dir.mkdir(parents=True, exist_ok=True)
        atomic_write_json(
            refs_dir / "cad_overlay.json",
            cad_overlay.model_dump(mode="json"),
        )
        saved_files.append("referencias_cad/cad_overlay.json")

    if index_dirty:
        rebuilt = _rebuild_index(project_dir, base_index)
        saved_files.append("index.json")
        record_recent_project(project_dir, rebuilt.nombre)
    else:
        rebuilt = base_index

    return {
        "saved_files": saved_files,
        "index": rebuilt.model_dump(mode="json"),
        "timestamp": _now_iso(),
    }


def export_ai_package(
    folder_path: str,
    png_base64: str,
    dirty_payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    save_result = save_changes(str(project_dir), dirty_payload)

    # Asegurar sincronización de index.json incluso si no hubo dirty_payload
    if "index.json" not in save_result["saved_files"]:
        rebuilt = _rebuild_index(project_dir)
        save_result["index"] = rebuilt.model_dump(mode="json")
        save_result["saved_files"].append("index.json")

    raw_b64 = png_base64.strip()
    if "," in raw_b64 and raw_b64.lower().startswith("data:image/"):
        raw_b64 = raw_b64.split(",", 1)[1]

    png_bytes = base64.b64decode(raw_b64)
    img = Image.open(io.BytesIO(png_bytes))
    img.verify()

    png_path = project_dir / "exports" / "mapa_actual.png"
    atomic_write_bytes(png_path, png_bytes)

    index_path = project_dir / "index.json"
    return {
        "png_path": str(png_path),
        "index_path": str(index_path),
        "index_size_bytes": index_path.stat().st_size,
        "saved_files": [*save_result["saved_files"], "exports/mapa_actual.png"],
        "index": save_result["index"],
        "timestamp": _now_iso(),
    }


def read_project_image_data_url(folder_path: str, rel_path: str) -> str:
    project_dir = Path(folder_path).resolve()
    rel = (rel_path or "").strip()
    if not rel:
        raise ValueError("Ruta de imagen vacía")
    candidate = (project_dir / rel).resolve()
    try:
        candidate.relative_to(project_dir)
    except ValueError as exc:
        raise PermissionError("Ruta fuera de la carpeta del proyecto") from exc
    if not candidate.is_file():
        raise FileNotFoundError(f"No se encontró la imagen '{rel}'")
    raw = candidate.read_bytes()
    with Image.open(io.BytesIO(raw)) as img:
        fmt = (img.format or "PNG").lower()
    mime = "image/jpeg" if fmt in ("jpg", "jpeg") else f"image/{fmt}"
    return f"data:{mime};base64,{base64.b64encode(raw).decode('ascii')}"


def import_custom_backdrop(folder_path: str, source_image_path: str) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    index_path = project_dir / "index.json"
    if not index_path.is_file():
        raise FileNotFoundError(f"Proyecto no válido en '{project_dir}'")

    src = Path(source_image_path).resolve()
    if not src.is_file():
        raise FileNotFoundError(f"No se encontró la imagen '{src}'")

    with Image.open(src) as img:
        img = img.convert("RGBA")
        max_side = 2560
        if max(img.width, img.height) > max_side:
            img.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        png_bytes = buf.getvalue()

    rel_path = "referencias_cad/fondo_personalizado.png"
    target_path = project_dir / "referencias_cad" / "fondo_personalizado.png"
    atomic_write_bytes(target_path, png_bytes)

    base_index = ProjectIndex.model_validate(
        json.loads(index_path.read_text(encoding="utf-8"))
    )
    base_index.ambientacion.fondo_preset = "personalizado"
    base_index.ambientacion.fondo_ruta_personalizada = rel_path
    rebuilt = _rebuild_index(project_dir, base_index)

    data_url = f"data:image/png;base64,{base64.b64encode(png_bytes).decode('ascii')}"
    return {
        "rel_path": rel_path,
        "data_url": data_url,
        "index": rebuilt.model_dump(mode="json"),
        "timestamp": _now_iso(),
    }


PROJECT_DATA_ENTRIES = [
    "index.json",
    "distritos",
    "red_vial",
    "entorno",
    "narrativa",
    "catalogo_sellos.json",
    "METRICAS_ESCALA.md",
]


def _validate_version_id(version_id: str) -> str:
    cleaned = (version_id or "").strip()
    if not cleaned or "/" in cleaned or "\\" in cleaned or ".." in cleaned:
        raise ValueError(f"ID de versión no válido: '{version_id}'")
    return cleaned


def _copy_entry(src: Path, dst: Path) -> None:
    if src.is_dir():
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst)
    elif src.is_file():
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)


def save_project_as(
    source_folder: str,
    target_folder: str,
    new_name: str | None = None,
    include_versions: bool = False,
) -> dict[str, Any]:
    src = Path(source_folder).resolve()
    dst = Path(target_folder).resolve()

    if not (src / "index.json").is_file():
        raise FileNotFoundError(f"Proyecto origen no válido en '{src}'")
    if src == dst:
        raise ValueError("La carpeta destino debe ser distinta a la carpeta actual.")
    try:
        dst.relative_to(src)
        raise ValueError("La carpeta destino no puede estar dentro del proyecto actual.")
    except ValueError as exc:
        if "no puede estar dentro" in str(exc):
            raise
    try:
        src.relative_to(dst)
        raise ValueError("La carpeta destino no puede ser un directorio padre del proyecto actual.")
    except ValueError as exc:
        if "no puede ser un directorio padre" in str(exc):
            raise

    dst.mkdir(parents=True, exist_ok=True)

    for item in src.iterdir():
        if not include_versions and item.name == "versiones":
            continue
        _copy_entry(item, dst / item.name)

    if new_name and new_name.strip():
        idx_path = dst / "index.json"
        if idx_path.is_file():
            raw_idx = json.loads(idx_path.read_text(encoding="utf-8"))
            raw_idx["nombre"] = new_name.strip()
            raw_idx["actualizado_el"] = _now_iso()
            atomic_write_json(idx_path, raw_idx)

    loaded = open_project(str(dst))
    return {
        "target_path": str(dst),
        "project": loaded,
    }


def list_project_versions(folder_path: str) -> list[dict[str, Any]]:
    project_dir = Path(folder_path).resolve()
    versions_dir = project_dir / "versiones"
    if not versions_dir.is_dir():
        return []

    items: list[dict[str, Any]] = []
    for sub in versions_dir.iterdir():
        if not sub.is_dir():
            continue
        meta_path = sub / "version_meta.json"
        if not meta_path.is_file():
            continue
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            meta.setdefault("id", sub.name)
            items.append(meta)
        except Exception:
            continue

    items.sort(key=lambda m: str(m.get("creado_en", "")), reverse=True)
    return items


def create_project_version(
    folder_path: str,
    label: str,
    note: str = "",
) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    if not (project_dir / "index.json").is_file():
        raise FileNotFoundError(f"Proyecto no válido en '{project_dir}'")

    clean_label = (label or "").strip() or "Snapshot"
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", clean_label).strip("_").lower()[:36] or "snap"
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")[:18]
    version_id = f"{stamp}_{slug}"

    versions_dir = project_dir / "versiones"
    version_dir = versions_dir / version_id
    version_dir.mkdir(parents=True, exist_ok=True)

    for entry in PROJECT_DATA_ENTRIES:
        src = project_dir / entry
        if src.exists():
            _copy_entry(src, version_dir / entry)

    loaded = open_project(str(project_dir))
    districts = loaded.get("districts", [])
    buildings_count = sum(
        len(d.get("geometry", {}).get("edificios", [])) for d in districts
    )
    meta = {
        "id": version_id,
        "nombre": clean_label,
        "nota": (note or "").strip(),
        "creado_en": _now_iso(),
        "stats": {
            "distritos": len(districts),
            "edificios": buildings_count,
            "caminos": len(loaded.get("roads", {}).get("caminos", [])),
            "paisaje": len(loaded.get("landscape", {}).get("zonas", [])),
            "pois": len(loaded.get("events", {}).get("pois", [])),
        },
    }
    atomic_write_json(version_dir / "version_meta.json", meta)

    return {
        "version": meta,
        "versions": list_project_versions(str(project_dir)),
    }


def restore_project_version(folder_path: str, version_id: str) -> dict[str, Any]:
    project_dir = Path(folder_path).resolve()
    safe_id = _validate_version_id(version_id)
    version_dir = (project_dir / "versiones" / safe_id).resolve()
    try:
        version_dir.relative_to((project_dir / "versiones").resolve())
    except ValueError as exc:
        raise PermissionError("Ruta de versión fuera del proyecto") from exc

    if not version_dir.is_dir() or not (version_dir / "index.json").is_file():
        raise FileNotFoundError(f"Versión '{safe_id}' no encontrada o incompleta.")

    # Respaldo de seguridad automático antes de sobrescribir el estado actual
    create_project_version(
        str(project_dir),
        f"auto_antes_de_{safe_id[:20]}",
        "Respaldo automático previo a restauración",
    )

    for entry in PROJECT_DATA_ENTRIES:
        src = version_dir / entry
        dst = project_dir / entry
        if src.exists():
            _copy_entry(src, dst)
        elif dst.exists():
            if dst.is_dir():
                shutil.rmtree(dst)
            else:
                dst.unlink()

    loaded = open_project(str(project_dir))
    return {
        "restored_version": safe_id,
        "project": loaded,
        "versions": list_project_versions(str(project_dir)),
    }


def delete_project_version(folder_path: str, version_id: str) -> list[dict[str, Any]]:
    project_dir = Path(folder_path).resolve()
    safe_id = _validate_version_id(version_id)
    version_dir = (project_dir / "versiones" / safe_id).resolve()
    try:
        version_dir.relative_to((project_dir / "versiones").resolve())
    except ValueError as exc:
        raise PermissionError("Ruta de versión fuera del proyecto") from exc

    if version_dir.is_dir():
        shutil.rmtree(version_dir)

    return list_project_versions(str(project_dir))
