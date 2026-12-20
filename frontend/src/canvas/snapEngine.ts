import type {
  DistrictBundle,
  EventsFile,
  LandscapeFile,
  RoadsFile,
  SnapOptions,
  SnapResult,
} from '../types/masterplan'
import { resolveCadPoints } from './cadOps'
import {
  buildingCentroid,
  getBuildingRectCorners,
  polygonBBox,
  polygonCentroid,
  snapValue,
} from './coords'

export interface SnapSegment {
  a: [number, number]
  b: [number, number]
}

export interface SnapCircle {
  center: [number, number]
  rx: number
  ry: number
}

export interface SnapGeometryCache {
  vertices: Array<[number, number]>
  nodes: Array<[number, number]>
  segments: SnapSegment[]
  circles: SnapCircle[]
  geoCenters: Array<[number, number]>
  quadrants: Array<[number, number]>
}

export interface SnapExcludeTarget {
  kind: 'district' | 'road' | 'landscape' | 'building' | 'poi'
  id: string
  vertexIndex?: number
  holeIndex?: number
}

export interface SnapContext {
  anchor?: [number, number] | null
  trackingPoints?: Array<[number, number]>
  trackingEnabled?: boolean
  parallelRefSeg?: SnapSegment | null
}

function r2(n: number): number {
  return Math.round(n * 100) / 100
}

