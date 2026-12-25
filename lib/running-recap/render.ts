import { drawOnestepPulseSymbol } from '@/lib/running-badges/onestep-pulse-symbol'
import {
  RECAP_DEFAULT_ACCENT,
  RECAP_DEFAULT_THEME,
  RECAP_DEFAULT_VERSION,
  formatRecapAvgPace,
  formatRecapDelta,
  formatRecapDeltaEn,
  formatRecapKm,
  formatRecapMonthEn,
  formatRecapTotalTime,
  previousRecapMonthKey,
  recapAccentColor,
} from '@/lib/running-recap/format'
import type {
  MonthlyRecapAccentId,
  MonthlyRecapRenderOptions,
  MonthlyRecapTextThemeId,
  MonthlyRecapVersionId,
  MonthlyRunningRecap,
} from '@/lib/running-recap/types'

export const RECAP_CARD_WIDTH = 1080
export const RECAP_CARD_HEIGHT = 1920

const BG = '#090D12'
const LIME = '#A3E635'
const WHITE = '#FFFFFF'

/* ── 1번 클래식 리캡 (기존 그대로 · 불투명 다크 + 라임 한글) ──────────────── */

function cssFont(variable: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return value ? `${value}, ${fallback}` : fallback
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let next = text
  while (next.length > 1 && ctx.measureText(`${next}…`).width > maxWidth) {
    next = next.slice(0, -1)
  }
  return `${next}…`
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const chars = [...text]
  const lines: string[] = []
  let current = ''
  for (const char of chars) {
    const next = current + char
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current)
      current = char
    } else {
      current = next
    }
  }
  if (current) lines.push(current)
  return lines
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function drawHeaderCapsule(ctx: CanvasRenderingContext2D, sans: string) {
  const label = 'MONTHLY RUNNING RECAP'
  ctx.font = `700 22px ${sans}`
  const textWidth = ctx.measureText(label).width
  const padX = 22
  const height = 44
  const x = 72
  const y = 104
  const width = textWidth + padX * 2
  roundRect(ctx, x, y, width, height, height / 2)
  ctx.fillStyle = 'rgba(163,230,53,0.12)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(163,230,53,0.55)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = LIME
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + padX, y + height / 2 + 1)
  ctx.textBaseline = 'alphabetic'
}

function drawGearSection(
  ctx: CanvasRenderingContext2D,
  recap: MonthlyRunningRecap,
  sans: string,
) {
  const hasBadge = Boolean(recap.badgeTitle)
  const hasShoe = Boolean(recap.shoeName)
  const x = 72
  const y = 1100
  const width = RECAP_CARD_WIDTH - 144

  if (!hasBadge && !hasShoe) {
    ctx.fillStyle = 'rgba(163,230,53,0.08)'
    ctx.fillRect(x, y, width, 92)
    ctx.strokeStyle = 'rgba(163,230,53,0.28)'
    ctx.lineWidth = 2
    ctx.strokeRect(x, y, width, 92)
    ctx.fillStyle = 'rgba(255,255,255,0.62)'
    ctx.font = `600 26px ${sans}`
    ctx.fillText('이번 달 대표 뱃지와 러닝화 기록이 아직 없습니다', x + 32, y + 56)
    return
  }

  const height = hasBadge && hasShoe ? 280 : hasBadge && recap.badgeSubtitle ? 176 : 136
  ctx.fillStyle = 'rgba(163,230,53,0.08)'
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = 'rgba(163,230,53,0.28)'
  ctx.lineWidth = 2
  ctx.strokeRect(x, y, width, height)

  let cursor = y + 52
  if (hasBadge) {
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.font = `600 24px ${sans}`
    ctx.fillText('이번 달 대표 뱃지', x + 32, cursor)
    ctx.fillStyle = LIME
    ctx.font = `800 44px ${sans}`
    ctx.fillText(fitText(ctx, recap.badgeTitle ?? '', width - 64), x + 32, cursor + 56)
    if (recap.badgeSubtitle) {
      ctx.fillStyle = 'rgba(255,255,255,0.7)'
      ctx.font = `600 28px ${sans}`
      ctx.fillText(fitText(ctx, recap.badgeSubtitle, width - 64), x + 32, cursor + 100)
    }
    cursor += hasShoe ? 164 : 0
  }

  if (hasShoe) {
    const shoeY = hasBadge ? cursor : y + 52
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.font = `600 24px ${sans}`
    ctx.fillText('가장 많이 신은 러닝화', x + 32, shoeY)
    ctx.fillStyle = WHITE
    ctx.font = `700 34px ${sans}`
    const shoeLines = wrapText(ctx, recap.shoeName ?? '', width - 64)
    ctx.fillText(shoeLines[0] ?? '', x + 32, shoeY + 48)
  }
}

function drawStatBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  label: string,
  value: string,
  sans: string,
) {
  ctx.fillStyle = 'rgba(163,230,53,0.08)'
  ctx.fillRect(x, y, w, 168)
  ctx.strokeStyle = 'rgba(163,230,53,0.28)'
  ctx.lineWidth = 2
  ctx.strokeRect(x, y, w, 168)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = `600 26px ${sans}`
  ctx.fillText(label, x + 28, y + 48)
  ctx.fillStyle = WHITE
  ctx.font = `800 48px ${sans}`
  ctx.fillText(value, x + 28, y + 118)
}

function renderClassicRecap(ctx: CanvasRenderingContext2D, recap: MonthlyRunningRecap): void {
  const sans = cssFont('--font-noto-sans-kr', '"Noto Sans KR", sans-serif')

  ctx.fillStyle = BG
  ctx.fillRect(0, 0, RECAP_CARD_WIDTH, RECAP_CARD_HEIGHT)

  const glow = ctx.createRadialGradient(860, 220, 40, 860, 220, 520)
  glow.addColorStop(0, 'rgba(163,230,53,0.22)')
  glow.addColorStop(1, 'rgba(163,230,53,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, RECAP_CARD_WIDTH, RECAP_CARD_HEIGHT)

  ctx.fillStyle = LIME
  ctx.fillRect(0, 0, 18, RECAP_CARD_HEIGHT)

  drawHeaderCapsule(ctx, sans)

  ctx.fillStyle = WHITE
  ctx.font = `800 64px ${sans}`
  ctx.fillText(recap.monthLabel, 72, 280)
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.font = `600 32px ${sans}`
  ctx.fillText(fitText(ctx, `${recap.memberName}의 한 달`, RECAP_CARD_WIDTH - 144), 72, 332)

  ctx.fillStyle = 'rgba(255,255,255,0.45)'
  ctx.font = `600 24px ${sans}`
  ctx.fillText('TOTAL DISTANCE', 72, 430)
  ctx.fillStyle = LIME
  ctx.font = `900 148px ${sans}`
  const distanceText = formatRecapKm(recap.totalKm)
  const distanceWidth = ctx.measureText(distanceText).width
  ctx.fillText(distanceText, 72, 575)
  ctx.font = `800 48px ${sans}`
  ctx.fillText('km', 72 + distanceWidth + 14, 575)

  ctx.fillStyle = WHITE
  ctx.font = `700 36px ${sans}`
  ctx.fillText(`지난 달 대비  ${formatRecapDelta(recap.deltaKm)}`, 72, 640)

  const gap = 24
  const blockW = (RECAP_CARD_WIDTH - 72 * 2 - gap) / 2
  drawStatBlock(ctx, 72, 700, blockW, '러닝 횟수', `${recap.runCount}회`, sans)
  drawStatBlock(ctx, 72 + blockW + gap, 700, blockW, '최장 거리', `${formatRecapKm(recap.longestKm)} km`, sans)
  drawStatBlock(
    ctx,
    72,
    892,
    blockW,
    '이번 달 순위',
    recap.rank ? `${recap.rank}위` : '순위 없음',
    sans,
  )
  drawStatBlock(
    ctx,
    72 + blockW + gap,
    892,
    blockW,
    '상위 비율',
    recap.topPercent ? `상위 ${recap.topPercent}%` : '순위 없음',
    sans,
  )

  drawGearSection(ctx, recap, sans)

  drawOnestepPulseSymbol(ctx, 118, 1768, 64, LIME)
  ctx.fillStyle = WHITE
  ctx.font = `800 32px ${sans}`
  ctx.fillText('ONE STEP', 168, 1760)
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = `600 22px ${sans}`
  ctx.fillText('잘 뛰기 위해, 오늘도 한 걸음씩.', 168, 1798)
  ctx.fillStyle = LIME
  ctx.font = `700 22px ${sans}`
  ctx.fillText('onesteptc.com', 168, 1836)
}

/* ── 추가 버전(2~4) 공통 헬퍼 — 스티커(run-sticker-canvas.ts)와 같은 미니멀 영문 톤 ── */

type Ctx = CanvasRenderingContext2D
type Align = 'left' | 'center' | 'right'

type RecapDraw = {
  ctx: Ctx
  recap: MonthlyRunningRecap
  W: number
  H: number
  body: string
  theme: MonthlyRecapTextThemeId
  fg: string
  shadow: string
  /** 투명 버전에만 얕은 글자 그림자 (불투명 다크 배경에는 그림자 없음) */
  shadowed: boolean
  accent: string
  distance: string
  runs: string
  pace: string
  time: string
  deltaEn: string
  prevMonthShort: string
  monthUpper: string
  monthShort: string
}

function font(d: RecapDraw, weight: number, size: number): string {
  return `${weight} ${size}px ${d.body}`
}

function ink(d: RecapDraw, alpha = 1): string {
  return d.theme === 'white' ? `rgba(255,255,255,${alpha})` : `rgba(10,15,20,${alpha})`
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace('#', '')
  return [
    parseInt(raw.slice(0, 2), 16) || 0,
    parseInt(raw.slice(2, 4), 16) || 0,
    parseInt(raw.slice(4, 6), 16) || 0,
  ]
}

function accentInk(d: RecapDraw, alpha = 1): string {
  const [r, g, b] = hexToRgb(d.accent)
  return `rgba(${r},${g},${b},${alpha})`
}

/** 포인트 컬러 글자·점 — 밝은 사진(블랙 테마)에서는 먹색을 섞어 더 또렷하게 */
function accentReadable(d: RecapDraw, alpha = 1): string {
  if (d.theme === 'white') return accentInk(d, alpha)
  const [r, g, b] = hexToRgb(d.accent)
  const mix = (c: number) => Math.round(c * 0.68 + 10 * 0.32)
  return `rgba(${mix(r)},${mix(g)},${mix(b)},${alpha})`
}

function tracked(ctx: Ctx, spacing: number, fn: () => void): void {
  const c = ctx as Ctx & { letterSpacing?: string }
  const prev = c.letterSpacing
  c.letterSpacing = `${spacing}px`
  try {
    fn()
  } finally {
    c.letterSpacing = prev ?? '0px'
  }
}

const bodyFontCache = new WeakMap<Ctx, string>()
function getBodyFont(ctx: Ctx): string {
  const cached = bodyFontCache.get(ctx)
  if (cached) return cached
  let fam = 'sans-serif'
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    fam = getComputedStyle(document.body).fontFamily || 'sans-serif'
  }
  bodyFontCache.set(ctx, fam)
  return fam
}

