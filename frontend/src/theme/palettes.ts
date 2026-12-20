import type {
  AssetState,
  BackdropPreset,
  BuildingSkinKey,
  DistrictSkinKey,
  IconKey,
  LandscapeType,
  NarrativeState,
  PatternType,
  PoiType,
  RoadSkinKey,
  RoadType,
} from '../types/masterplan'

export const NEO_DISTRICT_COLORS = [
  '#E5A93C',
  '#FB923C',
  '#34D399',
  '#38BDF8',
  '#A78BFA',
  '#F43F5E',
  '#E879F9',
  '#94A3B8',
]

export const PATTERN_LABELS: Record<PatternType, string> = {
  solid: 'Sólido',
  diagonal: 'Diagonal ///',
  cross: 'Retícula ###',
  dots: 'Puntos ···',
  construction: 'Obra / Inacabado',
}

export const NARRATIVE_LABELS: Record<NarrativeState, string> = {
  vacia: 'Fase 1 (Inicial)',
  transicion: 'Fase 2 (Transición)',
  llena: 'Fase 3 (Avanzada)',
}

export const NARRATIVE_COLORS: Record<NarrativeState, string> = {
  vacia: '#60A5FA',
  transicion: '#E5A93C',
  llena: '#F43F5E',
}

export const TENSION_COLORS: Record<number, string> = {
  1: '#38BDF8',
  2: '#34D399',
  3: '#E5A93C',
  4: '#FB923C',
  5: '#F43F5E',
}

export const ASSET_STATE_COLORS: Record<AssetState, string> = {
  real_en_motor: '#34D399',
  en_curso: '#E5A93C',
  placeholder: '#64748B',
  libre: '#1E2430',
}

export const ASSET_STATE_LABELS: Record<AssetState, string> = {
  real_en_motor: 'Listo en motor',
  en_curso: 'En producción (3D)',
  placeholder: 'Blockout / Placeholder',
  libre: 'Espacio libre',
}

export const ROAD_TYPE_STYLES: Record<
  RoadType,
  { label: string; color: string; stroke: string; dash: number[] }
> = {
  bulevar_peatonal: {
    label: 'Bulevar peatonal',
    color: '#D4A553',
    stroke: '#0B0D11',
    dash: [],
  },
  paseo: {
    label: 'Paseo / Alameda',
    color: '#2EA87E',
    stroke: '#0B0D11',
    dash: [],
  },
  pasaje: {
    label: 'Pasaje / Galería',
    color: '#64748B',
    stroke: '#0B0D11',
    dash: [],
  },
  ruta_skate: {
    label: 'Vía rápida / Movilidad',
    color: '#38BDF8',
    stroke: '#0B0D11',
    dash: [10, 5],
  },
  acceso_servicio: {
    label: 'Acceso de servicio / Vehicular',
    color: '#EA7933',
    stroke: '#0B0D11',
    dash: [12, 6],
  },
}

export const POI_TYPE_COLORS: Record<PoiType, { label: string; color: string }> = {
  spawn: { label: 'Spawn / Inicio', color: '#F43F5E' },
  hito: { label: 'Hito arquitectónico', color: '#E5A93C' },
  mision: { label: 'Misión / Evento clave', color: '#A78BFA' },
  evento: { label: 'Evento narrativo', color: '#38BDF8' },
  vista: { label: 'Mirador / Línea de vista', color: '#34D399' },
  servicio: { label: 'Servicio / Técnico', color: '#FB923C' },
}

export const BACKDROP_PRESETS: Array<{ id: BackdropPreset; label: string }> = [
  { id: 'estepa_fria', label: 'Topográfico abierto' },
  { id: 'hormigon_brutalista', label: 'Hormigón arquitectónico' },
  { id: 'niebla_nocturna', label: 'Atmósfera nocturna' },
  { id: 'ninguno', label: 'Sin fondo (Lienzo limpio)' },
  { id: 'personalizado', label: 'Imagen personalizada...' },
]

