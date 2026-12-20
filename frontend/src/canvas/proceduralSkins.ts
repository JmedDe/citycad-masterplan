import { pointInPolygon, polygonBBox, polygonCentroid } from './coords'
import type { LandscapeType, RoadType } from '../types/masterplan'

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function drawProceduralBuildingRoof(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  skinKey: string | null,
  _accentStroke: string,
  _alturaM: number,
  invScale: number,
): void {
  ctx.save()

  // Base arquitectónica por defecto
  ctx.fillStyle = '#1B212C'
  ctx.fillRect(0, 0, w, h)

  if (skinKey === 'techo_torre') {
    ctx.fillStyle = '#1D2432'
    ctx.fillRect(0, 0, w, h)

    // Doble parapeto arquitectónico oscuro
    const inset = Math.min(w, h) * 0.08
    ctx.strokeStyle = '#334056'
    ctx.lineWidth = Math.max(0.55, 1.35 * invScale)
    ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2)
    ctx.strokeStyle = 'rgba(148,163,184,0.12)'
    ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
    ctx.strokeRect(inset * 1.45, inset * 1.45, w - inset * 2.9, h - inset * 2.9)

    // Penthouse / núcleo mecánico escalonado con sombra proyectada
    const pw = w * 0.46
    const ph = h * 0.46
    const px = (w - pw) / 2
    const py = (h - ph) / 2
    const sh = Math.min(5, Math.min(w, h) * 0.075)
    ctx.fillStyle = 'rgba(0,0,0,0.52)'
    ctx.fillRect(px + sh, py + sh, pw, ph)
    ctx.fillStyle = '#252E3F'
    ctx.fillRect(px, py, pw, ph)
    ctx.strokeStyle = '#47556F'
    ctx.lineWidth = Math.max(0.5, 1.1 * invScale)
    ctx.strokeRect(px, py, pw, ph)

    // Rejillas HVAC paralelas
    ctx.strokeStyle = 'rgba(148,163,184,0.24)'
    ctx.lineWidth = Math.max(0.4, 0.85 * invScale)
    const step = Math.max(2.2, ph / 5)
    for (let y = py + step; y < py + ph - 1; y += step) {
      ctx.beginPath()
      ctx.moveTo(px + pw * 0.14, y)
      ctx.lineTo(px + pw * 0.86, y)
      ctx.stroke()
    }

    // Marca técnica de helipuerto/antena sutil en torres grandes
    if (Math.min(w, h) >= 24) {
      const hr = Math.min(pw, ph) * 0.24
      ctx.strokeStyle = 'rgba(229,169,60,0.34)'
      ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
      ctx.beginPath()
      ctx.arc(px + pw / 2, py + ph / 2, hr, 0, Math.PI * 2)
      ctx.stroke()
    }

    // Baliza aérea discreta en esquina
    ctx.fillStyle = 'rgba(244,63,94,0.55)'
    ctx.beginPath()
    ctx.arc(inset + 2.2, inset + 2.2, Math.max(1.0, Math.min(2.2, w * 0.035)), 0, Math.PI * 2)
    ctx.fill()
  } else if (skinKey === 'techo_comercial') {
    ctx.fillStyle = '#20212B'
    ctx.fillRect(0, 0, w, h)

    // Costuras metálicas cada 4m
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
    for (let x = 4; x < w; x += 4) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }

    // Lucernarios paralelos con reflejo azulado suave
    const bands = h >= 35 ? 3 : 2
    const bandH = Math.max(2.5, h * 0.13)
    for (let i = 1; i <= bands; i++) {
      const ly = (h / (bands + 1)) * i - bandH / 2
      const grad = ctx.createLinearGradient(w * 0.1, ly, w * 0.1, ly + bandH)
      grad.addColorStop(0, 'rgba(56,189,248,0.18)')
      grad.addColorStop(1, 'rgba(148,163,184,0.07)')
      ctx.fillStyle = grad
      ctx.fillRect(w * 0.1, ly, w * 0.8, bandH)
      ctx.strokeStyle = 'rgba(148,163,184,0.34)'
      ctx.lineWidth = Math.max(0.4, 0.95 * invScale)
      ctx.strokeRect(w * 0.1, ly, w * 0.8, bandH)
      // Juntas transversales estructurales del lucernario
      ctx.strokeStyle = 'rgba(203,213,225,0.18)'
      ctx.lineWidth = Math.max(0.35, 0.75 * invScale)
      for (let lx = w * 0.25; lx < w * 0.88; lx += Math.max(6, w * 0.16)) {
        ctx.beginPath()
        ctx.moveTo(lx, ly)
        ctx.lineTo(lx, ly + bandH)
        ctx.stroke()
      }
    }

    // Pérgola / alero frontal sutil
    ctx.strokeStyle = 'rgba(148,163,184,0.26)'
    ctx.setLineDash([3, 2])
    ctx.beginPath()
    ctx.moveTo(0, h * 0.14)
    ctx.lineTo(w, h * 0.14)
    ctx.stroke()
    ctx.setLineDash([])
  } else if (skinKey === 'techo_residencial') {
    ctx.fillStyle = '#1D1D2B'
    ctx.fillRect(0, 0, w, h)

    // Muros medianeros cada 15m (ideal para tiras largas de villas)
    ctx.strokeStyle = 'rgba(148,163,184,0.24)'
    ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
    for (let x = 15; x < w - 3; x += 15) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }

    // Patio(s) interior(es) hundido(s) con vegetación tenue y sombra definida
    const cells = Math.max(1, Math.min(6, Math.round(w / 45)))
    const cellW = w / cells
    for (let c = 0; c < cells; c++) {
      const cw = cellW * 0.56
      const ch = h * 0.56
      const cx = c * cellW + (cellW - cw) / 2
      const cy = (h - ch) / 2
      ctx.fillStyle = '#0D1319'
      ctx.fillRect(cx, cy, cw, ch)
      // Sombra interna arriba/izquierda
      ctx.fillStyle = 'rgba(0,0,0,0.58)'
      ctx.fillRect(cx, cy, cw, Math.min(3.5, ch * 0.24))
      ctx.fillRect(cx, cy, Math.min(3.5, cw * 0.24), ch)
      // Parche verde tenue interior
      ctx.fillStyle = 'rgba(30,86,65,0.45)'
      ctx.fillRect(cx + cw * 0.24, cy + ch * 0.24, cw * 0.52, ch * 0.52)
      ctx.strokeStyle = '#3F4961'
      ctx.lineWidth = Math.max(0.45, 0.95 * invScale)
      ctx.strokeRect(cx, cy, cw, ch)
    }
  } else if (skinKey === 'techo_plaza') {
    ctx.fillStyle = '#192226'
    ctx.fillRect(0, 0, w, h)

    // Retícula de granito 5x5m
    ctx.strokeStyle = 'rgba(52,211,153,0.14)'
    ctx.lineWidth = Math.max(0.35, 0.8 * invScale)
    for (let x = 5; x < w; x += 5) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }
    for (let y = 5; y < h; y += 5) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y)
      ctx.stroke()
    }

    // 4 alcorques verdes en esquinas
    const padX = w * 0.22
    const padY = h * 0.22
    const r = Math.max(1.8, Math.min(4.2, Math.min(w, h) * 0.08))
    for (const [ax, ay] of [
      [padX, padY],
      [w - padX, padY],
      [padX, h - padY],
      [w - padX, h - padY],
    ]) {
      ctx.fillStyle = '#143328'
      ctx.beginPath()
      ctx.arc(ax, ay, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(52,211,153,0.34)'
      ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
      ctx.stroke()
    }
  } else if (skinKey === 'techo_skate') {
    ctx.fillStyle = '#16212B'
    ctx.fillRect(0, 0, w, h)

    // Bowl izquierdo + plataforma derecha adaptados
    const pad = Math.min(w, h) * 0.14
    ctx.fillStyle = '#0F1720'
    ctx.strokeStyle = 'rgba(100,130,160,0.42)'
    ctx.lineWidth = Math.max(0.5, 1.2 * invScale)

    ctx.beginPath()
    ctx.roundRect(pad, pad, w * 0.36, h - pad * 2, Math.min(10, Math.min(w, h) * 0.18))
    ctx.fill()
    ctx.stroke()

    ctx.beginPath()
    ctx.roundRect(w * 0.54, pad, w * 0.34, h - pad * 2, Math.min(8, Math.min(w, h) * 0.15))
    ctx.fill()
    ctx.stroke()

    // Línea central de flujo
    ctx.strokeStyle = 'rgba(56,189,248,0.24)'
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(w * 0.1, h * 0.5)
    ctx.lineTo(w * 0.9, h * 0.5)
    ctx.stroke()
    ctx.setLineDash([])
  } else if (skinKey === 'techo_servicio') {
    ctx.fillStyle = '#191C22'
    ctx.fillRect(0, 0, w, h)

    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = Math.max(0.4, 0.8 * invScale)
    for (let x = 3; x < w; x += 3) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, h)
      ctx.stroke()
    }

    // Extractores circulares + pasarela central
    ctx.fillStyle = 'rgba(100,116,139,0.16)'
    ctx.fillRect(w * 0.44, 2, w * 0.12, h - 4)
    const r = Math.max(1.5, Math.min(3.5, Math.min(w, h) * 0.12))
    for (const [vx, vy] of [
      [w * 0.24, h * 0.5],
      [w * 0.76, h * 0.5],
    ]) {
      ctx.fillStyle = '#0D1016'
      ctx.beginPath()
      ctx.arc(vx, vy, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#434D63'
      ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
      ctx.stroke()
    }
  } else {
    // Plano limpio con parapeto sutil oscuro (sin replicar color de perímetro)
    const inset = Math.min(3, Math.min(w, h) * 0.12)
    ctx.strokeStyle = 'rgba(100,116,139,0.25)'
    ctx.lineWidth = Math.max(0.4, 0.9 * invScale)
    ctx.strokeRect(inset, inset, w - inset * 2, h - inset * 2)
  }

  ctx.restore()
}

