import { runningBadgeSvgMarkup } from '@/lib/running-badges/emblem-svg'
import { drawOnestepPulseSymbol } from '@/lib/running-badges/onestep-pulse-symbol'
import type { RunningBadgeCode } from '@/lib/running-badges/catalog'
import {
  formatStoryDate,
  formatStoryDistance,
  formatStoryDuration,
  formatStoryHeartRate,
  formatStoryPace,
} from '@/lib/running-badges/story-format'

export const STORY_CARD_WIDTH = 1080
export const STORY_CARD_HEIGHT = 1920

export type StoryCardTheme = 'photo' | 'neon' | 'white'

export type StoryCardLayout = 'stats' | 'impact' | 'minimal' | 'poster' | 'sticker' | 'celebrate'

export type StoryStickerInk = 'white' | 'lime' | 'black'

export type StoryCardToggles = {
  distance: boolean
  pace: boolean
  duration: boolean
  heartRate: boolean
  date: boolean
  comment: boolean
  badge: boolean
}

export type StoryCardPayload = {
  kind: 'run' | 'badge'
  memberName: string
  distanceKm: number | null
  pace: string | null
  duration: string | null
  heartRate: number | null
  dateKey: string | null
  badgeCode: RunningBadgeCode | null
  badgeTitle: string | null
  earnedDateKey: string | null
  recordLabel: string | null
  caption: string
  toggles: StoryCardToggles
}

const LIME = '#A3E635'
const INK = '#0A0F14'
const WHITE = '#FFFFFF'

type Fonts = {
  sans: string
  sport: string
}

type Palette = {
  primary: string
  muted: string
  accent: string
  line: string
  light: boolean
  scrim: boolean
  symbol: string
}

type Assets = {
  fonts: Fonts
  badgeImage: HTMLImageElement | null
}

type StatItem = {
  value: string
  unit: string
}

function cssFont(variable: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return value ? `${value}, ${fallback}` : fallback
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    const timer = window.setTimeout(() => reject(new Error('image-timeout')), 2500)
    image.onload = () => {
      window.clearTimeout(timer)
      resolve(image)
    }
    image.onerror = () => {
      window.clearTimeout(timer)
      reject(new Error('image'))
    }
    image.src = src
  })
}

async function loadSvgImage(markup: string): Promise<HTMLImageElement> {
  const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    return await loadImage(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function resolveFonts(): Fonts {
  const sans = cssFont('--font-noto-sans-kr', '"Noto Sans KR", sans-serif')
  return {
    sans,
    sport: cssFont('--font-orbitron', cssFont('--font-black-han-sans', sans)),
  }
}

function coverDrawRect(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  x: number,
  y: number,
  width: number,
  height: number,
  sourceWidth: number,
  sourceHeight: number,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight)
  const drawW = sourceWidth * scale
  const drawH = sourceHeight * scale
  ctx.drawImage(image, x + (width - drawW) / 2, y + (height - drawH) / 2, drawW, drawH)
}

function fillVerticalGradient(
  ctx: CanvasRenderingContext2D,
  y: number,
  height: number,
  stops: Array<[number, string]>,
) {
  const gradient = ctx.createLinearGradient(0, y, 0, y + height)
  for (const [offset, color] of stops) gradient.addColorStop(offset, color)
  ctx.fillStyle = gradient
  ctx.fillRect(0, y, STORY_CARD_WIDTH, height)
}

function trackedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  const chars = [...text]
  const widths = chars.map((char) => ctx.measureText(char).width)
  return widths.reduce((sum, width) => sum + width, 0) + tracking * Math.max(0, chars.length - 1)
}

function drawTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'center' | 'right' = 'left',
) {
  const chars = [...text]
  const widths = chars.map((char) => ctx.measureText(char).width)
  const total = widths.reduce((sum, width) => sum + width, 0) + tracking * Math.max(0, chars.length - 1)
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i], cursor, y)
    cursor += widths[i] + tracking
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + width, y, x + width, y + height, r)
  ctx.arcTo(x + width, y + height, x, y + height, r)
  ctx.arcTo(x, y + height, x, y, r)
  ctx.arcTo(x, y, x + width, y, r)
  ctx.closePath()
}

