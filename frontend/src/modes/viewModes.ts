import type {
  BuildingEntity,
  DistrictMeta,
  IconKey,
  PatternType,
  PoiEntity,
  RoadEntity,
  ViewMode,
} from '../types/masterplan'
import {
  ASSET_STATE_COLORS,
  NARRATIVE_COLORS,
  ROAD_TYPE_STYLES,
  TENSION_COLORS,
} from '../theme/palettes'

export const VIEW_MODES: Array<{ id: ViewMode; label: string; hint: string }> = [
  {
    id: 'atmosferico',
    label: 'Atmosférico',
    hint: 'Fondo 2D, iconos arquitectónicos y acabados temáticos',
  },
  { id: 'zonificacion', label: 'Zonificación', hint: 'Color semántico y tramas por distrito' },
  { id: 'tension', label: 'Tensión', hint: 'Mapa de intensidad psicológica (T1–T5)' },
  { id: 'narrativo', label: 'Fases', hint: 'Progresión temporal o narrativa por fases' },
  { id: 'alturas', label: 'Alturas', hint: 'Elevación y sombra dura proporcional' },
  { id: 'movilidad', label: 'Movilidad', hint: 'Red peatonal, movilidad rápida y accesos de servicio' },
  { id: 'activos', label: 'Activos', hint: 'Estado de producción de activos (listo vs placeholder)' },
]

export function getViewModes(locale: 'es' | 'en'): Array<{ id: ViewMode; label: string; hint: string }> {
  if (locale === 'es') return VIEW_MODES
  return [
    { id: 'atmosferico', label: 'Atmospheric', hint: '2D backdrop, architectural icons, and procedural finishes' },
    { id: 'zonificacion', label: 'Zoning', hint: 'Semantic colors and hatches per district' },
    { id: 'tension', label: 'Tension', hint: 'Mood intensity map (T1–T5)' },
    { id: 'narrativo', label: 'Phases', hint: 'Temporal or narrative phase progression' },
    { id: 'alturas', label: 'Heights', hint: 'Elevation and proportional hard shadow' },
    { id: 'movilidad', label: 'Mobility', hint: 'Pedestrian network, fast lanes, and service access' },
    { id: 'activos', label: 'Assets', hint: 'Production asset status (ready vs placeholder)' },
  ]
}

export function resolveBuildingIconKey(b: BuildingEntity): Exclude<IconKey, ''> | null {
  if (b.icono) return b.icono
  const t = (b.tipo || '').toLowerCase()
  const n = (b.nombre || '').toLowerCase()
  if (t.includes('torre') || b.altura_m >= 60) return 'torre'
  if (t.includes('comercial') || n.includes('comercial') || t.includes('servicio'))
    return 'comercial'
  if (t.includes('residencial') || t.includes('infraestructura') || n.includes('villa'))
    return 'residencial'
  if (t.includes('plaza') || t.includes('parque')) return 'parque'
  if (n.includes('skate') || t.includes('equipamiento')) return 'skate'
  return null
}

export function resolvePoiIconKey(p: PoiEntity): Exclude<IconKey, ''> {
  if (p.icono) return p.icono
  if (p.tipo === 'spawn' || p.tipo === 'evento' || p.tipo === 'mision') return 'narrativa'
  if (p.tipo === 'vista') return 'parque'
  if (p.tipo === 'servicio') return 'comercial'
  return 'torre'
}

export function getDistrictVisualStyle(
  meta: DistrictMeta,
  mode: ViewMode,
): { color: string; stroke: string; pattern: PatternType; alpha: number; strokeWidth: number } {
  switch (mode) {
    case 'atmosferico':
      return {
        color: meta.color,
        stroke: meta.color,
        pattern: meta.trama === 'solid' ? 'solid' : meta.trama,
        alpha: 0.14,
        strokeWidth: 2,
      }
    case 'tension':
      return {
        color: TENSION_COLORS[meta.mood_tension] || '#E5A93C',
        stroke: TENSION_COLORS[meta.mood_tension] || '#E5A93C',
        pattern: 'solid',
        alpha: 0.28,
        strokeWidth: 2.5,
      }
    case 'narrativo':
      return {
        color: NARRATIVE_COLORS[meta.estado_narrativo],
        stroke: NARRATIVE_COLORS[meta.estado_narrativo],
        pattern: meta.estado_narrativo === 'transicion' ? 'diagonal' : 'solid',
        alpha: 0.26,
        strokeWidth: 2.5,
      }
    case 'alturas':
      return {
        color: '#2A3242',
        stroke: '#64748B',
        pattern: 'solid',
        alpha: 0.25,
        strokeWidth: 1.5,
      }
    case 'movilidad':
      return {
        color: '#1E2430',
        stroke: '#3B465C',
        pattern: 'solid',
        alpha: 0.25,
        strokeWidth: 1.2,
      }
    case 'activos':
      return {
        color: '#1E2430',
        stroke: '#475569',
        pattern: 'solid',
        alpha: 0.28,
        strokeWidth: 1.6,
      }
    case 'zonificacion':
    default:
      return {
        color: meta.color,
        stroke: meta.color,
        pattern: meta.trama,
        alpha: 0.24,
        strokeWidth: 2.4,
      }
  }
}