export function drawProceduralPolygonBuildingRoof(
  ctx: CanvasRenderingContext2D,
  outerCanvasPts: number[][],
  holeCanvasPtsList: number[][][],
  skinKey: string | null,
  fillFallback: string,
  strokeColor: string,
  strokeWidth: number,
  dash: number[],
  shadowOffset: number,
  opacity: number,
  useProceduralRoof: boolean,
  alturaM: number,
  invScale: number,
): void {
  if (outerCanvasPts.length < 3) return
  ctx.save()

  const traceRing = (pts: number[][]) => {
    ctx.moveTo(pts[0][0], pts[0][1])
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1])
    }
    ctx.closePath()
  }

  const traceCompoundPath = () => {
    ctx.beginPath()
    traceRing(outerCanvasPts)
    for (const hole of holeCanvasPtsList) {
      if (hole.length >= 3) {
        traceRing(hole)
      }
    }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of outerCanvasPts) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  const safeInv = Math.max(0.01, invScale)
  const screenSpan = Math.max(maxX - minX, maxY - minY) / safeInv
  const allowRoofDetail = useProceduralRoof && screenSpan >= 24

  // 1. Sombra geométrica en espacio mundo (escala exactamente igual a cualquier zoom)
  if (shadowOffset > 0 && screenSpan >= 14) {
    ctx.save()
    ctx.translate(shadowOffset, shadowOffset)
    ctx.globalAlpha = opacity * 0.52
    ctx.fillStyle = '#05070A'
    traceCompoundPath()
    ctx.fill('evenodd')
    ctx.restore()
  }

  // 2. Relleno compuesto evenodd (sin shadowBlur de Canvas2D)
  ctx.globalAlpha = opacity
  ctx.fillStyle = allowRoofDetail ? '#1B212C' : fillFallback
  traceCompoundPath()
  ctx.fill('evenodd')

  // 3. Skin procedural recortado dentro de la envolvente (solo si es visible con detalle suficiente)
  if (allowRoofDetail) {
    ctx.save()
    traceCompoundPath()
    ctx.clip('evenodd')

    ctx.translate(minX, minY)
    drawProceduralBuildingRoof(
      ctx,
      Math.max(1, maxX - minX),
      Math.max(1, maxY - minY),
      skinKey,
      strokeColor,
      alturaM,
      invScale,
    )
    ctx.restore()
  }

  // 3. Contornos nítidos sin sombra (perímetro exterior + borde de patios interiores)
  ctx.shadowColor = 'transparent'
  ctx.shadowOffsetX = 0
  ctx.shadowOffsetY = 0
  ctx.shadowBlur = 0
  ctx.globalAlpha = 1

  ctx.beginPath()
  traceRing(outerCanvasPts)
  ctx.strokeStyle = strokeColor
  ctx.lineWidth = strokeWidth
  ctx.setLineDash(dash)
  ctx.stroke()
  ctx.setLineDash([])

  for (const hole of holeCanvasPtsList) {
    if (hole.length < 3) continue
    ctx.beginPath()
    traceRing(hole)
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'
    ctx.lineWidth = strokeWidth * 1.45
    ctx.stroke()

    ctx.beginPath()
    traceRing(hole)
    ctx.strokeStyle = strokeColor
    ctx.lineWidth = strokeWidth * 0.85
    ctx.stroke()
  }

  ctx.restore()
}