function drawCorners(ctx: CanvasRenderingContext2D, color: string) {
  const inset = 56
  const len = 42
  ctx.strokeStyle = color
  ctx.lineWidth = 3
  const corners: Array<[number, number, number, number]> = [
    [inset, inset, 1, 1],
    [STORY_CARD_WIDTH - inset, inset, -1, 1],
    [inset, STORY_CARD_HEIGHT - inset, 1, -1],
    [STORY_CARD_WIDTH - inset, STORY_CARD_HEIGHT - inset, -1, -1],
  ]
  for (const [x, y, sx, sy] of corners) {
    ctx.beginPath()
    ctx.moveTo(x, y + sy * len)
    ctx.lineTo(x, y)
    ctx.lineTo(x + sx * len, y)
    ctx.stroke()
  }
}

function drawSymbol(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
) {
  drawOnestepPulseSymbol(ctx, x, y, size, color)
}

function stickerInkColor(ink: StoryStickerInk): string {
  if (ink === 'lime') return LIME
  if (ink === 'black') return INK
  return WHITE
}

function commentText(payload: StoryCardPayload): string {
  if (!payload.toggles.comment) return ''
  return payload.caption.trim().slice(0, 28)
}

function distanceValue(payload: StoryCardPayload): string | null {
  if (!payload.toggles.distance) return null
  return formatStoryDistance(payload.distanceKm)
}

function optionalStats(payload: StoryCardPayload): StatItem[] {
  const items: StatItem[] = []
  if (payload.toggles.pace) {
    const pace = formatStoryPace(payload.pace)
    if (pace) items.push({ value: pace, unit: '/KM' })
  }
  if (payload.toggles.duration) {
    const duration = formatStoryDuration(payload.duration)
    if (duration) items.push({ value: duration, unit: 'TIME' })
  }
  if (payload.toggles.heartRate) {
    const heart = formatStoryHeartRate(payload.heartRate)
    if (heart) items.push({ value: heart, unit: 'BPM' })
  }
  return items
}

function dateLabel(payload: StoryCardPayload): string {
  if (!payload.toggles.date || !payload.dateKey) return ''
  return formatStoryDate(payload.dateKey).toUpperCase()
}

function applyTextShadow(ctx: CanvasRenderingContext2D, scrim: boolean) {
  ctx.shadowColor = scrim ? 'rgba(0,0,0,0.45)' : 'transparent'
  ctx.shadowBlur = scrim ? 18 : 0
}

function clearTextShadow(ctx: CanvasRenderingContext2D) {
  ctx.shadowBlur = 0
  ctx.shadowColor = 'transparent'
}

function drawSportNumber(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  text: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
) {
  ctx.fillStyle = color
  ctx.font = `800 ${size}px ${fonts.sport}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const tracking = size >= 120 ? -8 : size >= 64 ? -4 : -2
  drawTracked(ctx, text, x, y, tracking, align)
}

function fitSportSize(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  text: string,
  maxWidth: number,
  startSize: number,
): number {
  let size = startSize
  while (size > 36) {
    ctx.font = `800 ${size}px ${fonts.sport}`
    const tracking = size >= 120 ? -8 : size >= 64 ? -4 : -2
    if (trackedWidth(ctx, text, tracking) <= maxWidth) return size
    size -= 2
  }
  return size
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  text: string,
  x: number,
  y: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
  size = 26,
) {
  ctx.fillStyle = color
  ctx.font = `600 ${size}px ${fonts.sans}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  drawTracked(ctx, text, x, y, size >= 28 ? 7 : 5, align)
}