export function collectSnapGeometry(
  districts: DistrictBundle[],
  landscape: LandscapeFile,
  roads: RoadsFile,
  events: EventsFile,
  exclude?: SnapExcludeTarget | null,
): SnapGeometryCache {
  const vertices: Array<[number, number]> = []
  const nodes: Array<[number, number]> = []
  const segments: SnapSegment[] = []
  const circles: SnapCircle[] = []
  const geoCenters: Array<[number, number]> = []
  const quadrants: Array<[number, number]> = []

  for (const d of districts) {
    const poly = d.geometry.poligono
    const isExcludedEntity = exclude?.kind === 'district' && exclude.id === d.meta.id
    const hasMod = Boolean(d.geometry.cad_mod && d.geometry.cad_mod.tipo !== 'none')
    if (poly.length >= 3 && !isExcludedEntity) {
      const [gcx, gcy] = polygonCentroid(poly)
      geoCenters.push([r2(gcx), r2(gcy)])
    }
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      if (!isExcludedEntity || exclude.vertexIndex !== i) {
        vertices.push([p[0], p[1]])
      }
      if (!hasMod) {
        const next = poly[(i + 1) % poly.length]
        if (
          poly.length >= 2 &&
          !(
            isExcludedEntity &&
            (exclude.vertexIndex === i || exclude.vertexIndex === (i + 1) % poly.length)
          )
        ) {
          segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
        }
      }
    }
    if (hasMod && !isExcludedEntity && poly.length >= 3) {
      const resolved = resolveCadPoints(poly, d.geometry.cad_mod, true)
      for (let i = 0; i < resolved.length; i++) {
        const p = resolved[i]
        const next = resolved[(i + 1) % resolved.length]
        segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
      }
    }

    for (const b of d.geometry.edificios) {
      const isExcludedBuilding = exclude?.kind === 'building' && exclude.id === b.id
      if (isExcludedBuilding && exclude?.vertexIndex === undefined) continue

      if (!isExcludedBuilding) {
        const [bcx, bcy] = buildingCentroid(b)
        const cPt: [number, number] = [r2(bcx), r2(bcy)]
        geoCenters.push(cPt)

        if (
          (b.forma === 'circulo' || b.forma === 'elipse' || b.forma === 'anillo') &&
          b.poligono &&
          b.poligono.length >= 3
        ) {
          const [minX, minY, maxX, maxY] = polygonBBox(b.poligono)
          const rx = Math.max(0.5, (maxX - minX) * 0.5)
          const ry = Math.max(0.5, (maxY - minY) * 0.5)
          circles.push({ center: cPt, rx, ry })
          quadrants.push(
            [r2(bcx + rx), r2(bcy)],
            [r2(bcx - rx), r2(bcy)],
            [r2(bcx), r2(bcy + ry)],
            [r2(bcx), r2(bcy - ry)],
          )
        }
      }

      if (b.rect) {
        if (isExcludedBuilding) continue
        const corners = getBuildingRectCorners(b.rect)
        for (let i = 0; i < corners.length; i++) {
          vertices.push(corners[i])
          segments.push({ a: corners[i], b: corners[(i + 1) % corners.length] })
        }
      } else if (b.poligono && b.poligono.length >= 3) {
        const poly = b.poligono
        const excludingOuter = isExcludedBuilding && exclude?.holeIndex === undefined
        const bHasMod = Boolean(b.cad_mod && b.cad_mod.tipo !== 'none')
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i]
          if (!excludingOuter || exclude?.vertexIndex !== i) {
            vertices.push([p[0], p[1]])
          }
          if (!bHasMod) {
            const next = poly[(i + 1) % poly.length]
            if (
              !(
                excludingOuter &&
                (exclude?.vertexIndex === i || exclude?.vertexIndex === (i + 1) % poly.length)
              )
            ) {
              segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
            }
          }
        }
        if (bHasMod && !excludingOuter) {
          const resolvedOuter = resolveCadPoints(poly, b.cad_mod, true)
          for (let i = 0; i < resolvedOuter.length; i++) {
            const p = resolvedOuter[i]
            const next = resolvedOuter[(i + 1) % resolvedOuter.length]
            segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
          }
        }
        const huecos = b.huecos || []
        for (let hIdx = 0; hIdx < huecos.length; hIdx++) {
          const hole = huecos[hIdx]
          if (hole.length < 3) continue
          const excludingHole = isExcludedBuilding && exclude?.holeIndex === hIdx
          for (let i = 0; i < hole.length; i++) {
            const p = hole[i]
            if (!excludingHole || exclude?.vertexIndex !== i) {
              vertices.push([p[0], p[1]])
            }
            if (!bHasMod) {
              const next = hole[(i + 1) % hole.length]
              if (
                !(
                  excludingHole &&
                  (exclude?.vertexIndex === i || exclude?.vertexIndex === (i + 1) % hole.length)
                )
              ) {
                segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
              }
            }
          }
          if (bHasMod && !excludingHole) {
            const resolvedHole = resolveCadPoints(hole, b.cad_mod, true)
            for (let i = 0; i < resolvedHole.length; i++) {
              const p = resolvedHole[i]
              const next = resolvedHole[(i + 1) % resolvedHole.length]
              segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
            }
          }
        }
      }
    }
  }

  for (const z of landscape.zonas) {
    const poly = z.poligono
    const isExcludedEntity = exclude?.kind === 'landscape' && exclude.id === z.id
    const hasMod = Boolean(z.cad_mod && z.cad_mod.tipo !== 'none')
    if (poly.length >= 3 && !isExcludedEntity) {
      const [gcx, gcy] = polygonCentroid(poly)
      geoCenters.push([r2(gcx), r2(gcy)])
    }
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]
      if (!isExcludedEntity || exclude.vertexIndex !== i) {
        vertices.push([p[0], p[1]])
      }
      if (!hasMod) {
        const next = poly[(i + 1) % poly.length]
        if (
          poly.length >= 2 &&
          !(
            isExcludedEntity &&
            (exclude.vertexIndex === i || exclude.vertexIndex === (i + 1) % poly.length)
          )
        ) {
          segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
        }
      }
    }
    if (hasMod && !isExcludedEntity && poly.length >= 3) {
      const resolved = resolveCadPoints(poly, z.cad_mod, true)
      for (let i = 0; i < resolved.length; i++) {
        const p = resolved[i]
        const next = resolved[(i + 1) % resolved.length]
        segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
      }
    }
  }

  for (const r of roads.caminos) {
    const pts = r.puntos
    const isExcludedEntity = exclude?.kind === 'road' && exclude.id === r.id
    const hasMod = Boolean(r.cad_mod && r.cad_mod.tipo !== 'none')
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      if (!isExcludedEntity || exclude.vertexIndex !== i) {
        vertices.push([p[0], p[1]])
      }
      if (!hasMod && i < pts.length - 1) {
        const next = pts[i + 1]
        if (!(isExcludedEntity && (exclude.vertexIndex === i || exclude.vertexIndex === i + 1))) {
          segments.push({ a: [p[0], p[1]], b: [next[0], next[1]] })
        }
      }
    }
    if (hasMod && !isExcludedEntity && pts.length >= 3) {
      const resolved = resolveCadPoints(pts, r.cad_mod, false)
      for (let i = 0; i < resolved.length - 1; i++) {
        segments.push({
          a: [resolved[i][0], resolved[i][1]],
          b: [resolved[i + 1][0], resolved[i + 1][1]],
        })
      }
    }
  }

  for (const poi of events.pois) {
    if (exclude?.kind === 'poi' && exclude.id === poi.id) continue
    nodes.push([poi.x, poi.y])
  }

  return { vertices, nodes, segments, circles, geoCenters, quadrants }
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): [number, number] {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-8) return [ax, ay]
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2))
  return [ax + t * dx, ay + t * dy]
}

