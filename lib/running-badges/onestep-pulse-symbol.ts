/** OneStep circular pulse symbol — filled disk with a heartbeat cutout. */

export const ONESTEP_PULSE_VIEWBOX = 100

const CIRCLE = { cx: 50, cy: 50, r: 49.2 }

/** Upper edge of the pulse cutout, left to right. Measured from the OneStep mark. */
const PULSE_TOP: Array<[number, number]> = [
  [-2, 51.8],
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
  [102, 51.8],
]

/** Lower edge of the pulse cutout, left to right. */
const PULSE_BOTTOM: Array<[number, number]> = [
  [-2, 59.0],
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
  [102, 58.9],
]

function pulseCutoutPath(): string {
  const top = PULSE_TOP.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join(' ')
  const bottom = [...PULSE_BOTTOM]
    .reverse()
    .map(([x, y]) => `L${x} ${y}`)
    .join(' ')
  return `${top} ${bottom} Z`
}

export function onestepPulseSvgMarkup(options?: {
  color?: string
  size?: number
  className?: string
}): string {
  const color = options?.color ?? '#FFFFFF'
  const size = options?.size
  const className = options?.className ? ` class="${options.className}"` : ''
  const sizeAttr = size ? ` width="${size}" height="${size}"` : ''
  const circle = `M${CIRCLE.cx} ${CIRCLE.cy - CIRCLE.r} A${CIRCLE.r} ${CIRCLE.r} 0 1 1 ${CIRCLE.cx - 0.01} ${CIRCLE.cy - CIRCLE.r} Z`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${sizeAttr}${className} aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${circle} ${pulseCutoutPath()}"/></svg>`
}

export function drawOnestepPulseSymbol(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  const scale = size / ONESTEP_PULSE_VIEWBOX
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(scale, scale)
  ctx.beginPath()
  ctx.arc(CIRCLE.cx, CIRCLE.cy, CIRCLE.r, 0, Math.PI * 2)
  ctx.moveTo(PULSE_TOP[0][0], PULSE_TOP[0][1])
  for (let i = 1; i < PULSE_TOP.length; i += 1) {
    ctx.lineTo(PULSE_TOP[i][0], PULSE_TOP[i][1])
  }
  for (let i = PULSE_BOTTOM.length - 1; i >= 0; i -= 1) {
    ctx.lineTo(PULSE_BOTTOM[i][0], PULSE_BOTTOM[i][1])
  }
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill('evenodd')
  ctx.restore()
}
