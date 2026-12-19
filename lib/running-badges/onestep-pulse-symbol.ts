/** OneStep circular pulse symbol — filled disk with a heartbeat cutout. */

export const ONESTEP_PULSE_VIEWBOX = 100

const CIRCLE = { cx: 50, cy: 50, r: 49.2 }

/** Upper edge of the pulse cutout, left to right. Measured from the OneStep mark. */
const PULSE_TOP: Array<[number, number]> = [
  [0, 51.8],
  [28.1, 51.8],
  [31.2, 43.4],
  [34.3, 33.3],
  [37.4, 22.8],
  [40.5, 12.4],
  [41.5, 10.1],
  [43.6, 19.2],
  [46.7, 32.4],
  [49.7, 46.0],
  [51.8, 55.1],
  [53.9, 54.7],
  [56.9, 45.8],
  [59.0, 39.8],
  [62.1, 33.5],
  [65.2, 39.6],
  [68.3, 45.8],
  [71.4, 51.8],
  [100, 51.8],
]

/** Lower edge of the pulse cutout, left to right. */
const PULSE_BOTTOM: Array<[number, number]> = [
  [0, 59.0],
  [33.3, 59.0],
  [36.4, 50.4],
  [39.5, 40.3],
  [40.5, 39.3],
  [42.5, 48.7],
  [45.6, 63.1],
  [48.7, 77.4],
  [50.8, 86.1],
  [52.8, 79.8],
  [55.9, 70.5],
  [59.0, 61.4],
  [62.1, 52.5],
  [64.2, 53.9],
  [67.2, 59.0],
  [100, 58.9],
]

function pulseCutoutPath(leftX: number, rightX: number): string {
  const top = PULSE_TOP.map(([x, y], index) => {
    const px = index === 0 ? leftX : index === PULSE_TOP.length - 1 ? rightX : x
    return `${index === 0 ? 'M' : 'L'}${px} ${y}`
  }).join(' ')
  const bottom = [...PULSE_BOTTOM]
    .reverse()
    .map(([x, y], index, points) => {
      const px = index === 0 ? rightX : index === points.length - 1 ? leftX : x
      return `L${px} ${y}`
    })
    .join(' ')
  return `${top} ${bottom} Z`
}

function circleEvenOddPath(): string {
  const { cx, cy, r } = CIRCLE
  return `M ${cx - r} ${cy} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0`
}

function safeSvgId(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '')
  return cleaned || 'onestep-pulse-clip'
}

export function onestepPulseSvgMarkup(options?: {
  color?: string
  size?: number
  className?: string
  clipId?: string
}): string {
  const color = options?.color ?? '#FFFFFF'
  const size = options?.size
  const className = options?.className ? ` class="${options.className}"` : ''
  const sizeAttr = size ? ` width="${size}" height="${size}"` : ''
  const clipId = safeSvgId(options?.clipId ?? 'onestep-pulse-clip')
  const maskId = `${clipId}-mask`
  const cutout = pulseCutoutPath(0, ONESTEP_PULSE_VIEWBOX)

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${sizeAttr}${className} aria-hidden="true"><defs><clipPath id="${clipId}" clipPathUnits="userSpaceOnUse"><circle cx="${CIRCLE.cx}" cy="${CIRCLE.cy}" r="${CIRCLE.r}"/></clipPath><mask id="${maskId}" maskUnits="userSpaceOnUse"><rect width="100" height="100" fill="#000"/><circle cx="${CIRCLE.cx}" cy="${CIRCLE.cy}" r="${CIRCLE.r}" fill="#fff"/><path d="${cutout}" fill="#000" stroke="#000" stroke-width="0.4" stroke-linecap="butt" stroke-linejoin="miter"/></mask></defs><path fill-rule="evenodd" fill="${color}" clip-path="url(#${clipId})" mask="url(#${maskId})" stroke="none" stroke-linecap="butt" d="${circleEvenOddPath()} ${cutout}"/></svg>`
}

function tracePulseCutout(
  ctx: CanvasRenderingContext2D,
  leftX: number,
  rightX: number,
) {
  ctx.beginPath()
  ctx.moveTo(leftX, PULSE_TOP[0][1])
  for (let i = 1; i < PULSE_TOP.length - 1; i += 1) {
    ctx.lineTo(PULSE_TOP[i][0], PULSE_TOP[i][1])
  }
  ctx.lineTo(rightX, PULSE_TOP[PULSE_TOP.length - 1][1])
  ctx.lineTo(rightX, PULSE_BOTTOM[PULSE_BOTTOM.length - 1][1])
  for (let i = PULSE_BOTTOM.length - 2; i >= 1; i -= 1) {
    ctx.lineTo(PULSE_BOTTOM[i][0], PULSE_BOTTOM[i][1])
  }
  ctx.lineTo(leftX, PULSE_BOTTOM[0][1])
  ctx.closePath()
}

function createSymbolCanvas(pixelSize: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = pixelSize
  canvas.height = pixelSize
  return canvas
}

export function drawOnestepPulseSymbol(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  const leftX = CIRCLE.cx - CIRCLE.r - 2
  const rightX = CIRCLE.cx + CIRCLE.r + 2
  const pixelSize = Math.max(2, Math.ceil(size))
  const layer = createSymbolCanvas(pixelSize)
  const layerCtx = layer?.getContext('2d') ?? null
  const target = layerCtx ?? ctx
  const scale = (layerCtx ? pixelSize : size) / ONESTEP_PULSE_VIEWBOX

  target.save()
  if (!layerCtx) {
    target.translate(cx - size / 2, cy - size / 2)
  }
  target.scale(scale, scale)
  target.beginPath()
  target.arc(CIRCLE.cx, CIRCLE.cy, CIRCLE.r, 0, Math.PI * 2)
  target.clip()
  target.beginPath()
  target.arc(CIRCLE.cx, CIRCLE.cy, CIRCLE.r, 0, Math.PI * 2)
  target.fillStyle = color
  target.fill()
  target.globalCompositeOperation = 'destination-out'
  target.lineCap = 'butt'
  target.lineJoin = 'miter'
  tracePulseCutout(target, leftX, rightX)
  target.fillStyle = '#000'
  target.fill()
  target.restore()

  if (layer && layerCtx) {
    ctx.drawImage(layer, cx - size / 2, cy - size / 2, size, size)
  }
}