export function drawProceduralRoad(
  ctx: CanvasRenderingContext2D,
  canvasPts: number[][],
  widthM: number,
  roadType: RoadType,
  skinKey: string | null,
  isSelected: boolean,
  invScale: number,
  closed = false,
): void {
  if (canvasPts.length < 2) return
  ctx.save()

  const tracePath = () => {
    ctx.beginPath()
    ctx.moveTo(canvasPts[0][0], canvasPts[0][1])
    for (let i = 1; i < canvasPts.length; i++) {
      ctx.lineTo(canvasPts[i][0], canvasPts[i][1])
    }
    if (closed && canvasPts.length >= 3) {
      ctx.closePath()
    }
  }

  // 1. Bordillo exterior oscuro con uniones redondeadas limpias (sin cuernos ni muescas en ángulos agudos)
  tracePath()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = widthM + Math.max(1.2, 2.4 * invScale)
  ctx.strokeStyle = isSelected ? '#E5A93C' : '#07090D'
  ctx.stroke()

  // 2. Superficie base según skin/tipo
  const resolved =
    skinKey === 'none'
      ? 'none'
      : skinKey ||
        (roadType === 'ruta_skate'
          ? 'via_skate'
          : roadType === 'acceso_servicio'
            ? 'via_servicio'
            : 'via_adoquin')

  const baseColor =
    resolved === 'via_skate'
      ? '#1B2A38'
      : resolved === 'via_servicio'
        ? '#1C1D22'
        : resolved === 'none'
          ? '#2A3242'
          : '#2A2825'

  tracePath()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.lineWidth = widthM
  ctx.strokeStyle = baseColor
  ctx.stroke()

  // 3. Línea central continua a lo largo de toda la polilínea (incluidas curvas)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'butt'
  if (resolved === 'via_adoquin') {
    tracePath()
    ctx.strokeStyle = 'rgba(148,163,184,0.18)'
    ctx.lineWidth = Math.max(0.6, widthM * 0.08)
    ctx.stroke()
  } else if (resolved === 'via_skate') {
    tracePath()
    ctx.strokeStyle = 'rgba(56,189,248,0.45)'
    ctx.lineWidth = Math.max(0.7, widthM * 0.1)
    ctx.setLineDash([6, 5])
    ctx.stroke()
    ctx.setLineDash([])
  } else if (resolved === 'via_servicio') {
    tracePath()
    ctx.strokeStyle = 'rgba(251,146,60,0.42)'
    ctx.lineWidth = Math.max(0.7, widthM * 0.11)
    ctx.setLineDash([7, 5])
    ctx.stroke()
    ctx.setLineDash([])
  }

  // 4. Detalles por longitud acumulada a lo largo de tramos rectos y curvos
  let accumDist = 0
  let nextJointDist = 4
  let nextLampDist = 12
  let nextChevronDist = 14

  const segPts = closed && canvasPts.length >= 3 ? [...canvasPts, canvasPts[0]] : canvasPts
  for (let i = 1; i < segPts.length; i++) {
    const [x1, y1] = segPts[i - 1]
    const [x2, y2] = segPts[i]
    const dx = x2 - x1
    const dy = y2 - y1
    const segLen = Math.hypot(dx, dy)
    if (segLen < 0.4) continue
    const ux = dx / segLen
    const uy = dy / segLen
    const nx = -uy
    const ny = ux
    const segStart = accumDist
    const segEnd = accumDist + segLen

    if (resolved === 'via_adoquin') {
      // Juntas transversales cada 4m
      ctx.strokeStyle = 'rgba(11,13,17,0.45)'
      ctx.lineWidth = 0.7
      while (nextJointDist < segEnd) {
        const localD = nextJointDist - segStart
        if (localD >= 0) {
          const px = x1 + ux * localD
          const py = y1 + uy * localD
          ctx.beginPath()
          ctx.moveTo(px - nx * (widthM * 0.48), py - ny * (widthM * 0.48))
          ctx.lineTo(px + nx * (widthM * 0.48), py + ny * (widthM * 0.48))
          ctx.stroke()
        }
        nextJointDist += 4
      }

      // Luminarias discretas cada 24m (sin parecer vértices activos)
      const lampOffset = widthM * 0.41
      ctx.fillStyle = 'rgba(229,169,60,0.36)'
      while (nextLampDist < segEnd - 2) {
        const localD = nextLampDist - segStart
        if (localD >= 0) {
          const px = x1 + ux * localD
          const py = y1 + uy * localD
          ctx.beginPath()
          ctx.arc(px + nx * lampOffset, py + ny * lampOffset, 0.9, 0, Math.PI * 2)
          ctx.arc(px - nx * lampOffset, py - ny * lampOffset, 0.9, 0, Math.PI * 2)
          ctx.fill()
        }
        nextLampDist += 24
      }
    } else if (resolved === 'via_skate') {
      // Rieles cian en bordes
      const railOff = widthM * 0.42
      ctx.strokeStyle = 'rgba(56,189,248,0.28)'
      ctx.lineWidth = Math.max(0.5, widthM * 0.07)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x1 + nx * railOff, y1 + ny * railOff)
      ctx.lineTo(x2 + nx * railOff, y2 + ny * railOff)
      ctx.moveTo(x1 - nx * railOff, y1 - ny * railOff)
      ctx.lineTo(x2 - nx * railOff, y2 - ny * railOff)
      ctx.stroke()

      // Chevrones cada 28m
      ctx.strokeStyle = 'rgba(125,211,252,0.36)'
      ctx.lineWidth = Math.max(0.6, widthM * 0.09)
      ctx.lineCap = 'butt'
      while (nextChevronDist < segEnd - 3) {
        const localD = nextChevronDist - segStart
        if (localD >= 0) {
          const px = x1 + ux * localD
          const py = y1 + uy * localD
          const cw = widthM * 0.22
          ctx.beginPath()
          ctx.moveTo(px - ux * cw + nx * cw, py - uy * cw + ny * cw)
          ctx.lineTo(px + ux * cw, py + uy * cw)
          ctx.lineTo(px - ux * cw - nx * cw, py - uy * cw - ny * cw)
          ctx.stroke()
        }
        nextChevronDist += 28
      }
    }

    accumDist = segEnd
  }

  ctx.restore()
}

