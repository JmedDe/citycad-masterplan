import type { PatternType } from '../types/masterplan'

const patternCache = new Map<string, HTMLCanvasElement>()

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return `rgba(229,169,60,${alpha})`
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

export function getHatchPatternCanvas(
  baseHex: string,
  pattern: PatternType,
  alpha = 0.22,
): HTMLCanvasElement {
  const key = `dark|${baseHex}|${pattern}|${alpha}`
  const existing = patternCache.get(key)
  if (existing) return existing

  const size = pattern === 'dots' ? 16 : 22
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = hexToRgba(baseHex, alpha)
  ctx.fillRect(0, 0, size, size)

  ctx.strokeStyle = hexToRgba(baseHex, Math.min(0.68, alpha + 0.35))
  ctx.fillStyle = hexToRgba(baseHex, Math.min(0.72, alpha + 0.38))
  ctx.lineWidth = 1.4

  if (pattern === 'diagonal') {
    ctx.beginPath()
    ctx.moveTo(-2, size + 2)
    ctx.lineTo(size + 2, -2)
    ctx.moveTo(-2, 2)
    ctx.lineTo(2, -2)
    ctx.moveTo(size - 2, size + 2)
    ctx.lineTo(size + 2, size - 2)
    ctx.stroke()
  } else if (pattern === 'cross') {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(size, size)
    ctx.moveTo(size, 0)
    ctx.lineTo(0, size)
    ctx.stroke()
  } else if (pattern === 'dots') {
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, 1.8, 0, Math.PI * 2)
    ctx.fill()
  } else if (pattern === 'construction') {
    ctx.lineWidth = 2.6
    ctx.beginPath()
    ctx.moveTo(-4, size + 4)
    ctx.lineTo(size + 4, -4)
    ctx.moveTo(-4, 4)
    ctx.lineTo(4, -4)
    ctx.moveTo(size - 4, size + 4)
    ctx.lineTo(size + 4, size - 4)
    ctx.stroke()
  }

  patternCache.set(key, canvas)
  return canvas
}