function fitSize(
  ctx: Ctx,
  text: string,
  weight: number,
  baseSize: number,
  family: string,
  maxWidth: number,
  minSize = 20,
): number {
  let size = baseSize
  ctx.save()
  ctx.font = `${weight} ${size}px ${family}`
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 2
    ctx.font = `${weight} ${size}px ${family}`
  }
  ctx.restore()
  return size
}

type TextOpts = {
  font: string
  color?: string
  align?: Align
  baseline?: CanvasTextBaseline
  spacing?: number
  shadow?: boolean
}

function drawText(d: RecapDraw, text: string, x: number, y: number, opts: TextOpts): number {
  const { ctx } = d
  ctx.save()
  ctx.font = opts.font
  ctx.textAlign = opts.align ?? 'center'
  ctx.textBaseline = opts.baseline ?? 'alphabetic'
  ctx.fillStyle = opts.color ?? d.fg
  if (opts.shadow ?? d.shadowed) {
    ctx.shadowColor = d.shadow
    ctx.shadowBlur = d.theme === 'white' ? 10 : 8
    ctx.shadowOffsetY = d.theme === 'white' ? 2 : 1
  }
  let width = 0
  const run = () => {
    ctx.fillText(text, x, y)
    width = ctx.measureText(text).width
  }
  if (opts.spacing) tracked(ctx, opts.spacing, run)
  else run()
  ctx.restore()
  return width
}