function paletteFor(
  theme: StoryCardTheme,
  layout: StoryCardLayout,
  hasPhoto: boolean,
  stickerInk: StoryStickerInk,
): Palette {
  if (layout === 'sticker') {
    const ink = stickerInkColor(stickerInk)
    const light = stickerInk === 'black'
    return {
      primary: ink,
      muted: ink,
      accent: ink,
      line: light ? 'rgba(10,15,20,0.35)' : stickerInk === 'lime' ? 'rgba(163,230,53,0.55)' : 'rgba(255,255,255,0.55)',
      light,
      scrim: false,
      symbol: ink,
    }
  }

  const photoLike = hasPhoto || theme === 'photo'
  if (layout === 'minimal' && theme === 'white') {
    return {
      primary: INK,
      muted: 'rgba(10,15,20,0.62)',
      accent: INK,
      line: 'rgba(10,15,20,0.16)',
      light: true,
      scrim: false,
      symbol: INK,
    }
  }
  if (layout === 'poster') {
    if (theme === 'white') {
      return {
        primary: INK,
        muted: 'rgba(10,15,20,0.62)',
        accent: INK,
        line: 'rgba(10,15,20,0.16)',
        light: true,
        scrim: false,
        symbol: INK,
      }
    }
    return {
      primary: WHITE,
      muted: 'rgba(255,255,255,0.74)',
      accent: LIME,
      line: 'rgba(255,255,255,0.22)',
      light: false,
      scrim: false,
      symbol: WHITE,
    }
  }
  if (theme === 'white' && !photoLike) {
    return {
      primary: INK,
      muted: 'rgba(10,15,20,0.62)',
      accent: INK,
      line: 'rgba(10,15,20,0.16)',
      light: true,
      scrim: false,
      symbol: INK,
    }
  }
  return {
    primary: WHITE,
    muted: 'rgba(255,255,255,0.74)',
    accent: LIME,
    line: 'rgba(255,255,255,0.22)',
    light: false,
    scrim: photoLike,
    symbol: WHITE,
  }
}