function segmentIntersection(s1: SnapSegment, s2: SnapSegment): [number, number] | null {
  const x1 = s1.a[0], y1 = s1.a[1], x2 = s1.b[0], y2 = s1.b[1]
  const x3 = s2.a[0], y3 = s2.a[1], x4 = s2.b[0], y4 = s2.b[1]
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
  if (Math.abs(denom) < 1e-6) return null
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return [r2(x1 + t * (x2 - x1)), r2(y1 + t * (y2 - y1))]
  }
  return null
}

function lineLineIntersection(s1: SnapSegment, s2: SnapSegment): [number, number] | null {
  const x1 = s1.a[0], y1 = s1.a[1], x2 = s1.b[0], y2 = s1.b[1]
  const x3 = s2.a[0], y3 = s2.a[1], x4 = s2.b[0], y4 = s2.b[1]
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
  if (Math.abs(denom) < 1e-6) return null
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom
  return [r2(x1 + t * (x2 - x1)), r2(y1 + t * (y2 - y1))]
}

function perpendicularFootOnSegment(
  anchor: [number, number],
  seg: SnapSegment,
): [number, number] | null {
  const ax = seg.a[0], ay = seg.a[1], bx = seg.b[0], by = seg.b[1]
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  if (len2 < 1e-8) return null
  const t = ((anchor[0] - ax) * dx + (anchor[1] - ay) * dy) / len2
  if (t < 0 || t > 1) return null
  return [r2(ax + t * dx), r2(ay + t * dy)]
}

function circleTangentPoints(
  anchor: [number, number],
  cx: number,
  cy: number,
  r: number,
): Array<[number, number]> {
  const dx = anchor[0] - cx
  const dy = anchor[1] - cy
  const d2 = dx * dx + dy * dy
  if (d2 <= r * r + 1e-4) return []
  const d = Math.sqrt(d2)
  const baseAngle = Math.atan2(dy, dx)
  const alpha = Math.acos(Math.max(-1, Math.min(1, r / d)))
  return [
    [r2(cx + r * Math.cos(baseAngle + alpha)), r2(cy + r * Math.sin(baseAngle + alpha))],
    [r2(cx + r * Math.cos(baseAngle - alpha)), r2(cy + r * Math.sin(baseAngle - alpha))],
  ]
}

export function findClosestSegment(
  rawWorld: [number, number],
  geom: SnapGeometryCache,
  maxDistWorld: number,
): SnapSegment | null {
  const [rx, ry] = rawWorld
  let bestDist2 = maxDistWorld * maxDistWorld
  let bestSeg: SnapSegment | null = null
  for (const seg of geom.segments) {
    const minX = seg.a[0] < seg.b[0] ? seg.a[0] : seg.b[0]
    const maxX = seg.a[0] > seg.b[0] ? seg.a[0] : seg.b[0]
    if (rx < minX - maxDistWorld || rx > maxX + maxDistWorld) continue
    const minY = seg.a[1] < seg.b[1] ? seg.a[1] : seg.b[1]
    const maxY = seg.a[1] > seg.b[1] ? seg.a[1] : seg.b[1]
    if (ry < minY - maxDistWorld || ry > maxY + maxDistWorld) continue
    const [cx, cy] = closestPointOnSegment(rx, ry, seg.a[0], seg.a[1], seg.b[0], seg.b[1])
    const dx = cx - rx
    const dy = cy - ry
    const d2 = dx * dx + dy * dy
    if (d2 <= bestDist2) {
      bestDist2 = d2
      bestSeg = seg
    }
  }
  return bestSeg
}

