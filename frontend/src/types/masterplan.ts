export type PatternType = 'solid' | 'diagonal' | 'cross' | 'dots' | 'construction'
export type NarrativeState = 'vacia' | 'transicion' | 'llena'
export type AssetState = 'real_en_motor' | 'en_curso' | 'placeholder' | 'libre'
export type RoadType =
  | 'bulevar_peatonal'
  | 'paseo'
  | 'pasaje'
  | 'ruta_skate'
  | 'acceso_servicio'
export type PoiType = 'hito' | 'mision' | 'evento' | 'spawn' | 'vista' | 'servicio'
export type LandscapeType =
  | 'area_verde'
  | 'agua'
  | 'fuente'
  | 'plaza'
  | 'terreno_estepa'
export type RulerMode = 'distance' | 'area' | 'angle' | 'radius'
export type BuildingShape = 'rect' | 'poligono' | 'circulo' | 'elipse' | 'patio' | 'anillo'
export type BuildingDrawMode = 'rect' | 'polygon' | 'circle' | 'ellipse' | 'courtyard' | 'ring'
export type AreaDrawMode = 'polygon' | 'rect' | 'circle' | 'ellipse'
export type CadCurveModType = 'none' | 'fillet' | 'chamfer' | 'smooth'

export interface CadCurveModifier {
  tipo: CadCurveModType
  valor: number
}

export interface BuildingRef {
  districtId: string
  id: string
}

export interface CadPolygonPayload {
  outer: number[][]
  holes?: number[][][]
}
export type BackdropPreset =
  | 'ninguno'
  | 'estepa_fria'
  | 'hormigon_brutalista'
  | 'niebla_nocturna'
  | 'personalizado'
export type IconKey =
  | ''
  | 'torre'
  | 'comercial'
  | 'residencial'
  | 'parque'
  | 'skate'
  | 'narrativa'

export type BuildingSkinKey =
  | ''
  | 'none'
  | 'techo_torre'
  | 'techo_comercial'
  | 'techo_residencial'
  | 'techo_plaza'
  | 'techo_skate'
  | 'techo_servicio'

export type SkinMode = 'auto' | 'estirar' | 'mosaico'

export type RoadSkinKey =
  | ''
  | 'none'
  | 'via_adoquin'
  | 'via_skate'
  | 'via_servicio'

export type DistrictSkinKey =
  | ''
  | 'techo_plaza'
  | 'estepa_fria'
  | 'hormigon_brutalista'
  | 'techo_residencial'

export type LayersTab = 'layers' | 'tree' | 'backdrop'

export type ViewMode =
  | 'atmosferico'
  | 'zonificacion'
  | 'tension'
  | 'narrativo'
  | 'alturas'
  | 'movilidad'
  | 'activos'

export type EditorTool =
  | 'select'
  | 'pan'
  | 'district'
  | 'building'
  | 'stamp'
  | 'road'
  | 'landscape'
  | 'poi'
  | 'ruler'

export interface BoundsMeters {
  min_x: number
  max_x: number
  min_y: number
  max_y: number
}

export interface MobilityConfig {
  caminata_ms: number
  trote_ms: number
  skate_ms: number
}

export interface AtmosphereConfig {
  fondo_preset: BackdropPreset
  fondo_opacidad: number
  fondo_ruta_personalizada: string
}

export interface CoordsConfig {
  unidades: 'm'
  sistema: 'blender_cad_y_up' | 'unreal_y_down'
  unreal_escala_cm: number
  origen_m: [number, number]
  limites_m: BoundsMeters
}

export interface DistrictMeta {
  id: string
  nombre: string
  color: string
  trama: PatternType
  resumen: string
  descripcion: string
  mood_tension: number
  estado_narrativo: NarrativeState
  cota_base_m: number
  tags: string[]
  activos_vinculados: string[]
  skin?: DistrictSkinKey
  bbox: number[]
  centroide: number[]
  area_m2: number
}