export function heightToColor(alturaM: number): string {
  if (alturaM >= 120) return '#F43F5E'
  if (alturaM >= 45) return '#FB923C'
  if (alturaM >= 18) return '#E5A93C'
  if (alturaM >= 8) return '#38BDF8'
  return '#34D399'
}

function computeWorldShadowOffset(alturaM: number, maxShadow = 10): number {
  if (alturaM <= 1.5) return 0
  return Math.min(maxShadow, Math.max(1.2, Math.round(alturaM * 0.055 * 10) / 10))
}

export function getBuildingVisualStyle(
  b: BuildingEntity,
  districtMeta: DistrictMeta,
  mode: ViewMode,
): {
  fill: string
  stroke: string
  dash: number[]
  shadowOffset: number
  opacity: number
  labelSuffix: string
} {
  if (mode === 'atmosferico') {
    const key = resolveBuildingIconKey(b)
    const paletteByIcon: Record<string, { fill: string; stroke: string }> = {
      torre: { fill: '#222836', stroke: '#E5A93C' },
      comercial: { fill: '#232024', stroke: '#FB923C' },
      residencial: { fill: '#1F1E2C', stroke: '#A78BFA' },
      parque: { fill: '#152522', stroke: '#34D399' },
      skate: { fill: '#13242E', stroke: '#38BDF8' },
      narrativa: { fill: '#291720', stroke: '#F43F5E' },
    }
    const chosen = (key && paletteByIcon[key]) || {
      fill: b.color ? '#1C222D' : '#1E2430',
      stroke: b.color || districtMeta.color || '#94A3B8',
    }
    return {
      fill: chosen.fill,
      stroke: chosen.stroke,
      dash: b.estado_activo === 'libre' ? [6, 4] : [],
      shadowOffset: computeWorldShadowOffset(b.altura_m, 10),
      opacity: 0.96,
      labelSuffix: b.altura_m > 0 ? `${Math.round(b.altura_m)}m` : '',
    }
  }

  if (mode === 'alturas') {
    return {
      fill: heightToColor(b.altura_m),
      stroke: '#0B0D11',
      dash: [],
      shadowOffset: computeWorldShadowOffset(b.altura_m, 10),
      opacity: 0.96,
      labelSuffix: `${Math.round(b.altura_m)}m`,
    }
  }

  if (mode === 'tension') {
    const t = b.mood_tension ?? districtMeta.mood_tension
    return {
      fill: TENSION_COLORS[t] || '#E5A93C',
      stroke: '#0B0D11',
      dash: [],
      shadowOffset: computeWorldShadowOffset(b.altura_m, 6),
      opacity: 0.92,
      labelSuffix: `T${t}`,
    }
  }

  if (mode === 'narrativo') {
    const st = b.estado_narrativo ?? districtMeta.estado_narrativo
    return {
      fill: NARRATIVE_COLORS[st],
      stroke: '#0B0D11',
      dash: st === 'transicion' ? [6, 4] : [],
      shadowOffset: computeWorldShadowOffset(b.altura_m, 6),
      opacity: 0.92,
      labelSuffix: st.toUpperCase(),
    }
  }

  if (mode === 'activos') {
    return {
      fill: ASSET_STATE_COLORS[b.estado_activo],
      stroke: '#0B0D11',
      dash: b.estado_activo === 'libre' ? [6, 4] : [],
      shadowOffset: computeWorldShadowOffset(b.altura_m, 6),
      opacity: 0.96,
      labelSuffix: b.blueprint || b.estado_activo,
    }
  }

  if (mode === 'movilidad') {
    return {
      fill: '#181C24',
      stroke: '#334155',
      dash: [],
      shadowOffset: 0,
      opacity: 0.55,
      labelSuffix: '',
    }
  }

  // Zonificación
  return {
    fill: b.color || '#252D3D',
    stroke: '#EDF0F5',
    dash: b.estado_activo === 'libre' ? [6, 4] : [],
    shadowOffset: computeWorldShadowOffset(b.altura_m, 6),
    opacity: 0.94,
    labelSuffix: b.altura_m > 0 ? `${Math.round(b.altura_m)}m` : '',
  }
}

export function getRoadVisualStyle(road: RoadEntity, mode: ViewMode) {
  const base = ROAD_TYPE_STYLES[road.tipo]
  if (mode === 'movilidad') {
    return {
      color: base.color,
      stroke: '#0B0D11',
      dash: base.dash,
      opacity: 1,
      widthBoost: 1.12,
    }
  }
  if (mode === 'narrativo') {
    return {
      color: NARRATIVE_COLORS[road.estado_narrativo],
      stroke: '#0B0D11',
      dash: base.dash,
      opacity: 0.9,
      widthBoost: 1.0,
    }
  }
  if (mode === 'atmosferico') {
    return {
      color: road.tipo === 'ruta_skate' ? '#2684B0' : road.tipo === 'acceso_servicio' ? '#B95E26' : '#353E50',
      stroke: '#0B0D11',
      dash: base.dash,
      opacity: 0.92,
      widthBoost: 1.0,
    }
  }
  return {
    color: base.color,
    stroke: base.stroke,
    dash: base.dash,
    opacity: 0.85,
    widthBoost: 1.0,
  }
}
