import { drawOnestepPulseSymbol } from '@/lib/running-badges/onestep-pulse-symbol'
import { formatRecapDelta, formatRecapKm } from '@/lib/running-recap/format'
import type { MonthlyRunningRecap } from '@/lib/running-recap/types'

export const RECAP_CARD_WIDTH = 1080
export const RECAP_CARD_HEIGHT = 1920

const BG = '#090D12'
const LIME = '#A3E635'
const WHITE = '#FFFFFF'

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

export async function renderMonthlyRecapCard(
  canvas: HTMLCanvasElement,
  recap: MonthlyRunningRecap,
): Promise<void> {
  canvas.width = RECAP_CARD_WIDTH
  canvas.height = RECAP_CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  if (document.fonts?.ready) await document.fonts.ready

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

  drawOnestepPulseSymbol(ctx, 118, 128, 92, LIME)
  ctx.fillStyle = LIME
  ctx.font = `700 28px ${sans}`
  ctx.fillText('ONE STEP', 180, 112)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = `600 22px ${sans}`
  ctx.fillText('MONTHLY RUNNING RECAP', 180, 148)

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
  ctx.fillText(formatRecapKm(recap.totalKm), 72, 575)
  ctx.font = `800 48px ${sans}`
  ctx.fillText('km', 72 + ctx.measureText(formatRecapKm(recap.totalKm)).width + 18, 575)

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

  ctx.fillStyle = 'rgba(163,230,53,0.08)'
  ctx.fillRect(72, 1100, RECAP_CARD_WIDTH - 144, 280)
  ctx.strokeStyle = 'rgba(163,230,53,0.28)'
  ctx.strokeRect(72, 1100, RECAP_CARD_WIDTH - 144, 280)

  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = `600 24px ${sans}`
  ctx.fillText('이번 달 대표 뱃지', 104, 1156)
  ctx.fillStyle = LIME
  ctx.font = `800 44px ${sans}`
  const badgeTitle = recap.badgeTitle ?? '이번 달 획득 없음'
  ctx.fillText(fitText(ctx, badgeTitle, RECAP_CARD_WIDTH - 220), 104, 1216)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = `600 28px ${sans}`
  ctx.fillText(
    fitText(ctx, recap.badgeSubtitle ?? '기록을 쌓으면 뱃지가 열립니다', RECAP_CARD_WIDTH - 220),
    104,
    1264,
  )

  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = `600 24px ${sans}`
  ctx.fillText('가장 많이 신은 러닝화', 104, 1320)
  ctx.fillStyle = WHITE
  ctx.font = `700 34px ${sans}`
  const shoeLines = wrapText(ctx, recap.shoeName ?? '미지정', RECAP_CARD_WIDTH - 220)
  ctx.fillText(shoeLines[0] ?? '미지정', 104, 1368)

  drawOnestepPulseSymbol(ctx, 118, 1768, 64, LIME)
  ctx.fillStyle = WHITE
  ctx.font = `800 32px ${sans}`
  ctx.fillText('ONE STEP TRAINING CENTER', 168, 1760)
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.font = `600 22px ${sans}`
  ctx.fillText('잘 뛰기 위해, 오늘도 한 걸음씩.', 168, 1798)
  ctx.fillStyle = LIME
  ctx.font = `700 22px ${sans}`
  ctx.fillText('onesteptc.com', 168, 1836)
}

export function recapCanvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('png'))
      else resolve(blob)
    }, 'image/png')
  })
}