export interface BuildingRect {
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export interface BuildingEntity {
  id: string
  nombre: string
  tipo: string
  forma?: BuildingShape
  rect: BuildingRect | null
  poligono: number[][] | null
  huecos?: number[][][]
  cad_mod?: CadCurveModifier | null
  altura_m: number
  cota_base_m: number
  color: string | null
  estado_activo: AssetState
  asset_ref: string
  blueprint: string
  stamp_id: string | null
  mood_tension: number | null
  estado_narrativo: NarrativeState | null
  icono: IconKey
  skin?: BuildingSkinKey
  skin_modo?: SkinMode
  notas: string
}

export interface ParcelEntity {
  id: string
  nombre: string
  poligono: number[][]
  uso: string
  notas: string
}

export interface DistrictGeometry {
  schema_version: number
  distrito_id: string
  poligono: number[][]
  cad_mod?: CadCurveModifier | null
  parcelas: ParcelEntity[]
  edificios: BuildingEntity[]
}

export interface DistrictBundle {
  meta: DistrictMeta
  geometry: DistrictGeometry
  notes: string
}

export interface RoadEntity {
  id: string
  nombre: string
  tipo: RoadType
  puntos: number[][]
  cerrado?: boolean
  cad_mod?: CadCurveModifier | null
  ancho_m: number
  skate_apto: boolean
  cota_m: number
  estado_narrativo: NarrativeState
  skin?: RoadSkinKey
  notas: string
}

export interface RoadsFile {
  schema_version: number
  caminos: RoadEntity[]
}

export interface PoiEntity {
  id: string
  nombre: string
  tipo: PoiType
  x: number
  y: number
  cota_m: number
  distrito_id: string | null
  mood_tension: number
  estado_narrativo: NarrativeState
  descripcion: string
  notas: string
  asset_ref: string
  icono: IconKey
}

export interface SightlineEntity {
  id: string
  nombre: string
  desde_poi_id: string | null
  origen: number[]
  objetivo: number[]
  angulo_grados: number
  notas: string
}

export interface EventsFile {
  schema_version: number
  pois: PoiEntity[]
  sightlines: SightlineEntity[]
}

export type CadImportTarget =
  | 'overlay_only'
  | 'district'
  | 'building'
  | 'landscape'
  | 'road'
  | 'ignore'

export interface BuildingStamp {
  id: string
  nombre: string
  categoria: string
  ancho_m: number
  largo_m: number
  altura_m: number
  forma: BuildingShape
  poligono_local?: number[][]
  cad_mod?: CadCurveModifier | null
  hueco_ratio?: number
  color?: string | null
  asset_ref: string
  asset_state: AssetState
  tags: string[]
  notas: string
}

export interface StampsFile {
  schema_version: number
  sellos: BuildingStamp[]
}

export interface CadOverlayItem {
  id: string
  puntos: number[][]
  closed: boolean
  kind: string
}

export interface CadOverlayLayer {
  name: string
  color: string
  visible: boolean
  opacity: number
  target: string
  items: CadOverlayItem[]
}

export interface CadOverlayFile {
  schema_version: number
  source_file: string
  dxf_version: string
  bbox: number[]
  layers: CadOverlayLayer[]
}

export interface DxfAuditLayer {
  name: string
  color: string
  entity_count: number
  closed_count: number
  open_count: number
  entity_types: Record<string, number>
  skipped_types: Record<string, number>
  bbox: number[]
  span_w_m: number
  span_h_m: number
  suggested_target: CadImportTarget
  reason: string
  preview_items: Array<{ puntos: number[][]; closed: boolean }>
}

export interface DxfAuditResult {
  source_path: string
  resolved_dxf_path: string
  file_name: string
  dxf_version: string
  total_entities: number
  global_bbox: number[]
  layers: DxfAuditLayer[]
}

export interface LandscapeZone {
  id: string
  nombre: string
  tipo: LandscapeType
  poligono: number[][]
  cad_mod?: CadCurveModifier | null
  cota_m: number
  color?: string | null
  densidad_arboles: number
  area_m2: number
  notas: string
}

export interface LandscapeFile {
  schema_version: number
  zonas: LandscapeZone[]
}

export interface ProjectIndex {
  schema_version: number
  nombre: string
  descripcion: string
  actualizado_el: string
  coordenadas: CoordsConfig
  movilidad: MobilityConfig
  ambientacion?: AtmosphereConfig
  estadisticas: Record<string, number>
  distritos: Array<{
    id: string
    nombre: string
    color: string
    trama: PatternType
    bbox: number[]
    centroide: number[]
    area_m2: number
    resumen: string
    mood_tension: number
    estado_narrativo: NarrativeState
    tags: string[]
    edificios_count: number
    ruta: string
  }>
  hitos_clave: Array<{
    id: string
    nombre: string
    tipo: PoiType
    x: number
    y: number
    distrito_id: string | null
    estado_narrativo: NarrativeState
  }>
  rutas_modulos: Record<string, string>
}

export interface LoadedProject {
  project_path: string
  index: ProjectIndex
  districts: DistrictBundle[]
  roads: RoadsFile
  landscape?: LandscapeFile
  events: EventsFile
  narrative_arc: string
  stamps: StampsFile
  cad_overlay?: CadOverlayFile
}

export interface RecentProject {
  path: string
  name: string
  last_opened: string
  exists: boolean
}

export interface AppInfo {
  app_name: string
  version: string
  recent_projects: RecentProject[]
  default_demo_root: string
}

export type SelectedEntity =
  | { kind: 'district'; id: string }
  | { kind: 'building'; id: string; districtId: string }
  | { kind: 'road'; id: string }
  | { kind: 'landscape'; id: string }
  | { kind: 'poi'; id: string }
  | null

export interface LayerVisibility {
  backdrop: boolean
  cadOverlay: boolean
  grid: boolean
  districts: boolean
  landscape: boolean
  buildings: boolean
  roads: boolean
  pois: boolean
  labels: boolean
}

export interface LayerLock {
  districts: boolean
  landscape: boolean
  buildings: boolean
  roads: boolean
  pois: boolean
}

export interface SnapOptions {
  grid: boolean
  vertex: boolean
  midpoint: boolean
  center: boolean
  geoCenter: boolean
  node: boolean
  quadrant: boolean
  intersection: boolean
  extension: boolean
  perpendicular: boolean
  tangent: boolean
  edge: boolean
  apparentIntersection: boolean
  parallel: boolean
}

export type SnapKind =
  | 'vertex'
  | 'midpoint'
  | 'center'
  | 'geo_center'
  | 'node'
  | 'quadrant'
  | 'intersection'
  | 'extension'
  | 'perpendicular'
  | 'tangent'
  | 'edge'
  | 'apparent_intersection'
  | 'parallel'
  | 'tracking'
  | 'grid'
  | 'none'

export interface SnapResult {
  point: [number, number]
  kind: SnapKind
  guideLine?: [[number, number], [number, number]]
  guideLine2?: [[number, number], [number, number]]
}

export interface ProjectVersionMeta {
  id: string
  nombre: string
  nota: string
  creado_en: string
  stats: {
    distritos: number
    edificios: number
    caminos: number
    paisaje: number
    pois: number
  }
}

export interface ExportFormatResult {
  path: string
  format: 'dxf' | 'svg' | 'geojson'
  size_bytes: number
  counts: Record<string, number>
}

export type SaveModalTab = 'save' | 'versions' | 'export'
