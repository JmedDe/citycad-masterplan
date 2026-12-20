import type {
  BuildingEntity,
  BuildingRect,
  CoordsConfig,
  DistrictBundle,
  MobilityConfig,
} from '../types/masterplan'
import { resolveCadPoints } from './cadOps'

export function isYUp(coords: CoordsConfig): boolean {
  return coords.sistema === 'blender_cad_y_up'
}

/**
 * Convierte coordenadas del mundo (metros) a espacio del canvas Konva (1 unidad = 1 m).
 * En blender_cad_y_up: +Y apunta hacia arriba (Norte), por lo que canvasY = -worldY.
 */
export function worldToCanvas(x: number, y: number, coords: CoordsConfig): [number, number] {
  return isYUp(coords) ? [x, -y] : [x, y]
}

export function canvasToWorld(cx: number, cy: number, coords: CoordsConfig): [number, number] {
  return isYUp(coords) ? [cx, -cy] : [cx, cy]
}

/**
 * Convierte coordenadas del mundo (m) a Unreal Engine (cm, +Y Sur).
 */
export function worldToUnreal(
  x: number,
  y: number,
  coords: CoordsConfig,
): { xCm: number; yCm: number } {
  const scale = coords.unreal_escala_cm || 100
  const xCm = Math.round(x * scale)
  const yCm = Math.round((isYUp(coords) ? -y : y) * scale)
  return { xCm, yCm }
}

export function snapValue(val: number, step: number): number {
  if (step <= 0) return Math.round(val * 100) / 100
  return Math.round(val / step) * step
}

export function snapPoint(
  x: number,
  y: number,
  step: number,
  enabled: boolean,
): [number, number] {
  if (!enabled || step <= 0) {
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100]
  }
  return [snapValue(x, step), snapValue(y, step)]
}

export function polylineLengthMeters(points: number[][]): number {
  if (points.length < 2) return 0
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0]
    const dy = points[i][1] - points[i - 1][1]
    total += Math.hypot(dx, dy)
  }
  return Math.round(total * 100) / 100
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s'
  const rounded = Math.round(seconds)
  if (rounded < 60) return `${rounded}s`
  const mins = Math.floor(rounded / 60)
  const secs = rounded % 60
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
}

export function computeTravelTimes(distanceMeters: number, mobility: MobilityConfig) {
  return {
    walk: formatDuration(distanceMeters / (mobility.caminata_ms || 1.4)),
    jog: formatDuration(distanceMeters / (mobility.trote_ms || 3.0)),
    skate: formatDuration(distanceMeters / (mobility.skate_ms || 5.5)),
  }
}

export function pointInPolygon(x: number, y: number, polygon: number[][]): boolean {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i][0]
    const yi = polygon[i][1]
    const xj = polygon[j][0]
    const yj = polygon[j][1]
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

export function polygonBBox(points: number[][]): [number, number, number, number] {
  if (points.length === 0) return [0, 0, 0, 0]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return [minX, minY, maxX, maxY]
}

export function polygonCentroid(points: number[][]): [number, number] {
  if (points.length === 0) return [0, 0]
  let sx = 0
  let sy = 0
  for (const [x, y] of points) {
    sx += x
    sy += y
  }
  return [
    Math.round((sx / points.length) * 100) / 100,
    Math.round((sy / points.length) * 100) / 100,
  ]
}

export function polygonAreaM2(points: number[][]): number {
  if (points.length < 3) return 0
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    sum += x1 * y2 - x2 * y1
  }
  return Math.round(Math.abs(sum) * 0.5 * 10) / 10
}

export function polygonPerimeterM(points: number[][]): number {
  if (points.length < 2) return 0
  let total = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    total += Math.hypot(x2 - x1, y2 - y1)
  }
  return Math.round(total * 100) / 100
}

