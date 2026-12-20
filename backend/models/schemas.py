from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


PatternType = Literal["solid", "diagonal", "cross", "dots", "construction"]
NarrativeState = Literal["vacia", "transicion", "llena"]
AssetState = Literal["real_en_motor", "en_curso", "placeholder", "libre"]
RoadType = Literal[
    "bulevar_peatonal",
    "paseo",
    "pasaje",
    "ruta_skate",
    "acceso_servicio",
]
PoiType = Literal["hito", "mision", "evento", "spawn", "vista", "servicio"]
BuildingShape = Literal["rect", "poligono", "circulo", "elipse", "patio", "anillo"]
CadCurveModType = Literal["none", "fillet", "chamfer", "smooth"]
LandscapeType = Literal["area_verde", "agua", "fuente", "plaza", "terreno_estepa"]
BackdropPreset = Literal[
    "ninguno",
    "estepa_fria",
    "hormigon_brutalista",
    "niebla_nocturna",
    "personalizado",
]


class AtmosphereConfig(BaseModel):
    fondo_preset: BackdropPreset = "estepa_fria"
    fondo_opacidad: float = Field(default=0.45, ge=0.0, le=1.0)
    fondo_ruta_personalizada: str = ""


class BoundsMeters(BaseModel):
    min_x: float = -600.0
    max_x: float = 600.0
    min_y: float = -600.0
    max_y: float = 600.0


class MobilityConfig(BaseModel):
    caminata_ms: float = Field(default=1.4, gt=0)
    trote_ms: float = Field(default=3.0, gt=0)
    skate_ms: float = Field(default=5.5, gt=0)


class CoordsConfig(BaseModel):
    unidades: Literal["m"] = "m"
    sistema: Literal["blender_cad_y_up", "unreal_y_down"] = "blender_cad_y_up"
    unreal_escala_cm: int = 100
    origen_m: tuple[float, float] = (0.0, 0.0)
    limites_m: BoundsMeters = Field(default_factory=BoundsMeters)


class DistrictMeta(BaseModel):
    id: str
    nombre: str
    color: str = "#FFD43B"
    trama: PatternType = "solid"
    resumen: str = ""
    descripcion: str = ""
    mood_tension: int = Field(default=2, ge=1, le=5)
    estado_narrativo: NarrativeState = "vacia"
    cota_base_m: float = 0.0
    tags: list[str] = Field(default_factory=list)
    activos_vinculados: list[str] = Field(default_factory=list)
    skin: str = ""
    bbox: list[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0, 0.0])
    centroide: list[float] = Field(default_factory=lambda: [0.0, 0.0])
    area_m2: float = 0.0


class CadCurveModifier(BaseModel):
    tipo: CadCurveModType = "none"
    valor: float = 0.0


class BuildingRect(BaseModel):
    x: float
    y: float
    width: float = Field(gt=0)
    height: float = Field(gt=0)
    rotation: float = 0.0


class BuildingEntity(BaseModel):
    id: str
    nombre: str
    tipo: str = "edificio"
    forma: BuildingShape = "rect"
    rect: BuildingRect | None = None
    poligono: list[list[float]] | None = None
    huecos: list[list[list[float]]] = Field(default_factory=list)
    cad_mod: CadCurveModifier | None = None
    altura_m: float = Field(default=12.0, ge=0)
    cota_base_m: float = 0.0
    color: str | None = None
    estado_activo: AssetState = "placeholder"
    asset_ref: str = ""
    blueprint: str = ""
    stamp_id: str | None = None
    mood_tension: int | None = Field(default=None, ge=1, le=5)
    estado_narrativo: NarrativeState | None = None
    icono: str = ""
    skin: str = ""
    skin_modo: Literal["auto", "estirar", "mosaico"] = "auto"
    notas: str = ""


class ParcelEntity(BaseModel):
    id: str
    nombre: str
    poligono: list[list[float]] = Field(default_factory=list)
    uso: str = ""
    notas: str = ""


class DistrictGeometry(BaseModel):
    schema_version: int = 1
    distrito_id: str
    poligono: list[list[float]] = Field(default_factory=list)
    cad_mod: CadCurveModifier | None = None
    parcelas: list[ParcelEntity] = Field(default_factory=list)
    edificios: list[BuildingEntity] = Field(default_factory=list)


class RoadEntity(BaseModel):
    id: str
    nombre: str
    tipo: RoadType = "bulevar_peatonal"
    puntos: list[list[float]] = Field(default_factory=list)
    cerrado: bool = False
    cad_mod: CadCurveModifier | None = None
    ancho_m: float = Field(default=8.0, gt=0)
    skate_apto: bool = True
    cota_m: float = 0.0
    estado_narrativo: NarrativeState = "vacia"
    skin: str = ""
    notas: str = ""