function paintThemeBackground(
  ctx: CanvasRenderingContext2D,
  theme: StoryCardTheme,
  photo: HTMLImageElement | null,
  layout: StoryCardLayout,
) {
  const usePhoto = Boolean(photo) && layout !== 'sticker'
  if (usePhoto && photo) {
    coverDrawRect(ctx, photo, 0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT, photo.naturalWidth, photo.naturalHeight)
    fillVerticalGradient(ctx, 0, 460, [
      [0, theme === 'neon' ? 'rgba(10,15,20,0.78)' : 'rgba(10,15,20,0.7)'],
      [1, 'rgba(10,15,20,0)'],
    ])
    fillVerticalGradient(ctx, 980, 940, [
      [0, 'rgba(10,15,20,0)'],
      [0.42, 'rgba(10,15,20,0.5)'],
      [1, 'rgba(10,15,20,0.9)'],
    ])
    if (theme === 'neon') {
      ctx.strokeStyle = 'rgba(163,230,53,0.28)'
      ctx.lineWidth = 2
      ctx.strokeRect(48, 48, STORY_CARD_WIDTH - 96, STORY_CARD_HEIGHT - 96)
    }
    return
  }

  if (theme === 'neon' || theme === 'photo') {
    ctx.fillStyle = INK
    ctx.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
    const glow = ctx.createRadialGradient(540, 280, 40, 540, 420, 620)
    glow.addColorStop(0, 'rgba(163,230,53,0.22)')
    glow.addColorStop(1, 'rgba(163,230,53,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
    ctx.strokeStyle = 'rgba(163,230,53,0.28)'
    ctx.lineWidth = 2
    ctx.strokeRect(48, 48, STORY_CARD_WIDTH - 96, STORY_CARD_HEIGHT - 96)
    drawCorners(ctx, LIME)
    return
  }

  ctx.fillStyle = '#F4F1EA'
  ctx.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
  ctx.fillStyle = INK
  ctx.fillRect(72, 168, 120, 8)
  drawCorners(ctx, 'rgba(10,15,20,0.35)')
}

function drawBrandFooter(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  palette: Palette,
  y = 1788,
) {
  drawSymbol(ctx, 108, y, 30, palette.symbol)
  ctx.fillStyle = palette.muted
  ctx.font = `600 22px ${fonts.sans}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  drawTracked(ctx, 'ONE STEP TRAINING CENTER  ·  @ONESTEPTC', 136, y, 1.6)
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  badgeImage: HTMLImageElement | null,
  x: number,
  y: number,
  size: number,
) {
  if (!badgeImage) return
  ctx.drawImage(badgeImage, x, y, size, size * 1.04)
}

function drawBadgeStamp(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  badgeImage: HTMLImageElement | null,
  title: string | null,
  cx: number,
  cy: number,
  size: number,
  palette: Palette,
) {
  if (!badgeImage || !title) return
  const glow = palette.light ? 'rgba(10,15,20,0.22)' : 'rgba(163,230,53,0.62)'
  ctx.save()
  ctx.shadowColor = glow
  ctx.shadowBlur = Math.max(18, size * 0.16)
  drawBadge(ctx, badgeImage, cx - size / 2, cy - size / 2, size)
  ctx.restore()

  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2)
  ctx.strokeStyle = palette.light ? 'rgba(10,15,20,0.55)' : LIME
  ctx.lineWidth = Math.max(2, size * 0.018)
  ctx.stroke()

  ctx.fillStyle = palette.light ? INK : WHITE
  ctx.font = `800 ${Math.max(16, Math.round(size * 0.13))}px ${fonts.sans}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(title, cx, cy + size * 0.62)
}

async function drawStatsLayout(
  ctx: CanvasRenderingContext2D,
  payload: StoryCardPayload,
  assets: Assets,
  palette: Palette,
) {
  const { fonts, badgeImage } = assets
  drawSymbol(ctx, STORY_CARD_WIDTH / 2, 132, 112, palette.symbol)
  applyTextShadow(ctx, palette.scrim)
  drawUnit(ctx, fonts, 'ONE STEP RUN', 88, 214, palette.accent, 'left', 26)
  ctx.shadowBlur = 0
  if (dateLabel(payload)) {
    drawUnit(ctx, fonts, dateLabel(payload), STORY_CARD_WIDTH - 88, 214, palette.muted, 'right', 24)
  }
  if (badgeImage) {
    drawBadgeStamp(ctx, fonts, badgeImage, payload.badgeTitle, 900, 360, 176, palette)
  }

  const columns: StatItem[] = []
  const distance = distanceValue(payload)
  if (distance) columns.push({ value: distance, unit: 'KM' })
  const extras = optionalStats(payload)
  const core = extras.filter((item) => item.unit !== 'BPM')
  const heart = extras.find((item) => item.unit === 'BPM') ?? null
  columns.push(...core)
  if (heart && columns.length < 3) columns.push(heart)
  const visible = columns.slice(0, 3)
  const extraHeart = heart && !visible.some((item) => item.unit === 'BPM') ? heart : null

  const caption = commentText(payload)
  const bandTop = extraHeart || caption ? 1428 : 1488
  if (palette.scrim) {
    fillVerticalGradient(ctx, 1240, 680, [
      [0, 'rgba(10,15,20,0)'],
      [1, 'rgba(10,15,20,0.72)'],
    ])
  }

  if (caption) {
    ctx.fillStyle = palette.accent
    ctx.font = `600 32px ${fonts.sans}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    applyTextShadow(ctx, palette.scrim)
    ctx.fillText(caption, STORY_CARD_WIDTH / 2, bandTop)
    clearTextShadow(ctx)
  }

  const statsY = caption ? bandTop + 118 : bandTop + 36
  if (visible.length > 0) {
    const left = 72
    const width = STORY_CARD_WIDTH - 144
    const colW = width / visible.length
    visible.forEach((item, index) => {
      const cx = left + colW * index + colW / 2
      if (index > 0) {
        ctx.strokeStyle = palette.line
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(left + colW * index, statsY - 78)
        ctx.lineTo(left + colW * index, statsY + 28)
        ctx.stroke()
      }
      applyTextShadow(ctx, palette.scrim)
      const size = fitSportSize(ctx, fonts, item.value, colW - 28, visible.length >= 3 ? 64 : 84)
      drawSportNumber(ctx, fonts, item.value, cx, statsY, size, palette.primary, 'center')
      clearTextShadow(ctx)
      drawUnit(ctx, fonts, item.unit, cx, statsY + 56, palette.muted, 'center', 22)
    })
  }

  if (extraHeart) {
    ctx.fillStyle = palette.muted
    ctx.font = `700 28px ${fonts.sport}`
    ctx.textAlign = 'center'
    applyTextShadow(ctx, palette.scrim)
    ctx.fillText(`${extraHeart.value}  BPM`, STORY_CARD_WIDTH / 2, statsY + 108)
    clearTextShadow(ctx)
  }

  clearTextShadow(ctx)
  drawBrandFooter(ctx, fonts, palette)
}

async function drawImpactLayout(
  ctx: CanvasRenderingContext2D,
  payload: StoryCardPayload,
  assets: Assets,
  palette: Palette,
) {
  const { fonts, badgeImage } = assets
  drawSymbol(ctx, STORY_CARD_WIDTH / 2, 128, 112, palette.symbol)
  applyTextShadow(ctx, palette.scrim)
  drawUnit(ctx, fonts, 'ONE STEP RUN', 88, 214, palette.accent)
  ctx.fillStyle = palette.muted
  ctx.font = `600 30px ${fonts.sans}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(payload.memberName, 88, 268)
  clearTextShadow(ctx)

  const distance = distanceValue(payload)
  const headline =
    payload.kind === 'badge' && payload.badgeTitle && !distance ? payload.badgeTitle : distance
  applyTextShadow(ctx, palette.scrim)
  if (headline && distance) {
    drawSportNumber(ctx, fonts, headline, 80, 860, 220, palette.primary)
    drawUnit(ctx, fonts, 'KILOMETERS', 92, 936, palette.accent, 'left', 30)
  } else if (payload.kind === 'badge' && payload.badgeTitle) {
    ctx.fillStyle = palette.primary
    ctx.font = `800 78px ${fonts.sans}`
    ctx.fillText(payload.badgeTitle, 88, 780)
  } else {
    drawSportNumber(ctx, fonts, 'RUN', 88, 820, 120, palette.primary)
  }
  clearTextShadow(ctx)

  const extras = optionalStats(payload)
  let x = 92
  extras.forEach((item) => {
    drawSportNumber(ctx, fonts, item.value, x, 1048, 42, palette.primary)
    const valueWidth = trackedWidth(ctx, item.value, -2)
    drawUnit(ctx, fonts, item.unit, x + valueWidth + 12, 1048, palette.muted, 'left', 20)
    x += valueWidth + 148
  })

  const caption = commentText(payload)
  if (caption) {
    ctx.fillStyle = palette.accent
    ctx.font = `600 34px ${fonts.sans}`
    ctx.textAlign = 'left'
    applyTextShadow(ctx, palette.scrim)
    ctx.fillText(caption, 92, 1168)
    clearTextShadow(ctx)
  }

  if (dateLabel(payload)) {
    drawUnit(ctx, fonts, dateLabel(payload), 92, 1688, palette.muted, 'left', 24)
  }
  if (badgeImage) {
    drawBadgeStamp(ctx, fonts, badgeImage, payload.badgeTitle, 900, 360, 176, palette)
  }
  drawBrandFooter(ctx, fonts, palette, 1788)
}

async function drawMinimalLayout(
  ctx: CanvasRenderingContext2D,
  payload: StoryCardPayload,
  assets: Assets,
  palette: Palette,
) {
  const { fonts, badgeImage } = assets
  const bar = palette.light ? 'rgba(244,241,234,0.82)' : 'rgba(10,15,20,0.72)'
  ctx.fillStyle = bar
  ctx.fillRect(0, 0, STORY_CARD_WIDTH, 168)

  const parts: string[] = []
  const distance = distanceValue(payload)
  if (distance) parts.push(`${distance} KM`)
  for (const item of optionalStats(payload)) {
    parts.push(item.unit === '/KM' ? `${item.value} /KM` : item.unit === 'BPM' ? `${item.value} BPM` : item.value)
  }
  const line = parts.join('   ·   ')

  ctx.fillStyle = palette.accent
  ctx.font = `700 24px ${fonts.sans}`
  ctx.textBaseline = 'middle'
  drawTracked(ctx, 'ONE STEP RUN', 64, 62, 4.5)
  ctx.fillStyle = palette.primary
  ctx.font = `700 30px ${fonts.sport}`
  ctx.textAlign = 'left'
  if (line) ctx.fillText(line, 64, 118)
  if (dateLabel(payload)) {
    drawUnit(ctx, fonts, dateLabel(payload), STORY_CARD_WIDTH - 56, 118, palette.muted, 'right', 20)
  }

  drawSymbol(ctx, STORY_CARD_WIDTH / 2, 248, 104, palette.symbol)
  if (badgeImage) {
    drawBadgeStamp(ctx, fonts, badgeImage, payload.badgeTitle, 910, 300, 148, palette)
  }
  const caption = commentText(payload)
  if (caption) {
    ctx.fillStyle = palette.light ? INK : WHITE
    ctx.font = `600 32px ${fonts.sans}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    applyTextShadow(ctx, palette.scrim)
    ctx.fillText(caption, 72, 1748)
    clearTextShadow(ctx)
  }
  drawSymbol(ctx, 92, 1828, 30, palette.symbol)
  ctx.fillStyle = palette.muted
  ctx.font = `600 20px ${fonts.sans}`
  ctx.textBaseline = 'middle'
  drawTracked(ctx, '@ONESTEPTC', 120, 1828, 2.2)
}

async function drawPosterLayout(
  ctx: CanvasRenderingContext2D,
  theme: StoryCardTheme,
  payload: StoryCardPayload,
  photo: HTMLImageElement | null,
  assets: Assets,
  palette: Palette,
) {
  const { fonts, badgeImage } = assets
  const frameX = 72
  const frameY = 318
  const frameW = STORY_CARD_WIDTH - 144
  const frameH = 1128
  const frameR = 42

  ctx.save()
  roundRectPath(ctx, frameX, frameY, frameW, frameH, frameR)
  ctx.clip()
  if (photo) {
    coverDrawRect(ctx, photo, frameX, frameY, frameW, frameH, photo.naturalWidth, photo.naturalHeight)
  } else {
    ctx.fillStyle = theme === 'white' ? '#E7E2D6' : '#111820'
    ctx.fillRect(frameX, frameY, frameW, frameH)
    const glow = ctx.createRadialGradient(540, 720, 20, 540, 820, 480)
    glow.addColorStop(0, theme === 'white' ? 'rgba(10,15,20,0.06)' : 'rgba(163,230,53,0.18)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(frameX, frameY, frameW, frameH)
  }
  ctx.restore()

  ctx.strokeStyle = theme === 'white' && !photo ? 'rgba(10,15,20,0.18)' : 'rgba(163,230,53,0.55)'
  ctx.lineWidth = 3
  roundRectPath(ctx, frameX, frameY, frameW, frameH, frameR)
  ctx.stroke()

  drawSymbol(ctx, STORY_CARD_WIDTH / 2, 108, 108, palette.symbol)
  drawUnit(ctx, fonts, 'ONE STEP RUN', 80, 188, palette.accent, 'left', 24)
  if (dateLabel(payload)) {
    drawUnit(ctx, fonts, dateLabel(payload), STORY_CARD_WIDTH - 80, 188, palette.muted, 'right', 22)
  }

  const distance = distanceValue(payload)
  if (distance) {
    drawSportNumber(ctx, fonts, distance, 80, 292, 96, palette.primary)
    const numberWidth = trackedWidth(ctx, distance, -4)
    drawUnit(ctx, fonts, 'KM', 96 + numberWidth, 292, palette.accent, 'left', 28)
  } else if (payload.kind === 'badge' && payload.badgeTitle) {
    ctx.fillStyle = palette.primary
    ctx.font = `800 56px ${fonts.sans}`
    ctx.textAlign = 'left'
    ctx.fillText(payload.badgeTitle, 80, 278)
  }

  const extras = optionalStats(payload)
  let extraX = 80
  extras.forEach((item) => {
    drawSportNumber(ctx, fonts, item.value, extraX, 1528, 36, palette.primary)
    const width = trackedWidth(ctx, item.value, -2)
    drawUnit(ctx, fonts, item.unit, extraX + width + 10, 1528, palette.muted, 'left', 18)
    extraX += width + 132
  })

  const caption = commentText(payload)
  if (caption) {
    ctx.fillStyle = palette.accent
    ctx.font = `600 32px ${fonts.sans}`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(caption, 80, 1604)
  }

  drawSymbol(ctx, 100, 1768, 30, palette.symbol)
  ctx.fillStyle = palette.muted
  ctx.font = `600 22px ${fonts.sans}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  drawTracked(ctx, '@ONESTEPTC', 128, 1768, 3)
  if (badgeImage) {
    const brandWidth = trackedWidth(ctx, '@ONESTEPTC', 3)
    drawBadgeStamp(ctx, fonts, badgeImage, payload.badgeTitle, 128 + brandWidth + 92, 1748, 112, palette)
  }
}

async function drawStickerLayout(
  ctx: CanvasRenderingContext2D,
  payload: StoryCardPayload,
  assets: Assets,
  palette: Palette,
) {
  const { fonts, badgeImage } = assets
  const cx = STORY_CARD_WIDTH / 2
  drawSymbol(ctx, cx, 548, 116, palette.symbol)
  drawUnit(ctx, fonts, 'ONE STEP RUN', cx, 648, palette.accent, 'center', 28)

  const distance = distanceValue(payload)
  if (distance) {
    drawSportNumber(ctx, fonts, distance, cx, 920, 168, palette.primary, 'center')
    drawUnit(ctx, fonts, 'KILOMETERS', cx, 986, palette.accent, 'center', 28)
  } else if (payload.kind === 'badge' && payload.badgeTitle) {
    ctx.fillStyle = palette.primary
    ctx.font = `800 64px ${fonts.sans}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(payload.badgeTitle, cx, 900)
  }

  const extras = optionalStats(payload)
  if (extras.length > 0) {
    const gap = 250
    const start = cx - ((extras.length - 1) * gap) / 2
    extras.forEach((item, index) => {
      const x = start + index * gap
      drawSportNumber(ctx, fonts, item.value, x, 1128, 48, palette.primary, 'center')
      drawUnit(ctx, fonts, item.unit, x, 1176, palette.muted, 'center', 20)
    })
  }

  if (dateLabel(payload)) {
    drawUnit(ctx, fonts, dateLabel(payload), cx, 1260, palette.muted, 'center', 22)
  }
  if (badgeImage) {
    drawBadgeStamp(ctx, fonts, badgeImage, payload.badgeTitle, cx, 1388, 176, palette)
  }

  const caption = commentText(payload)
  if (caption) {
    ctx.fillStyle = palette.accent
    ctx.font = `600 34px ${fonts.sans}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(caption, cx, badgeImage ? 1548 : 1340)
  }

  const handle = '@ONESTEPTC'
  ctx.font = `600 22px ${fonts.sans}`
  const handleWidth = trackedWidth(ctx, handle, 3)
  const mark = 30
  const group = mark + 12 + handleWidth
  drawSymbol(ctx, cx - group / 2 + mark / 2, 1628, mark, palette.symbol)
  ctx.fillStyle = palette.muted
  ctx.font = `600 22px ${fonts.sans}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  drawTracked(ctx, handle, cx - group / 2 + mark + 12, 1628, 3)
}

async function drawCelebrateLayout(
  ctx: CanvasRenderingContext2D,
  payload: StoryCardPayload,
  assets: Assets,
  palette: Palette,
) {
  const { fonts, badgeImage } = assets
  const cx = STORY_CARD_WIDTH / 2
  drawSymbol(ctx, cx, 168, 112, palette.symbol)
  drawUnit(ctx, fonts, 'BADGE UNLOCKED', cx, 268, palette.accent, 'center', 26)

  if (badgeImage) {
    ctx.save()
    ctx.shadowColor = palette.light ? 'rgba(10,15,20,0.2)' : 'rgba(163,230,53,0.7)'
    ctx.shadowBlur = 48
    drawBadge(ctx, badgeImage, cx - 230, 360, 460)
    ctx.restore()
    ctx.beginPath()
    ctx.arc(cx, 360 + 230, 236, 0, Math.PI * 2)
    ctx.strokeStyle = palette.light ? 'rgba(10,15,20,0.45)' : LIME
    ctx.lineWidth = 4
    ctx.stroke()
  }

  ctx.fillStyle = palette.primary
  ctx.font = `800 72px ${fonts.sans}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(payload.badgeTitle ?? 'ONE STEP BADGE', cx, 980)

  const earned = payload.earnedDateKey ? formatStoryDate(payload.earnedDateKey) : ''
  if (earned) {
    drawUnit(ctx, fonts, `EARNED  ${earned}`, cx, 1060, palette.muted, 'center', 26)
  }

  ctx.fillStyle = palette.accent
  ctx.font = `700 36px ${fonts.sans}`
  ctx.textAlign = 'center'
  ctx.fillText(payload.recordLabel?.trim() || '누적 기록', cx, 1188)

  const distance = distanceValue(payload)
  if (distance) {
    drawSportNumber(ctx, fonts, distance, cx, 1360, 92, palette.primary, 'center')
    drawUnit(ctx, fonts, 'LATEST RUN  KM', cx, 1420, palette.muted, 'center', 22)
  }

  const extras = optionalStats(payload)
  if (extras.length > 0) {
    const gap = 240
    const start = cx - ((extras.length - 1) * gap) / 2
    extras.forEach((item, index) => {
      const x = start + index * gap
      drawSportNumber(ctx, fonts, item.value, x, 1548, 40, palette.primary, 'center')
      drawUnit(ctx, fonts, item.unit, x, 1592, palette.muted, 'center', 18)
    })
  }

  drawBrandFooter(ctx, fonts, palette, 1788)
}

export async function renderStoryCard(input: {
  canvas: HTMLCanvasElement
  theme: StoryCardTheme
  layout?: StoryCardLayout
  payload: StoryCardPayload
  photo: HTMLImageElement | null
  stickerInk?: StoryStickerInk
}): Promise<void> {
  const { canvas, theme, payload, photo } = input
  const layout = input.layout ?? 'impact'
  const stickerInk = input.stickerInk ?? 'white'
  canvas.width = STORY_CARD_WIDTH
  canvas.height = STORY_CARD_HEIGHT
  const ctx = canvas.getContext('2d', { alpha: true })
  if (!ctx) throw new Error('canvas')

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => window.setTimeout(resolve, 1200)),
    ])
  }

  const fonts = resolveFonts()

  let badgeImage: HTMLImageElement | null = null
  if (payload.toggles.badge && payload.badgeCode) {
    try {
      badgeImage = await loadSvgImage(runningBadgeSvgMarkup(payload.badgeCode, { pixelSize: true }))
    } catch {
      badgeImage = null
    }
  }

  ctx.clearRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  const hasPhoto = Boolean(photo) && layout !== 'sticker'
  const palette = paletteFor(theme, layout, hasPhoto, stickerInk)
  const assets: Assets = { fonts, badgeImage }

  if (layout !== 'sticker') {
    if (layout === 'poster') {
      if (theme === 'white') {
        ctx.fillStyle = '#F4F1EA'
        ctx.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
      } else {
        ctx.fillStyle = INK
        ctx.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
        if (theme === 'neon') {
          const glow = ctx.createRadialGradient(540, 180, 20, 540, 240, 520)
          glow.addColorStop(0, 'rgba(163,230,53,0.2)')
          glow.addColorStop(1, 'rgba(163,230,53,0)')
          ctx.fillStyle = glow
          ctx.fillRect(0, 0, STORY_CARD_WIDTH, STORY_CARD_HEIGHT)
        }
      }
    } else {
      paintThemeBackground(ctx, theme, photo, layout)
    }
  }

  if (layout === 'stats') await drawStatsLayout(ctx, payload, assets, palette)
  else if (layout === 'minimal') await drawMinimalLayout(ctx, payload, assets, palette)
  else if (layout === 'poster') await drawPosterLayout(ctx, theme, payload, photo, assets, palette)
  else if (layout === 'sticker') await drawStickerLayout(ctx, payload, assets, palette)
  else if (layout === 'celebrate') await drawCelebrateLayout(ctx, payload, assets, palette)
  else await drawImpactLayout(ctx, payload, assets, palette)
}

export function storyCanvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('png'))
      else resolve(blob)
    }, 'image/png')
  })
}