export function drawProceduralLandscape(
  ctx: CanvasRenderingContext2D,
  canvasPts: number[][],
  tipo: LandscapeType,
  zoneId: string,
  densidadArboles: number,
  customColor: string | null | undefined,
  isSelected: boolean,
  invScale: number,
): void {
  if (canvasPts.length < 3) return
  ctx.save()

  const tracePoly = () => {
    ctx.beginPath()
    ctx.moveTo(canvasPts[0][0], canvasPts[0][1])
    for (let i = 1; i < canvasPts.length; i++) {
      ctx.lineTo(canvasPts[i][0], canvasPts[i][1])
    }
    ctx.closePath()
  }

  const baseFillByType: Record<LandscapeType, string> = {
    area_verde: '#13261F',
    agua: '#0D2230',
    fuente: '#102C3D',
    plaza: '#1B202A',
    terreno_estepa: '#191B21',
  }
  const strokeByType: Record<LandscapeType, string> = {
    area_verde: '#34D399',
    agua: '#38BDF8',
    fuente: '#7DD3FC',
    plaza: '#94A3B8',
    terreno_estepa: '#64748B',
  }

  const [minX, minY, maxX, maxY] = polygonBBox(canvasPts)
  const [cx, cy] = polygonCentroid(canvasPts)

  // Relleno base con degradados arquitectónicos sutiles según tipo
  tracePoly()
  if (customColor) {
    ctx.fillStyle = customColor
  } else if (tipo === 'area_verde') {
    const grad = ctx.createLinearGradient(minX, minY, maxX, maxY)
    grad.addColorStop(0, '#11251D')
    grad.addColorStop(1, '#163026')
    ctx.fillStyle = grad
  } else if (tipo === 'agua') {
    const grad = ctx.createLinearGradient(minX, minY, maxX, maxY)
    grad.addColorStop(0, '#081B29')
    grad.addColorStop(1, '#0F324A')
    ctx.fillStyle = grad
  } else if (tipo === 'fuente') {
    const rad = Math.max(10, Math.min(maxX - minX, maxY - minY) * 0.55)
    const grad = ctx.createRadialGradient(cx, cy, rad * 0.08, cx, cy, rad)
    grad.addColorStop(0, '#185375')
    grad.addColorStop(1, '#0A2233')
    ctx.fillStyle = grad
  } else {
    ctx.fillStyle = baseFillByType[tipo]
  }
  ctx.fill()

  const safeInv = Math.max(0.01, invScale)
  const screenSpan = Math.max(maxX - minX, maxY - minY) / safeInv

  if (screenSpan >= 34) {
    // Clip interno solo cuando el detalle interior es visible en pantalla
    ctx.save()
    tracePoly()
    ctx.clip()

    if (tipo === 'area_verde') {
      // Borde interior de sendero perimetral discreto
      tracePoly()
      ctx.strokeStyle = 'rgba(209,250,229,0.10)'
      ctx.lineWidth = Math.max(1.8, 6 * invScale)
      ctx.stroke()

      // Curvas topográficas suaves
      ctx.strokeStyle = 'rgba(52,211,153,0.14)'
      ctx.lineWidth = Math.max(0.5, 1.0 * invScale)
      const maxR = Math.max(maxX - minX, maxY - minY)
      const ringStep = Math.max(24, maxR / 6)
      ctx.beginPath()
      for (let r = 18; r < maxR; r += ringStep) {
        ctx.moveTo(cx + r * 1.15, cy)
        ctx.ellipse(cx, cy, r * 1.15, r * 0.78, 0.22, 0, Math.PI * 2)
      }
      ctx.stroke()

      // Arboleda arquitectónica multicapa determinista acotada para 60 FPS
      const rand = mulberry32(hashString(zoneId))
      const areaApprox = Math.max(100, (maxX - minX) * (maxY - minY))
      const targetAttempts = Math.min(60, Math.round((areaApprox / 520) * Math.max(0.12, densidadArboles)))
      const showInnerHighlight = screenSpan >= 95
      for (let i = 0; i < targetAttempts; i++) {
        const tx = minX + rand() * (maxX - minX)
        const ty = minY + rand() * (maxY - minY)
        if (!pointInPolygon(tx, ty, canvasPts)) continue
        const radius = 2.8 + rand() * 3.8
        const shOff = radius * 0.28
        // Sombra desplazada
        ctx.fillStyle = 'rgba(0,0,0,0.42)'
        ctx.beginPath()
        ctx.arc(tx + shOff, ty + shOff, radius, 0, Math.PI * 2)
        ctx.fill()
        // Corona exterior orgánica
        ctx.fillStyle = '#1C4E3A'
        ctx.beginPath()
        ctx.arc(tx, ty, radius, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = 'rgba(52,211,153,0.75)'
        ctx.lineWidth = Math.max(0.45, 0.85 * invScale)
        ctx.stroke()
        // Copa interior
        ctx.fillStyle = '#2A7255'
        ctx.beginPath()
        ctx.arc(tx - shOff * 0.2, ty - shOff * 0.2, radius * 0.62, 0, Math.PI * 2)
        ctx.fill()
        // Punto central de luz al acercar
        if (showInnerHighlight) {
          ctx.fillStyle = '#A7F3D0'
          ctx.beginPath()
          ctx.arc(tx - shOff * 0.25, ty - shOff * 0.25, Math.max(0.7, radius * 0.16), 0, Math.PI * 2)
          ctx.fill()
        }
      }
    } else if (tipo === 'agua') {
      // Doble línea de ribera / batimetría interior paralela al borde
      tracePoly()
      ctx.strokeStyle = 'rgba(56,189,248,0.16)'
      ctx.lineWidth = Math.max(3, 14 * invScale)
      ctx.stroke()
      tracePoly()
      ctx.strokeStyle = 'rgba(56,189,248,0.32)'
      ctx.lineWidth = Math.max(1.2, 4.5 * invScale)
      ctx.stroke()

      // Ondas sinusoidales en dos capas
      const spanY = Math.max(16, maxY - minY)
      const waveStep = Math.max(11, spanY / 14)
      ctx.strokeStyle = 'rgba(56,189,248,0.22)'
      ctx.lineWidth = Math.max(0.5, 1.0 * invScale)
      ctx.beginPath()
      for (let y = minY + 6; y < maxY; y += waveStep) {
        ctx.moveTo(minX, y)
        ctx.bezierCurveTo(
          minX + (maxX - minX) * 0.33,
          y - 4.2,
          minX + (maxX - minX) * 0.66,
          y + 4.2,
          maxX,
          y,
        )
      }
      ctx.stroke()

      ctx.strokeStyle = 'rgba(186,230,253,0.14)'
      ctx.lineWidth = Math.max(0.4, 0.75 * invScale)
      ctx.beginPath()
      for (let y = minY + 6 + waveStep * 0.5; y < maxY; y += waveStep * 1.5) {
        const segX1 = minX + (maxX - minX) * 0.14
        const segX2 = minX + (maxX - minX) * 0.86
        ctx.moveTo(segX1, y)
        ctx.bezierCurveTo(
          segX1 + (segX2 - segX1) * 0.33,
          y + 2.8,
          segX1 + (segX2 - segX1) * 0.66,
          y - 2.8,
          segX2,
          y,
        )
      }
      ctx.stroke()

      // Reflejos especulares finos
      const rand = mulberry32(hashString(zoneId) ^ 0x55aa)
      ctx.strokeStyle = 'rgba(224,242,254,0.28)'
      ctx.lineWidth = Math.max(0.45, 0.9 * invScale)
      ctx.beginPath()
      for (let i = 0; i < 14; i++) {
        const rx = minX + rand() * (maxX - minX)
        const ry = minY + rand() * (maxY - minY)
        if (!pointInPolygon(rx, ry, canvasPts)) continue
        const rLen = 4 + rand() * 9
        ctx.moveTo(rx - rLen * 0.5, ry)
        ctx.lineTo(rx + rLen * 0.5, ry)
      }
      ctx.stroke()
    } else if (tipo === 'fuente') {
      // Brocal de piedra perimetral interior
      tracePoly()
      ctx.strokeStyle = 'rgba(148,163,184,0.38)'
      ctx.lineWidth = Math.max(2, 7.5 * invScale)
      ctx.stroke()

      const maxR = Math.min(maxX - minX, maxY - minY) * 0.42
      // Ejes en cruz sutiles
      ctx.strokeStyle = 'rgba(186,230,253,0.18)'
      ctx.lineWidth = Math.max(0.45, 0.9 * invScale)
      ctx.beginPath()
      ctx.moveTo(cx - maxR, cy)
      ctx.lineTo(cx + maxR, cy)
      ctx.moveTo(cx, cy - maxR)
      ctx.lineTo(cx, cy + maxR)
      ctx.stroke()

      // Ondas concéntricas escalonadas
      for (let k = 1; k <= 4; k++) {
        ctx.strokeStyle = `rgba(125,211,252,${0.62 - k * 0.11})`
        ctx.lineWidth = Math.max(0.5, 1.15 * invScale)
        ctx.beginPath()
        ctx.arc(cx, cy, (maxR * k) / 4, 0, Math.PI * 2)
        ctx.stroke()
      }
      // Núcleo luminoso
      ctx.fillStyle = '#E0F2FE'
      ctx.beginPath()
      ctx.arc(cx, cy, Math.max(1.8, maxR * 0.13), 0, Math.PI * 2)
      ctx.fill()
    } else if (tipo === 'plaza') {
      // Bordillo interior arquitectónico
      tracePoly()
      ctx.strokeStyle = 'rgba(148,163,184,0.22)'
      ctx.lineWidth = Math.max(1.6, 5 * invScale)
      ctx.stroke()

      if (5 / safeInv >= 6) {
        const startX = Math.floor(minX / 5) * 5
        const startY = Math.floor(minY / 5) * 5
        // Baldosas alternadas sutiles (#191F2A / #1E2634)
        for (let x = startX; x <= maxX; x += 5) {
          const xi = Math.round(x / 5)
          for (let y = startY; y <= maxY; y += 5) {
            const yi = Math.round(y / 5)
            ctx.fillStyle = (xi + yi) % 2 === 0 ? '#191F2A' : '#1E2634'
            ctx.fillRect(x, y, 5, 5)
          }
        }
        // Juntas finas cada 5m
        ctx.strokeStyle = 'rgba(148,163,184,0.18)'
        ctx.lineWidth = Math.max(0.4, 0.8 * invScale)
        ctx.beginPath()
        for (let x = startX; x <= maxX; x += 5) {
          ctx.moveTo(x, minY)
          ctx.lineTo(x, maxY)
        }
        for (let y = startY; y <= maxY; y += 5) {
          ctx.moveTo(minX, y)
          ctx.lineTo(maxX, y)
        }
        ctx.stroke()
      }
    } else if (tipo === 'terreno_estepa') {
      // Curvas de nivel topográficas suaves en 2 pesos
      const maxR = Math.max(maxX - minX, maxY - minY)
      const stepR = Math.max(18, maxR / 8)
      for (let idx = 1; idx <= 8; idx++) {
        const r = idx * stepR
        const isMajor = idx % 2 === 0
        ctx.strokeStyle = isMajor ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.11)'
        ctx.lineWidth = (isMajor ? 1.1 : 0.65) * invScale
        ctx.beginPath()
        ctx.ellipse(cx, cy, r * 1.12, r * 0.68, -0.28, 0, Math.PI * 2)
        ctx.stroke()
      }
      // Punteado mineral sutil
      const rand = mulberry32(hashString(zoneId))
      ctx.fillStyle = 'rgba(148,163,184,0.24)'
      for (let i = 0; i < 42; i++) {
        const tx = minX + rand() * (maxX - minX)
        const ty = minY + rand() * (maxY - minY)
        if (!pointInPolygon(tx, ty, canvasPts)) continue
        ctx.fillRect(tx, ty, 1.8, 1.8)
      }
    }

    ctx.restore() // quitar clip
  }

  // Borde perimetral nítido
  tracePoly()
  ctx.strokeStyle = isSelected ? '#E5A93C' : strokeByType[tipo]
  ctx.lineWidth = (isSelected ? 3.2 : tipo === 'fuente' ? 2.4 : 1.7) * invScale
  ctx.stroke()

  ctx.restore()
}
