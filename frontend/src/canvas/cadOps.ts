import type { CadCurveModifier } from '../types/masterplan'

const MAX_CAD_POINTS = 320

function r2(n: number): number {
  return Math.round(n * 100) / 100
}

export function applyPolygonFillet(
  poly: number[][],
  radiusM: number,
  closed = true,
  segmentsPerCorner = 6,
): number[][] {
  if (poly.length < 3 || radiusM <= 0 || poly.length >= MAX_CAD_POINTS) {
    return poly.map(([x, y]) => [r2(x), r2(y)])
  }
  const n = poly.length
  const out: number[][] = []
  const segs = Math.max(2, Math.min(segmentsPerCorner, Math.floor(MAX_CAD_POINTS / Math.max(1, n))))

  for (let i = 0; i < n; i++) {
    const p = poly[i]
    if (!closed && (i === 0 || i === n - 1)) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }
    const pPrev = poly[(i - 1 + n) % n]
    const pNext = poly[(i + 1) % n]

    const v1x = pPrev[0] - p[0]
    const v1y = pPrev[1] - p[1]
    const v2x = pNext[0] - p[0]
    const v2y = pNext[1] - p[1]
    const len1 = Math.hypot(v1x, v1y)
    const len2 = Math.hypot(v2x, v2y)
    if (len1 < 0.05 || len2 < 0.05) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }

    const u1x = v1x / len1
    const u1y = v1y / len1
    const u2x = v2x / len2
    const u2y = v2y / len2

    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y))
    const theta = Math.acos(dot)
    if (theta < (3 * Math.PI) / 180 || theta > (177 * Math.PI) / 180) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }

    const tanHalf = Math.tan(theta / 2)
    const t = Math.min(radiusM / tanHalf, 0.45 * Math.min(len1, len2))
    if (t < 0.05) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }

    const actualR = t * tanHalf
    const t1x = p[0] + u1x * t
    const t1y = p[1] + u1y * t
    const t2x = p[0] + u2x * t
    const t2y = p[1] + u2y * t

    const bx = u1x + u2x
    const by = u1y + u2y
    const bLen = Math.hypot(bx, by)
    if (bLen < 1e-6) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }
    const distC = t / Math.cos(theta / 2)
    const cx = p[0] + (bx / bLen) * distC
    const cy = p[1] + (by / bLen) * distC

    const a1 = Math.atan2(t1y - cy, t1x - cx)
    const a2 = Math.atan2(t2y - cy, t2x - cx)
    let dAng = a2 - a1
    while (dAng > Math.PI) dAng -= 2 * Math.PI
    while (dAng < -Math.PI) dAng += 2 * Math.PI

    for (let k = 0; k <= segs; k++) {
      const ang = a1 + (dAng * k) / segs
      out.push([r2(cx + actualR * Math.cos(ang)), r2(cy + actualR * Math.sin(ang))])
    }
  }

  return out
}

export function applyPolygonChamfer(
  poly: number[][],
  distM: number,
  closed = true,
): number[][] {
  if (poly.length < 3 || distM <= 0 || poly.length >= MAX_CAD_POINTS) {
    return poly.map(([x, y]) => [r2(x), r2(y)])
  }
  const n = poly.length
  const out: number[][] = []

  for (let i = 0; i < n; i++) {
    const p = poly[i]
    if (!closed && (i === 0 || i === n - 1)) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }
    const pPrev = poly[(i - 1 + n) % n]
    const pNext = poly[(i + 1) % n]
    const v1x = pPrev[0] - p[0]
    const v1y = pPrev[1] - p[1]
    const v2x = pNext[0] - p[0]
    const v2y = pNext[1] - p[1]
    const len1 = Math.hypot(v1x, v1y)
    const len2 = Math.hypot(v2x, v2y)
    if (len1 < 0.05 || len2 < 0.05) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)))
    const theta = Math.acos(dot)
    if (theta < (3 * Math.PI) / 180 || theta > (177 * Math.PI) / 180) {
      out.push([r2(p[0]), r2(p[1])])
      continue
    }

    const d = Math.min(distM, 0.45 * Math.min(len1, len2))
    out.push([r2(p[0] + (v1x / len1) * d), r2(p[1] + (v1y / len1) * d)])
    out.push([r2(p[0] + (v2x / len2) * d), r2(p[1] + (v2y / len2) * d)])
  }

  return out
}

export function smoothPolygonChaikin(
  poly: number[][],
  closed = true,
  iterations = 2,
): number[][] {
  if (poly.length < 3 || poly.length >= MAX_CAD_POINTS) {
    return poly.map(([x, y]) => [r2(x), r2(y)])
  }
  let curr = poly.map(([x, y]) => [r2(x), r2(y)])
  const clampedIters = Math.max(1, Math.min(3, Math.round(iterations)))

  for (let it = 0; it < clampedIters; it++) {
    if (curr.length * 2 > MAX_CAD_POINTS) break
    const next: number[][] = []
    if (closed) {
      for (let i = 0; i < curr.length; i++) {
        const p0 = curr[i]
        const p1 = curr[(i + 1) % curr.length]
        next.push([r2(0.75 * p0[0] + 0.25 * p1[0]), r2(0.75 * p0[1] + 0.25 * p1[1])])
        next.push([r2(0.25 * p0[0] + 0.75 * p1[0]), r2(0.25 * p0[1] + 0.75 * p1[1])])
      }
    } else {
      next.push([r2(curr[0][0]), r2(curr[0][1])])
      for (let i = 0; i < curr.length - 1; i++) {
        const p0 = curr[i]
        const p1 = curr[i + 1]
        if (i > 0) {
          next.push([r2(0.75 * p0[0] + 0.25 * p1[0]), r2(0.75 * p0[1] + 0.25 * p1[1])])
        }
        if (i < curr.length - 2) {
          next.push([r2(0.25 * p0[0] + 0.75 * p1[0]), r2(0.25 * p0[1] + 0.75 * p1[1])])
        }
      }
      const last = curr[curr.length - 1]
      next.push([r2(last[0]), r2(last[1])])
    }
    curr = next
  }

  return curr
}

export function mirrorPolygon(
  poly: number[][],
  axis: 'x' | 'y',
  pivotX: number,
  pivotY: number,
): number[][] {
  const mirrored = poly.map(([x, y]) =>
    axis === 'x' ? [r2(2 * pivotX - x), r2(y)] : [r2(x), r2(2 * pivotY - y)],
  )
  return mirrored.reverse()
}

export function scalePolygonAround(
  poly: number[][],
  cx: number,
  cy: number,
  factor: number,
): number[][] {
  const f = Math.max(0.1, Math.min(10, factor))
  return poly.map(([x, y]) => [r2(cx + (x - cx) * f), r2(cy + (y - cy) * f)])
}

export function resolveCadPoints(
  basePts: number[][],
  mod: CadCurveModifier | null | undefined,
  closed: boolean,
): number[][] {
  if (!mod || mod.tipo === 'none' || basePts.length < 3) {
    return basePts
  }
  if (mod.tipo === 'fillet') {
    return applyPolygonFillet(basePts, Math.max(0.5, mod.valor || 4), closed, 6)
  }
  if (mod.tipo === 'chamfer') {
    return closed ? applyPolygonChamfer(basePts, Math.max(0.5, mod.valor || 4), true) : basePts
  }
  if (mod.tipo === 'smooth') {
    const level = Math.max(1, Math.min(3, Math.round(mod.valor || 2)))
    return smoothPolygonChaikin(basePts, closed, level)
  }
  return basePts
}