export function measureAngleDeg(vertex: number[], p1: number[], p2: number[]): number {
  const v1x = p1[0] - vertex[0]
  const v1y = p1[1] - vertex[1]
  const v2x = p2[0] - vertex[0]
  const v2y = p2[1] - vertex[1]
  const m1 = Math.hypot(v1x, v1y)
  const m2 = Math.hypot(v2x, v2y)
  if (m1 < 1e-6 || m2 < 1e-6) return 0
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)))
  return Math.round(((Math.acos(cos) * 180) / Math.PI) * 10) / 10
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function getBuildingRectCorners(
  rect: BuildingRect,
  coords?: CoordsConfig,
): Array<[number, number]> {
  const yUp = coords ? isYUp(coords) : true
  const rad = (rect.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const localCanvas: Array<[number, number]> = [
    [0, 0],
    [rect.width, 0],
    [rect.width, rect.height],
    [0, rect.height],
  ]
  return localCanvas.map(([lx, ly]) => {
    const dxCanvas = lx * cos - ly * sin
    const dyCanvas = lx * sin + ly * cos
    const wx = rect.x + dxCanvas
    const wy = yUp ? rect.y - dyCanvas : rect.y + dyCanvas
    return [round2(wx), round2(wy)]
  })
}

export function createRegularPolygon(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  startAngleRad = 0,
): number[][] {
  const n = Math.max(3, Math.round(sides))
  const r = Math.max(1, radius)
  const pts: number[][] = []
  for (let i = 0; i < n; i++) {
    const ang = startAngleRad + (i * 2 * Math.PI) / n
    pts.push([round2(cx + r * Math.cos(ang)), round2(cy + r * Math.sin(ang))])
  }
  return pts
}

export function createCourtyardRectPolygons(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  wingWidthM: number,
): { outer: number[][]; hole: number[][] | null } {
  const minX = Math.min(x1, x2)
  const maxX = Math.max(x1, x2)
  const minY = Math.min(y1, y2)
  const maxY = Math.max(y1, y2)
  const width = maxX - minX
  const height = maxY - minY
  const outer: number[][] = [
    [round2(minX), round2(maxY)],
    [round2(maxX), round2(maxY)],
    [round2(maxX), round2(minY)],
    [round2(minX), round2(minY)],
  ]
  const wing = Math.max(2, Math.min(wingWidthM, Math.min(width, height) * 0.42))
  const innerW = width - wing * 2
  const innerH = height - wing * 2
  if (innerW < 2 || innerH < 2) {
    return { outer, hole: null }
  }
  const hole: number[][] = [
    [round2(minX + wing), round2(maxY - wing)],
    [round2(maxX - wing), round2(maxY - wing)],
    [round2(maxX - wing), round2(minY + wing)],
    [round2(minX + wing), round2(minY + wing)],
  ]
  return { outer, hole }
}

export function createRingPolygons(
  cx: number,
  cy: number,
  outerR: number,
  wingWidthM: number,
  sides: number,
): { outer: number[][]; hole: number[][] | null } {
  const outer = createRegularPolygon(cx, cy, outerR, sides)
  const wing = Math.max(2, Math.min(wingWidthM, outerR * 0.72))
  const innerR = outerR - wing
  const hole = innerR >= 2 ? createRegularPolygon(cx, cy, innerR, sides) : null
  return { outer, hole }
}

function distPointToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-8) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

export function insetPolygonForCourtyard(
  outer: number[][],
  ratio = 0.52,
): number[][] | null {
  if (outer.length < 3) return null
  const [cx, cy] = polygonCentroid(outer)
  const cand = outer.map(([x, y]) => [
    round2(cx + (x - cx) * ratio),
    round2(cy + (y - cy) * ratio),
  ])

  const allVertsInside = cand.every(([vx, vy]) => pointInPolygon(vx, vy, outer))
  const allMidsInside = cand.every((pt, i) => {
    const next = cand[(i + 1) % cand.length]
    return pointInPolygon((pt[0] + next[0]) / 2, (pt[1] + next[1]) / 2, outer)
  })
  if (allVertsInside && allMidsInside && polygonAreaM2(cand) >= 4) {
    return cand
  }

  // Fallback para polígonos cóncavos (L, U, irregulares): busca el punto interior más lejano al borde
  const [minX, minY, maxX, maxY] = polygonBBox(outer)
  const steps = 7
  let bestPt: [number, number] | null = null
  let bestDist = 0
  for (let ix = 1; ix < steps; ix++) {
    for (let iy = 1; iy < steps; iy++) {
      const px = minX + ((maxX - minX) * ix) / steps
      const py = minY + ((maxY - minY) * iy) / steps
      if (!pointInPolygon(px, py, outer)) continue
      let minD = Infinity
      for (let i = 0; i < outer.length; i++) {
        const a = outer[i]
        const b = outer[(i + 1) % outer.length]
        const d = distPointToSegment(px, py, a[0], a[1], b[0], b[1])
        if (d < minD) minD = d
      }
      if (minD > bestDist) {
        bestDist = minD
        bestPt = [px, py]
      }
    }
  }

  if (!bestPt || bestDist * 0.55 < 2) return null
  const half = round2(bestDist * 0.55)
  const [bx, by] = bestPt
  return [
    [round2(bx - half), round2(by + half)],
    [round2(bx + half), round2(by + half)],
    [round2(bx + half), round2(by - half)],
    [round2(bx - half), round2(by - half)],
  ]
}