export function computeCadSnap(
  rawWorld: [number, number],
  stageScale: number,
  snapEnabled: boolean,
  snapStepM: number,
  snapOptions: SnapOptions,
  geom: SnapGeometryCache,
  context?: SnapContext,
): SnapResult {
  const [rx, ry] = rawWorld
  if (!snapEnabled) {
    return {
      point: [r2(rx), r2(ry)],
      kind: 'none',
    }
  }

  const safeScale = Math.max(0.05, stageScale)

  const nearestPt = (pts: Array<[number, number]>, tol: number): [number, number] | null => {
    let bestDist2 = tol * tol
    let best: [number, number] | null = null
    for (const [vx, vy] of pts) {
      const dx = vx - rx
      if (dx > tol || dx < -tol) continue
      const dy = vy - ry
      if (dy > tol || dy < -tol) continue
      const d2 = dx * dx + dy * dy
      if (d2 <= bestDist2) {
        bestDist2 = d2
        best = [vx, vy]
      }
    }
    return best
  }

  // 1. Endpoint (Vértice)
  if (snapOptions.vertex && geom.vertices.length > 0) {
    const pt = nearestPt(geom.vertices, 12 / safeScale)
    if (pt) return { point: pt, kind: 'vertex' }
  }

  // 2. Intersection (Intersección real entre 2 segmentos)
  if (snapOptions.intersection && geom.segments.length > 1) {
    const tol = 11 / safeScale
    const nearSegs: SnapSegment[] = []
    for (const seg of geom.segments) {
      const minX = seg.a[0] < seg.b[0] ? seg.a[0] : seg.b[0]
      const maxX = seg.a[0] > seg.b[0] ? seg.a[0] : seg.b[0]
      if (rx < minX - tol || rx > maxX + tol) continue
      const minY = seg.a[1] < seg.b[1] ? seg.a[1] : seg.b[1]
      const maxY = seg.a[1] > seg.b[1] ? seg.a[1] : seg.b[1]
      if (ry < minY - tol || ry > maxY + tol) continue
      nearSegs.push(seg)
    }
    if (nearSegs.length >= 2) {
      let bestDist2 = tol * tol
      let bestPt: [number, number] | null = null
      const limit = Math.min(nearSegs.length, 32)
      for (let i = 0; i < limit; i++) {
        for (let j = i + 1; j < limit; j++) {
          const inter = segmentIntersection(nearSegs[i], nearSegs[j])
          if (!inter) continue
          const d2 = (inter[0] - rx) ** 2 + (inter[1] - ry) ** 2
          if (d2 <= bestDist2) {
            bestDist2 = d2
            bestPt = inter
          }
        }
      }
      if (bestPt) return { point: bestPt, kind: 'intersection' }
    }
  }

  // 3. Midpoint (Punto medio)
  if (snapOptions.midpoint && geom.segments.length > 0) {
    const tol = 10 / safeScale
    let bestDist2 = tol * tol
    let bestPt: [number, number] | null = null
    for (const seg of geom.segments) {
      const mx = (seg.a[0] + seg.b[0]) * 0.5
      const dx = mx - rx
      if (dx > tol || dx < -tol) continue
      const my = (seg.a[1] + seg.b[1]) * 0.5
      const dy = my - ry
      if (dy > tol || dy < -tol) continue
      const d2 = dx * dx + dy * dy
      if (d2 <= bestDist2) {
        bestDist2 = d2
        bestPt = [r2(mx), r2(my)]
      }
    }
    if (bestPt) return { point: bestPt, kind: 'midpoint' }
  }

  // 4. Center (Centro de círculos / elipses / anillos)
  if (snapOptions.center && geom.circles.length > 0) {
    const pt = nearestPt(
      geom.circles.map((c) => c.center),
      12 / safeScale,
    )
    if (pt) return { point: pt, kind: 'center' }
  }

  // 5. Geometric Center (Centro geométrico de polígonos cerrados)
  if (snapOptions.geoCenter && geom.geoCenters.length > 0) {
    const pt = nearestPt(geom.geoCenters, 11 / safeScale)
    if (pt) return { point: pt, kind: 'geo_center' }
  }

  // 6. Node (Nodos / Hitos POIs)
  if (snapOptions.node && geom.nodes.length > 0) {
    const pt = nearestPt(geom.nodes, 12 / safeScale)
    if (pt) return { point: pt, kind: 'node' }
  }

  // 7. Quadrant (Cuadrantes 0/90/180/270 de círculos y anillos)
  if (snapOptions.quadrant && geom.quadrants.length > 0) {
    const pt = nearestPt(geom.quadrants, 10 / safeScale)
    if (pt) return { point: pt, kind: 'quadrant' }
  }

  // 8. Perpendicular (Pie ortogonal desde ancla activa hasta segmento)
  if (snapOptions.perpendicular && context?.anchor && geom.segments.length > 0) {
    const tol = 11 / safeScale
    let bestDist2 = tol * tol
    let bestPt: [number, number] | null = null
    const anchor = context.anchor
    for (const seg of geom.segments) {
      const minX = seg.a[0] < seg.b[0] ? seg.a[0] : seg.b[0]
      const maxX = seg.a[0] > seg.b[0] ? seg.a[0] : seg.b[0]
      if (rx < minX - tol || rx > maxX + tol) continue
      const minY = seg.a[1] < seg.b[1] ? seg.a[1] : seg.b[1]
      const maxY = seg.a[1] > seg.b[1] ? seg.a[1] : seg.b[1]
      if (ry < minY - tol || ry > maxY + tol) continue
      const foot = perpendicularFootOnSegment(anchor, seg)
      if (!foot) continue
      const d2 = (foot[0] - rx) ** 2 + (foot[1] - ry) ** 2
      if (d2 <= bestDist2) {
        bestDist2 = d2
        bestPt = foot
      }
    }
    if (bestPt) return { point: bestPt, kind: 'perpendicular' }
  }

  // 9. Tangent (Tangente desde ancla hacia círculos/anillos)
  if (snapOptions.tangent && context?.anchor && geom.circles.length > 0) {
    const tol = 11 / safeScale
    let bestDist2 = tol * tol
    let bestPt: [number, number] | null = null
    for (const circ of geom.circles) {
      const rad = (circ.rx + circ.ry) * 0.5
      const tPts = circleTangentPoints(context.anchor, circ.center[0], circ.center[1], rad)
      for (const tp of tPts) {
        const d2 = (tp[0] - rx) ** 2 + (tp[1] - ry) ** 2
        if (d2 <= bestDist2) {
          bestDist2 = d2
          bestPt = tp
        }
      }
    }
    if (bestPt) return { point: bestPt, kind: 'tangent' }
  }

  // 10. Apparent Intersection (Cruce proyectado de 2 segmentos cercanos)
  if (snapOptions.apparentIntersection && geom.segments.length > 1) {
    const tol = 10 / safeScale
    const searchMargin = Math.max(tol * 6, 40)
    const candSegs: SnapSegment[] = []
    for (const seg of geom.segments) {
      const minX = seg.a[0] < seg.b[0] ? seg.a[0] : seg.b[0]
      const maxX = seg.a[0] > seg.b[0] ? seg.a[0] : seg.b[0]
      if (rx < minX - searchMargin || rx > maxX + searchMargin) continue
      const minY = seg.a[1] < seg.b[1] ? seg.a[1] : seg.b[1]
      const maxY = seg.a[1] > seg.b[1] ? seg.a[1] : seg.b[1]
      if (ry < minY - searchMargin || ry > maxY + searchMargin) continue
      candSegs.push(seg)
      if (candSegs.length >= 24) break
    }
    if (candSegs.length >= 2) {
      let bestDist2 = tol * tol
      let bestPt: [number, number] | null = null
      for (let i = 0; i < candSegs.length; i++) {
        for (let j = i + 1; j < candSegs.length; j++) {
          const inter = lineLineIntersection(candSegs[i], candSegs[j])
          if (!inter) continue
          const d2 = (inter[0] - rx) ** 2 + (inter[1] - ry) ** 2
          if (d2 <= bestDist2) {
            bestDist2 = d2
            bestPt = inter
          }
        }
      }
      if (bestPt) return { point: bestPt, kind: 'apparent_intersection' }
    }
  }

  // 11. Object Snap Tracking (F11 — alineación ortogonal H/V respecto a puntos adquiridos)
  if (context?.trackingEnabled && context.trackingPoints && context.trackingPoints.length > 0) {
    const tol = 9 / safeScale
    let bestHx: [number, number] | null = null
    let bestHyDist = tol
    let bestVx: [number, number] | null = null
    let bestVxDist = tol
    for (const tp of context.trackingPoints) {
      const dy = Math.abs(ry - tp[1])
      if (dy <= bestHyDist) {
        bestHyDist = dy
        bestHx = tp
      }
      const dx = Math.abs(rx - tp[0])
      if (dx <= bestVxDist) {
        bestVxDist = dx
        bestVx = tp
      }
    }
    if (bestHx && bestVx) {
      const pt: [number, number] = [r2(bestVx[0]), r2(bestHx[1])]
      return {
        point: pt,
        kind: 'tracking',
        guideLine: [bestHx, pt],
        guideLine2: [bestVx, pt],
      }
    }
    if (bestHx) {
      const pt: [number, number] = [r2(rx), r2(bestHx[1])]
      return { point: pt, kind: 'tracking', guideLine: [bestHx, pt] }
    }
    if (bestVx) {
      const pt: [number, number] = [r2(bestVx[0]), r2(ry)]
      return { point: pt, kind: 'tracking', guideLine: [bestVx, pt] }
    }
  }

  // 12. Parallel (Línea paralela respecto a segmento de referencia capturado)
  if (snapOptions.parallel && context?.anchor && context.parallelRefSeg) {
    const tol = 9 / safeScale
    const ref = context.parallelRefSeg
    const vx = ref.b[0] - ref.a[0]
    const vy = ref.b[1] - ref.a[1]
    const len = Math.hypot(vx, vy)
    if (len > 1e-4) {
      const ux = vx / len
      const uy = vy / len
      const dx = rx - context.anchor[0]
      const dy = ry - context.anchor[1]
      const projLen = dx * ux + dy * uy
      const px = context.anchor[0] + projLen * ux
      const py = context.anchor[1] + projLen * uy
      if (Math.hypot(px - rx, py - ry) <= tol && Math.abs(projLen) > 1.0) {
        const pt: [number, number] = [r2(px), r2(py)]
        return { point: pt, kind: 'parallel', guideLine: [context.anchor, pt] }
      }
    }
  }

  // 13. Extension (Prolongación en línea más allá de extremos)
  if (snapOptions.extension && geom.segments.length > 0) {
    const tol = 9 / safeScale
    const maxExt = 450
    let bestDist2 = tol * tol
    let bestRes: { pt: [number, number]; origin: [number, number] } | null = null
    for (const seg of geom.segments) {
      const dx = seg.b[0] - seg.a[0]
      const dy = seg.b[1] - seg.a[1]
      const len2 = dx * dx + dy * dy
      if (len2 < 1e-4) continue
      const t = ((rx - seg.a[0]) * dx + (ry - seg.a[1]) * dy) / len2
      if (t >= 0 && t <= 1) continue
      const px = seg.a[0] + t * dx
      const py = seg.a[1] + t * dy
      const distToLine2 = (px - rx) ** 2 + (py - ry) ** 2
      if (distToLine2 > bestDist2) continue
      const origin = t < 0 ? seg.a : seg.b
      if (Math.hypot(px - origin[0], py - origin[1]) > maxExt) continue
      bestDist2 = distToLine2
      bestRes = { pt: [r2(px), r2(py)], origin }
    }
    if (bestRes) {
      return {
        point: bestRes.pt,
        kind: 'extension',
        guideLine: [bestRes.origin, bestRes.pt],
      }
    }
  }

  // 14. Nearest / Edge (Cercano sobre arista)
  if (snapOptions.edge && geom.segments.length > 0) {
    const tol = 9 / safeScale
    let bestDist2 = tol * tol
    let bestPt: [number, number] | null = null
    for (const seg of geom.segments) {
      const minX = seg.a[0] < seg.b[0] ? seg.a[0] : seg.b[0]
      const maxX = seg.a[0] > seg.b[0] ? seg.a[0] : seg.b[0]
      if (rx < minX - tol || rx > maxX + tol) continue
      const minY = seg.a[1] < seg.b[1] ? seg.a[1] : seg.b[1]
      const maxY = seg.a[1] > seg.b[1] ? seg.a[1] : seg.b[1]
      if (ry < minY - tol || ry > maxY + tol) continue
      const [cx, cy] = closestPointOnSegment(rx, ry, seg.a[0], seg.a[1], seg.b[0], seg.b[1])
      const dx = cx - rx
      const dy = cy - ry
      const d2 = dx * dx + dy * dy
      if (d2 <= bestDist2) {
        bestDist2 = d2
        bestPt = [r2(cx), r2(cy)]
      }
    }
    if (bestPt) return { point: bestPt, kind: 'edge' }
  }

  // 15. Grid Snap en metros
  if (snapOptions.grid && snapStepM > 0) {
    return {
      point: [r2(snapValue(rx, snapStepM)), r2(snapValue(ry, snapStepM))],
      kind: 'grid',
    }
  }

  return {
    point: [r2(rx), r2(ry)],
    kind: 'none',
  }
}