export const ICON_CATALOG: Array<{ key: IconKey; label: string; accent: string }> = [
  { key: '', label: 'Automático', accent: '#647088' },
  { key: 'torre', label: 'Torre', accent: '#E5A93C' },
  { key: 'comercial', label: 'Comercial', accent: '#FB923C' },
  { key: 'residencial', label: 'Residencial', accent: '#A78BFA' },
  { key: 'parque', label: 'Parque / Plaza', accent: '#34D399' },
  { key: 'skate', label: 'Movilidad / Flujo', accent: '#38BDF8' },
  { key: 'narrativa', label: 'Evento / Hito', accent: '#F43F5E' },
]

export const BUILDING_SKINS: Array<{ key: BuildingSkinKey; label: string }> = [
  { key: '', label: 'Automático (según icono/tipo)' },
  { key: 'techo_torre', label: 'Techo Torre HVAC' },
  { key: 'techo_comercial', label: 'Techo Galería Lucernarios' },
  { key: 'techo_residencial', label: 'Techo Patio Interior' },
  { key: 'techo_plaza', label: 'Plaza Granito y Alcorques' },
  { key: 'techo_skate', label: 'Plataforma / Espacio Abierto' },
  { key: 'techo_servicio', label: 'Nave Industrial Chapa' },
  { key: 'none', label: 'Sin skin (color plano)' },
]

export const ROAD_SKINS: Array<{ key: RoadSkinKey; label: string }> = [
  { key: '', label: 'Automático (según tipología)' },
  { key: 'via_adoquin', label: 'Adoquín / Granito peatonal' },
  { key: 'via_skate', label: 'Hormigón liso (Vía rápida)' },
  { key: 'via_servicio', label: 'Asfalto oscuro servicio' },
  { key: 'none', label: 'Sin skin (color plano)' },
]

export const DISTRICT_SKINS: Array<{ key: DistrictSkinKey; label: string }> = [
  { key: '', label: 'Sin textura de superficie' },
  { key: 'techo_plaza', label: 'Granito urbano' },
  { key: 'estepa_fria', label: 'Suelo abierto / Terreno' },
  { key: 'hormigon_brutalista', label: 'Hormigón arquitectónico' },
  { key: 'techo_residencial', label: 'Trama patio / grava' },
]

export const LANDSCAPE_TYPE_STYLES: Record<
  LandscapeType,
  { label: string; color: string; stroke: string }
> = {
  area_verde: { label: 'Área verde / Arboleda', color: '#13261F', stroke: '#34D399' },
  agua: { label: 'Lámina de agua / Lago', color: '#0D2230', stroke: '#38BDF8' },
  fuente: { label: 'Fuente / Estanque', color: '#102C3D', stroke: '#7DD3FC' },
  plaza: { label: 'Plaza / Explanada', color: '#1B202A', stroke: '#94A3B8' },
  terreno_estepa: { label: 'Terreno natural / Explanada', color: '#191B21', stroke: '#64748B' },
}

export function getPatternLabel(key: PatternType, locale: 'es' | 'en'): string {
  if (locale === 'es') return PATTERN_LABELS[key]
  const en: Record<PatternType, string> = {
    solid: 'Solid',
    diagonal: 'Diagonal ///',
    cross: 'Grid ###',
    dots: 'Dots ···',
    construction: 'WIP / Unfinished',
  }
  return en[key]
}

export function getNarrativeLabel(key: NarrativeState, locale: 'es' | 'en'): string {
  if (locale === 'es') return NARRATIVE_LABELS[key]
  const en: Record<NarrativeState, string> = {
    vacia: 'Phase 1 (Initial)',
    transicion: 'Phase 2 (Transition)',
    llena: 'Phase 3 (Advanced)',
  }
  return en[key]
}

export function getAssetStateLabel(key: AssetState, locale: 'es' | 'en'): string {
  if (locale === 'es') return ASSET_STATE_LABELS[key]
  const en: Record<AssetState, string> = {
    real_en_motor: 'Ready in engine',
    en_curso: 'In production (3D)',
    placeholder: 'Blockout / Placeholder',
    libre: 'Open space',
  }
  return en[key]
}

export function getRoadTypeLabel(key: RoadType, locale: 'es' | 'en'): string {
  if (locale === 'es') return ROAD_TYPE_STYLES[key].label
  const en: Record<RoadType, string> = {
    bulevar_peatonal: 'Pedestrian Boulevard',
    paseo: 'Promenade / Walkway',
    pasaje: 'Passage / Alley',
    ruta_skate: 'Fast Lane / Mobility',
    acceso_servicio: 'Service / Vehicle Access',
  }
  return en[key]
}