export function translatePolygon(poly: number[][], dx: number, dy: number): number[][] {
  return poly.map(([x, y]) => [round2(x + dx), round2(y + dy)])
}

export function rotatePolygonAround(
  poly: number[][],
  cx: number,
  cy: number,
  deltaDeg: number,
): number[][] {
  const rad = (deltaDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return poly.map(([x, y]) => {
    const dx = x - cx
    const dy = y - cy
    return [round2(cx + dx * cos - dy * sin), round2(cy + dx * sin + dy * cos)]
  })
}

export function buildingAreaM2(b: BuildingEntity): number {
  if (b.rect) {
    return Math.round(b.rect.width * b.rect.height * 10) / 10
  }
  if (b.poligono && b.poligono.length >= 3) {
    const outerResolved = resolveCadPoints(b.poligono, b.cad_mod, true)
    const outerA = polygonAreaM2(outerResolved)
    const holesA = (b.huecos || []).reduce(
      (acc, h) => acc + polygonAreaM2(resolveCadPoints(h, b.cad_mod, true)),
      0,
    )
    return Math.max(0, Math.round((outerA - holesA) * 10) / 10)
  }
  return 0
}

export function buildingCentroid(
  b: BuildingEntity,
  coords?: CoordsConfig,
): [number, number] {
  if (b.rect) {
    return polygonCentroid(getBuildingRectCorners(b.rect, coords))
  }
  if (b.poligono && b.poligono.length > 0) {
    return polygonCentroid(b.poligono)
  }
  return [0, 0]
}

export function createEllipsePolygon(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sides = 32,
): number[][] {
  const minX = Math.min(x1, x2)
  const maxX = Math.max(x1, x2)
  const minY = Math.min(y1, y2)
  const maxY = Math.max(y1, y2)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const rx = Math.max(1, (maxX - minX) / 2)
  const ry = Math.max(1, (maxY - minY) / 2)
  const n = Math.max(8, Math.round(sides))
  const pts: number[][] = []
  for (let i = 0; i < n; i++) {
    const ang = (i * 2 * Math.PI) / n
    pts.push([round2(cx + rx * Math.cos(ang)), round2(cy + ry * Math.sin(ang))])
  }
  return pts
}

export function buildingToCadPayload(
  b: BuildingEntity,
  coords?: CoordsConfig,
): { outer: number[][]; holes: number[][][] } {
  if (b.rect) {
    return { outer: getBuildingRectCorners(b.rect, coords), holes: [] }
  }
  return {
    outer: b.poligono
      ? resolveCadPoints(b.poligono, b.cad_mod, true).map(([x, y]) => [x, y])
      : [],
    holes: (b.huecos || []).map((h) =>
      resolveCadPoints(h, b.cad_mod, true).map(([x, y]) => [x, y]),
    ),
  }
}

export function buildingBBox(
  b: BuildingEntity,
  coords?: CoordsConfig,
): [number, number, number, number] {
  if (b.rect) {
    return polygonBBox(getBuildingRectCorners(b.rect, coords))
  }
  if (b.poligono && b.poligono.length > 0) {
    return polygonBBox(b.poligono)
  }
  return [0, 0, 0, 0]
}

export interface DistrictHierarchy {
  parentById: Record<string, string | null>
  childrenById: Record<string, string[]>
  depthById: Record<string, number>
  areaById: Record<string, number>
  orderedIds: string[]
  getOverlappingDistrictChain: (
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ) => DistrictBundle[]
}

/**
 * Calcula la jerarquía automática de distritos anidados según contención real
 * (centroide dentro de otro distrito de mayor área) y ordena de mayor a menor jerarquía.
 */
export function computeDistrictHierarchy(districts: DistrictBundle[]): DistrictHierarchy {
  const areaById: Record<string, number> = {}
  const centroidById: Record<string, [number, number]> = {}
  const bboxById: Record<string, [number, number, number, number]> = {}
  const byId: Record<string, DistrictBundle> = {}

  for (const d of districts) {
    byId[d.meta.id] = d
    const poly = d.geometry.poligono
    if (poly.length >= 3) {
      areaById[d.meta.id] = polygonAreaM2(poly)
      centroidById[d.meta.id] = polygonCentroid(poly)
      bboxById[d.meta.id] = polygonBBox(poly)
    } else {
      areaById[d.meta.id] = 0
      centroidById[d.meta.id] = [0, 0]
      bboxById[d.meta.id] = [0, 0, 0, 0]
    }
  }

  const parentById: Record<string, string | null> = {}
  const childrenById: Record<string, string[]> = {}
  for (const d of districts) {
    parentById[d.meta.id] = null
    childrenById[d.meta.id] = []
  }

  for (const child of districts) {
    const cId = child.meta.id
    if (child.geometry.poligono.length < 3) continue
    const [cx, cy] = centroidById[cId]
    const cArea = areaById[cId]
    let bestParentId: string | null = null
    let bestParentArea = Infinity

    for (const parent of districts) {
      const pId = parent.meta.id
      if (pId === cId || parent.geometry.poligono.length < 3) continue
      const pArea = areaById[pId]
      if (pArea <= cArea * 1.02) continue
      if (pArea < bestParentArea && pointInPolygon(cx, cy, parent.geometry.poligono)) {
        bestParentId = pId
        bestParentArea = pArea
      }
    }
    parentById[cId] = bestParentId
    if (bestParentId) {
      childrenById[bestParentId].push(cId)
    }
  }

  // Ordenar hermanos por área descendente
  for (const id of Object.keys(childrenById)) {
    childrenById[id].sort((a, b) => (areaById[b] ?? 0) - (areaById[a] ?? 0))
  }

  const depthById: Record<string, number> = {}
  const resolveDepth = (id: string, visited = new Set<string>()): number => {
    if (depthById[id] !== undefined) return depthById[id]
    if (visited.has(id)) return 0
    visited.add(id)
    const p = parentById[id]
    const d = p ? resolveDepth(p, visited) + 1 : 0
    depthById[id] = d
    return d
  }
  for (const d of districts) {
    resolveDepth(d.meta.id)
  }

  const roots = districts
    .filter((d) => !parentById[d.meta.id])
    .map((d) => d.meta.id)
    .sort((a, b) => (areaById[b] ?? 0) - (areaById[a] ?? 0))

  const orderedIds: string[] = []
  const visitedOrder = new Set<string>()
  const walk = (id: string) => {
    if (visitedOrder.has(id)) return
    visitedOrder.add(id)
    orderedIds.push(id)
    for (const cid of childrenById[id] ?? []) {
      walk(cid)
    }
  }
  for (const rid of roots) walk(rid)
  for (const d of districts) walk(d.meta.id)

  const getOverlappingDistrictChain = (
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ): DistrictBundle[] => {
    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2
    const corners: Array<[number, number]> = [
      [minX, minY],
      [maxX, minY],
      [maxX, maxY],
      [minX, maxY],
      [midX, midY],
    ]
    const matched: DistrictBundle[] = []
    for (const d of districts) {
      const poly = d.geometry.poligono
      if (poly.length < 3) continue
      const [bx1, by1, bx2, by2] = bboxById[d.meta.id]
      if (bx2 < minX || bx1 > maxX || by2 < minY || by1 > maxY) continue
      const containsBoxPoint = corners.some(([px, py]) => pointInPolygon(px, py, poly))
      const containsDistrictVertex = poly.some(
        ([px, py]) => px >= minX && px <= maxX && py >= minY && py <= maxY,
      )
      if (containsBoxPoint || containsDistrictVertex) {
        matched.push(d)
      }
    }
    matched.sort((a, b) => {
      const da = depthById[a.meta.id] ?? 0
      const db = depthById[b.meta.id] ?? 0
      if (da !== db) return da - db
      return (areaById[b.meta.id] ?? 0) - (areaById[a.meta.id] ?? 0)
    })
    return matched
  }

  return {
    parentById,
    childrenById,
    depthById,
    areaById,
    orderedIds,
    getOverlappingDistrictChain,
  }
}