function fillCircle(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function fillBar(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
  ctx.save()
  ctx.globalAlpha = alpha
  roundRect(ctx, x, y, w, h, h / 2)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

function hairline(d: RecapDraw, x1: number, x2: number, y: number, alpha = 0.22): void {
  const { ctx } = d
  ctx.save()
  ctx.strokeStyle = ink(d, alpha)
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
  ctx.restore()
}

type Seg = {
  text: string
  font: string
  color: string
  spacing?: number
  ml?: number
  mr?: number
}

function segWidth(ctx: Ctx, seg: Seg): number {
  ctx.save()
  ctx.font = seg.font
  let w = 0
  if (seg.spacing) tracked(ctx, seg.spacing, () => { w = ctx.measureText(seg.text).width })
  else w = ctx.measureText(seg.text).width
  ctx.restore()
  return w
}

function segsWidth(ctx: Ctx, segs: Seg[]): number {
  return segs.reduce((sum, s) => sum + (s.ml ?? 0) + segWidth(ctx, s) + (s.mr ?? 0), 0)
}

function segLabel(d: RecapDraw, text: string, size: number, scale: number): Seg {
  return {
    text,
    font: font(d, 500, Math.round(size * scale)),
    color: ink(d, 0.62),
    spacing: Math.round(size * 0.13 * scale),
    mr: Math.round(8 * scale),
  }
}

function segValue(d: RecapDraw, text: string, size: number, scale: number): Seg {
  return { text, font: font(d, 600, Math.round(size * scale)), color: d.fg }
}

function dotSeg(d: RecapDraw, size: number, scale: number): Seg {
  return {
    text: '·',
    font: font(d, 400, Math.round(size * scale)),
    color: accentReadable(d, 0.9),
    ml: Math.round(13 * scale),
    mr: Math.round(13 * scale),
  }
}

function drawSegRow(
  d: RecapDraw,
  build: (scale: number) => Seg[],
  x: number,
  y: number,
  opts: { align?: Align; maxWidth?: number } = {},
): number {
  const { ctx } = d
  let segs = build(1)
  let total = segsWidth(ctx, segs)
  if (opts.maxWidth && total > opts.maxWidth) {
    const scale = Math.max(0.5, opts.maxWidth / total)
    segs = build(scale)
    total = segsWidth(ctx, segs)
  }
  const align = opts.align ?? 'left'
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  for (const s of segs) {
    cursor += s.ml ?? 0
    cursor += drawText(d, s.text, cursor, y, {
      font: s.font,
      color: s.color,
      align: 'left',
      spacing: s.spacing,
    })
    cursor += s.mr ?? 0
  }
  return total
}

function buildRecapDraw(
  ctx: Ctx,
  recap: MonthlyRunningRecap,
  options: MonthlyRecapRenderOptions,
): RecapDraw {
  const theme = options.theme
  const month = formatRecapMonthEn(recap.monthKey)
  const prevMonthShort = formatRecapMonthEn(previousRecapMonthKey(recap.monthKey)).short.split(' ')[0]
  return {
    ctx,
    recap,
    W: RECAP_CARD_WIDTH,
    H: RECAP_CARD_HEIGHT,
    body: getBodyFont(ctx),
    theme,
    fg: theme === 'white' ? '#FFFFFF' : '#0A0F14',
    shadow: theme === 'white' ? 'rgba(2,6,23,0.55)' : 'rgba(255,255,255,0.9)',
    shadowed: options.version !== 'minimalEn',
    accent: recapAccentColor(options.accent),
    distance: formatRecapKm(recap.totalKm),
    runs: String(recap.runCount),
    pace: formatRecapAvgPace(recap.avgPaceSecPerKm),
    time: formatRecapTotalTime(recap.totalSeconds),
    deltaEn: formatRecapDeltaEn(recap.deltaKm),
    prevMonthShort,
    monthUpper: month.upper,
    monthShort: month.short,
  }
}

/* ── 2번 미니멀 영문 다크 — 불투명 다크 · 큰 제목/박스 없이 정돈된 영문 통계 ── */

function drawMinimalEn(d: RecapDraw): void {
  const { ctx } = d
  const x = 84
  const right = 996

  // 불투명 다크 배경
  ctx.fillStyle = BG
  ctx.fillRect(0, 0, d.W, d.H)

  // 상단: 작은 포인트 점 + DECEMBER 2026
  fillCircle(ctx, x + 6, 178, 6, d.accent)
  drawText(d, d.monthUpper, x + 26, 186, {
    font: font(d, 500, 28),
    color: ink(d, 0.72),
    align: 'left',
    spacing: 6,
  })

  // DISTANCE — 큰 거리 숫자(포인트 컬러) + 작은 km
  drawText(d, 'DISTANCE', x, 610, {
    font: font(d, 500, 24),
    color: ink(d, 0.62),
    align: 'left',
    spacing: 4.5,
  })
  const valueSize = fitSize(ctx, d.distance, 600, 220, d.body, 640, 96)
  ctx.save()
  ctx.font = font(d, 600, valueSize)
  const distanceW = ctx.measureText(d.distance).width
  ctx.restore()
  drawText(d, d.distance, x, 860, {
    font: font(d, 600, valueSize),
    color: accentReadable(d, 1),
    align: 'left',
  })
  drawText(d, 'km', x + distanceW + 18, 860, {
    font: font(d, 500, 60),
    color: ink(d, 0.78),
    align: 'left',
  })

  // 얇은 포인트 강조선
  fillBar(ctx, x, 906, 64, 6, d.accent, 0.95)

  // 지난 달 대비 한 줄
  fillCircle(ctx, x + 5, 968, 5, d.accent)
  drawText(d, `${d.deltaEn} vs ${d.prevMonthShort}`, x + 24, 978, {
    font: font(d, 500, 28),
    color: ink(d, 0.7),
    align: 'left',
    spacing: 1.5,
  })

  hairline(d, x, right, 1150, 0.16)

  // 3열 통계 — RUNS · AVG PACE · TIME
  const cols: { label: string; value: string; x: number; maxW: number }[] = [
    { label: 'RUNS', value: d.runs, x, maxW: 190 },
    { label: 'AVG PACE', value: d.pace, x: 420, maxW: 310 },
    { label: 'TIME', value: d.time, x: 770, maxW: 226 },
  ]
  for (const c of cols) {
    drawText(d, c.label, c.x, 1244, {
      font: font(d, 500, 22),
      color: ink(d, 0.62),
      align: 'left',
      spacing: 4,
    })
    const size = fitSize(ctx, c.value, 600, 64, d.body, c.maxW, 34)
    drawText(d, c.value, c.x, 1330, {
      font: font(d, 600, size),
      color: ink(d, 0.96),
      align: 'left',
    })
  }

  // 하단 브랜드 — 작은 심볼 + ONESTEP · onesteptc.com
  drawOnestepPulseSymbol(ctx, x + 22, 1760, 44, d.accent)
  drawText(d, 'ONESTEP', x + 56, 1770, {
    font: font(d, 500, 22),
    color: ink(d, 0.6),
    align: 'left',
    spacing: 6,
  })
  drawText(d, 'onesteptc.com', right, 1770, {
    font: font(d, 500, 20),
    color: ink(d, 0.42),
    align: 'right',
    spacing: 1,
  })
}

/* ── 3번 투명 오버레이 (세로형) — α=0 · 사진 한쪽에 툭 얹는 세로 블록 ─────── */

function drawOverlayVertical(d: RecapDraw): void {
  const { ctx } = d
  const x = 84

  // 작은 점 + DEC 2026
  fillCircle(ctx, x + 6, 1044, 6, accentReadable(d, 0.95))
  drawText(d, d.monthShort, x + 26, 1052, {
    font: font(d, 500, 26),
    color: ink(d, 0.74),
    align: 'left',
    spacing: 4,
  })

  // DISTANCE
  drawText(d, 'DISTANCE', x, 1164, {
    font: font(d, 500, 22),
    color: ink(d, 0.72),
    align: 'left',
    spacing: 4,
  })
  const valueSize = fitSize(ctx, d.distance, 600, 112, d.body, 560, 60)
  ctx.save()
  ctx.font = font(d, 600, valueSize)
  const distanceW = ctx.measureText(d.distance).width
  ctx.restore()
  drawText(d, d.distance, x, 1278, {
    font: font(d, 600, valueSize),
    color: ink(d, 0.96),
    align: 'left',
  })
  drawText(d, 'km', x + distanceW + 12, 1278, {
    font: font(d, 500, 42),
    color: ink(d, 0.78),
    align: 'left',
  })

  fillBar(ctx, x, 1312, 56, 5, accentReadable(d, 0.95), 0.95)

  // 한 줄 메트릭 — RUNS · AVG PACE · TIME
  drawSegRow(
    d,
    (s) => [
      segLabel(d, 'RUNS', 20, s),
      segValue(d, d.runs, 34, s),
      dotSeg(d, 30, s),
      segLabel(d, 'AVG PACE', 20, s),
      segValue(d, d.pace, 34, s),
      dotSeg(d, 30, s),
      segLabel(d, 'TIME', 20, s),
      segValue(d, d.time, 34, s),
    ],
    x,
    1424,
    { align: 'left', maxWidth: 912 },
  )

  drawText(d, 'ONESTEP', x, 1668, {
    font: font(d, 500, 20),
    color: ink(d, 0.56),
    align: 'left',
    spacing: 5.6,
  })
}

/* ── 4번 투명 오버레이 (하단 1줄 바) — α=0 · 사진 아래 조용한 슬림 1줄 ───── */

function drawOverlayBar(d: RecapDraw): void {
  const { ctx } = d
  const cx = d.W / 2

  hairline(d, 84, 996, 1632, 0.22)
  drawSegRow(
    d,
    (s) => [
      segLabel(d, d.monthShort.toUpperCase(), 18, s),
      dotSeg(d, 28, s),
      segLabel(d, 'DISTANCE', 18, s),
      segValue(d, `${d.distance} km`, 30, s),
      dotSeg(d, 28, s),
      segLabel(d, 'RUNS', 18, s),
      segValue(d, d.runs, 30, s),
      dotSeg(d, 28, s),
      segLabel(d, 'AVG PACE', 18, s),
      segValue(d, d.pace, 30, s),
      dotSeg(d, 28, s),
      segLabel(d, 'TIME', 18, s),
      segValue(d, d.time, 30, s),
    ],
    cx,
    1706,
    { align: 'center', maxWidth: 960 },
  )

  drawText(d, 'ONESTEP', cx, 1790, {
    font: font(d, 500, 20),
    color: ink(d, 0.55),
    align: 'center',
    spacing: 5.6,
  })
}

/* ── 메인 렌더 ─────────────────────────────────────────────────────────── */

export async function renderMonthlyRecapCard(
  canvas: HTMLCanvasElement,
  recap: MonthlyRunningRecap,
  options?: Partial<MonthlyRecapRenderOptions>,
): Promise<void> {
  const version: MonthlyRecapVersionId = options?.version ?? RECAP_DEFAULT_VERSION
  const theme: MonthlyRecapTextThemeId = options?.theme ?? RECAP_DEFAULT_THEME
  const accent: MonthlyRecapAccentId = options?.accent ?? RECAP_DEFAULT_ACCENT

  canvas.width = RECAP_CARD_WIDTH
  canvas.height = RECAP_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  if (document.fonts?.ready) await document.fonts.ready

  // 1번 클래식 — 기존 카드 그대로 (옵션과 무관하게 동일한 픽셀)
  if (version === 'classic') {
    renderClassicRecap(ctx, recap)
    return
  }

  // 2~4번 — 배경부터 완전히 지우고(투명 α=0) 글자·선만 그린다. 2번은 불투명 다크 배경을 직접 채운다.
  ctx.save()
  ctx.clearRect(0, 0, RECAP_CARD_WIDTH, RECAP_CARD_HEIGHT)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  const d = buildRecapDraw(ctx, recap, { version, theme, accent })
  if (version === 'minimalEn') drawMinimalEn(d)
  else if (version === 'overlayVertical') drawOverlayVertical(d)
  else drawOverlayBar(d)
  ctx.restore()
}

export function recapCanvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('png'))
      else resolve(blob)
    }, 'image/png')
  })
}