export function getPoiTypeLabel(key: PoiType, locale: 'es' | 'en'): string {
  if (locale === 'es') return POI_TYPE_COLORS[key].label
  const en: Record<PoiType, string> = {
    spawn: 'Spawn / Start',
    hito: 'Architectural Landmark',
    mision: 'Mission / Key Event',
    evento: 'Narrative Event',
    vista: 'Viewpoint / Sightline',
    servicio: 'Service / Technical',
  }
  return en[key]
}

export function getLandscapeLabel(key: LandscapeType, locale: 'es' | 'en'): string {
  if (locale === 'es') return LANDSCAPE_TYPE_STYLES[key].label
  const en: Record<LandscapeType, string> = {
    area_verde: 'Green Area / Park',
    agua: 'Water Body / Lake',
    fuente: 'Fountain / Pond',
    plaza: 'Plaza / Esplanade',
    terreno_estepa: 'Natural Terrain',
  }
  return en[key]
}

export function getBackdropPresets(locale: 'es' | 'en'): Array<{ id: BackdropPreset; label: string }> {
  if (locale === 'es') return BACKDROP_PRESETS
  return [
    { id: 'estepa_fria', label: 'Open Topographic' },
    { id: 'hormigon_brutalista', label: 'Architectural Concrete' },
    { id: 'niebla_nocturna', label: 'Night Atmosphere' },
    { id: 'ninguno', label: 'None (Clean Canvas)' },
    { id: 'personalizado', label: 'Custom Image...' },
  ]
}

export function getIconCatalog(locale: 'es' | 'en'): Array<{ key: IconKey; label: string; accent: string }> {
  if (locale === 'es') return ICON_CATALOG
  return [
    { key: '', label: 'Auto', accent: '#647088' },
    { key: 'torre', label: 'Tower', accent: '#E5A93C' },
    { key: 'comercial', label: 'Commercial', accent: '#FB923C' },
    { key: 'residencial', label: 'Residential', accent: '#A78BFA' },
    { key: 'parque', label: 'Park / Plaza', accent: '#34D399' },
    { key: 'skate', label: 'Mobility / Flow', accent: '#38BDF8' },
    { key: 'narrativa', label: 'Event / POI', accent: '#F43F5E' },
  ]
}

export function getBuildingSkins(locale: 'es' | 'en'): Array<{ key: BuildingSkinKey; label: string }> {
  if (locale === 'es') return BUILDING_SKINS
  return [
    { key: '', label: 'Automatic (by icon/type)' },
    { key: 'techo_torre', label: 'Tower HVAC Roof' },
    { key: 'techo_comercial', label: 'Skylight Gallery Roof' },
    { key: 'techo_residencial', label: 'Courtyard Roof' },
    { key: 'techo_plaza', label: 'Granite Plaza Surface' },
    { key: 'techo_skate', label: 'Open Deck / Platform' },
    { key: 'techo_servicio', label: 'Industrial Metal Roof' },
    { key: 'none', label: 'No skin (flat color)' },
  ]
}

export function getRoadSkins(locale: 'es' | 'en'): Array<{ key: RoadSkinKey; label: string }> {
  if (locale === 'es') return ROAD_SKINS
  return [
    { key: '', label: 'Automatic (by typology)' },
    { key: 'via_adoquin', label: 'Cobblestone / Granite' },
    { key: 'via_skate', label: 'Smooth Concrete (Fast Lane)' },
    { key: 'via_servicio', label: 'Dark Service Asphalt' },
    { key: 'none', label: 'No skin (flat color)' },
  ]
}

export function getDistrictSkins(locale: 'es' | 'en'): Array<{ key: DistrictSkinKey; label: string }> {
  if (locale === 'es') return DISTRICT_SKINS
  return [
    { key: '', label: 'No surface texture' },
    { key: 'techo_plaza', label: 'Urban Granite' },
    { key: 'estepa_fria', label: 'Open Ground / Terrain' },
    { key: 'hormigon_brutalista', label: 'Architectural Concrete' },
    { key: 'techo_residencial', label: 'Courtyard / Gravel Pattern' },
  ]
}