class RoadsFile(BaseModel):
    schema_version: int = 1
    caminos: list[RoadEntity] = Field(default_factory=list)


class PoiEntity(BaseModel):
    id: str
    nombre: str
    tipo: PoiType = "hito"
    x: float
    y: float
    cota_m: float = 0.0
    distrito_id: str | None = None
    mood_tension: int = Field(default=3, ge=1, le=5)
    estado_narrativo: NarrativeState = "vacia"
    descripcion: str = ""
    notas: str = ""
    asset_ref: str = ""
    icono: str = ""


class SightlineEntity(BaseModel):
    id: str
    nombre: str
    desde_poi_id: str | None = None
    origen: list[float]
    objetivo: list[float]
    angulo_grados: float = 45.0
    notas: str = ""


class EventsFile(BaseModel):
    schema_version: int = 1
    pois: list[PoiEntity] = Field(default_factory=list)
    sightlines: list[SightlineEntity] = Field(default_factory=list)


class CadImportTarget(BaseModel):
    layer_name: str
    target: Literal["overlay_only", "district", "building", "landscape", "road", "ignore"] = "overlay_only"
    default_height_m: float = 12.0
    default_width_m: float = 6.0


class BuildingStamp(BaseModel):
    id: str
    nombre: str
    categoria: str = "arquitectura"
    ancho_m: float = Field(default=20.0, gt=0)
    largo_m: float = Field(default=20.0, gt=0)
    altura_m: float = Field(default=12.0, gt=0)
    forma: BuildingShape = "rect"
    poligono_local: list[list[float]] = Field(default_factory=list)
    cad_mod: CadCurveModifier | None = None
    hueco_ratio: float = Field(default=0.45, ge=0.1, le=0.85)
    color: str | None = None
    asset_ref: str = ""
    asset_state: AssetState = "real_en_motor"
    tags: list[str] = Field(default_factory=list)
    notas: str = ""


class StampsFile(BaseModel):
    schema_version: int = 1
    sellos: list[BuildingStamp] = Field(default_factory=list)


class CadOverlayItem(BaseModel):
    id: str
    puntos: list[list[float]] = Field(default_factory=list)
    closed: bool = False
    kind: str = "polyline"


class CadOverlayLayer(BaseModel):
    name: str
    color: str = "#38bdf8"
    visible: bool = True
    opacity: float = Field(default=0.65, ge=0.0, le=1.0)
    target: str = "overlay_only"
    items: list[CadOverlayItem] = Field(default_factory=list)


class CadOverlayFile(BaseModel):
    schema_version: int = 1
    source_file: str = ""
    dxf_version: str = ""
    bbox: list[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0, 0.0])
    layers: list[CadOverlayLayer] = Field(default_factory=list)


class LandscapeZone(BaseModel):
    id: str
    nombre: str
    tipo: LandscapeType = "area_verde"
    poligono: list[list[float]] = Field(default_factory=list)
    cad_mod: CadCurveModifier | None = None
    cota_m: float = 0.0
    color: str | None = None
    densidad_arboles: float = Field(default=0.5, ge=0.0, le=1.0)
    area_m2: float = 0.0
    notas: str = ""


class LandscapeFile(BaseModel):
    schema_version: int = 1
    zonas: list[LandscapeZone] = Field(default_factory=list)


class IndexDistrictSummary(BaseModel):
    id: str
    nombre: str
    color: str
    trama: PatternType
    bbox: list[float]
    centroide: list[float]
    area_m2: float
    resumen: str
    mood_tension: int
    estado_narrativo: NarrativeState
    tags: list[str]
    edificios_count: int
    ruta: str


class IndexPoiSummary(BaseModel):
    id: str
    nombre: str
    tipo: PoiType
    x: float
    y: float
    distrito_id: str | None = None
    estado_narrativo: NarrativeState


class ProjectIndex(BaseModel):
    schema_version: int = 1
    nombre: str
    descripcion: str = ""
    actualizado_el: str
    coordenadas: CoordsConfig = Field(default_factory=CoordsConfig)
    movilidad: MobilityConfig = Field(default_factory=MobilityConfig)
    ambientacion: AtmosphereConfig = Field(default_factory=AtmosphereConfig)
    estadisticas: dict[str, int] = Field(default_factory=dict)
    distritos: list[IndexDistrictSummary] = Field(default_factory=list)
    hitos_clave: list[IndexPoiSummary] = Field(default_factory=list)
    rutas_modulos: dict[str, str] = Field(
        default_factory=lambda: {
            "caminos": "red_vial/caminos.json",
            "paisaje": "entorno/paisaje.json",
            "eventos": "narrativa/eventos.json",
            "arco_global": "narrativa/arco_global.md",
            "sellos": "catalogo_sellos.json",
            "metricas": "METRICAS_ESCALA.md",
            "export_png": "exports/mapa_actual.png",
        }
    )
