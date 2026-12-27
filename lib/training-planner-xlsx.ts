/**
 * 맞춤 훈련 스케줄 — 스타일 엑셀(.xlsx) 내보내기 (v2 · 초간결 4시트).
 *
 *  · exceljs 를 동적 import 해서 필요할 때만 내려받는다(초기 번들 부담 최소화).
 *  · 시트 4개: 「요약」(A4 1페이지) · 「주간 스케줄 표」(3~4줄 초간결) · 「일간 상세」 · 「코칭 가이드」.
 *  · 브라우저에서만 동작하며 서버·DB 접근은 전혀 없다(순수 계산).
 */

import type { Cell, Workbook, Worksheet } from 'exceljs'
import {
  buildPaceTable,
  formatDurationLabel,
  formatKm,
  normalizePointDays,
  type PlannerDay,
  type PlannerDayKind,
  type PlannerPhaseId,
  type PlannerWeek,
  type TrainingPlan,
} from '@/lib/training-planner'
import {
  MUSCLE_CONDITION_LABELS,
  PLANNER_DURATIONS,
  PLANNER_GOAL_DISTANCES,
  PLANNER_WEEKDAYS,
  STRENGTH_LEVEL_LABELS,
} from '@/lib/training-planner-patterns'
import { buildPlanFileName } from '@/lib/training-planner-export'

export const PLAN_XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

type ExcelJSModule = typeof import('exceljs')

let exceljsPromise: Promise<ExcelJSModule> | null = null

async function loadExcelJS(): Promise<ExcelJSModule> {
  if (!exceljsPromise) {
    exceljsPromise = import('exceljs')
      .then((mod: unknown) => {
        const m = mod as Record<string, unknown> | null | undefined
        const candidates = [m, m?.default, (m?.default as Record<string, unknown> | undefined)?.default]
        const found = candidates.find(
          (c) => c && typeof (c as { Workbook?: unknown }).Workbook === 'function',
        ) as ExcelJSModule | undefined
        if (!found) throw new Error('exceljs 모듈을 불러오지 못했습니다.')
        return found
      })
      .catch((e: unknown) => {
        exceljsPromise = null
        throw e
      })
  }
  return exceljsPromise
}

/* ------------------------------------------------------------------ */
/*  팔레트 · 폰트                                                        */
/* ------------------------------------------------------------------ */

const FONT_NAME = '맑은 고딕'

const COLORS = {
  primary: '1D4ED8',
  primaryDark: '1E3A8A',
  navy: '1E3A8A',
  secondary: '0284C7',
  ink: '0F172A',
  body: '1E293B',
  slate700: '334155',
  slate600: '475569',
  muted: '64748B',
  faint: '94A3B8',
  line: 'CBD5E1',
  lineSoft: 'E2E8F0',
  skyBg: 'DBEAFE',
  skySoft: 'EFF6FF',
  sky50: 'F0F9FF',
  sky100: 'E0F2FE',
  sky300: '7DD3FC',
  sky700: '0369A1',
  skyInk: '075985',
  slate50: 'F8FAFC',
  slateBg: 'F1F5F9',
  amberBg: 'FEF3C7',
  amberInk: '92400E',
  amber700: 'B45309',
  greenBg: 'DCFCE7',
  greenInk: '166534',
  roseBg: 'FFE4E6',
  roseInk: '9F1239',
  rose700: 'BE123C',
  violetBg: 'EDE9FE',
  violetInk: '5B21B6',
  tealBg: 'CCFBF1',
  tealInk: '115E59',
  teal700: '0F766E',
  white: 'FFFFFF',
} as const

/** 단계별 파스텔 배경 (요약 월간 표) */
const PHASE_PASTEL: Record<PlannerPhaseId, { bg: string; ink: string }> = {
  base: { bg: 'E0F2FE', ink: '075985' },
  hills: { bg: 'EDE9FE', ink: '5B21B6' },
  endurance: { bg: 'DCFCE7', ink: '166534' },
  vo2: { bg: 'FEF3C7', ink: '92400E' },
  specific: { bg: 'FFE4E6', ink: '9F1239' },
  taper: { bg: 'CCFBF1', ink: '115E59' },
}

/** 훈련 유형별 파스텔 배경 (요약·주간·일간 공통) */
function dayKindFill(kind: PlannerDayKind): string {
  if (kind === 'race') return COLORS.primary
  if (kind === 'rest' || kind === 'recovery') return COLORS.slateBg
  if (kind === 'easy') return COLORS.sky100
  if (kind === 'long') return COLORS.greenBg
  return COLORS.amberBg // hills · tempo · threshold · interval · speed
}

function dayKindLegendInk(kind: PlannerDayKind): string {
  if (kind === 'rest' || kind === 'recovery') return COLORS.muted
  if (kind === 'easy') return COLORS.sky700
  if (kind === 'long') return COLORS.greenInk
  return COLORS.amber700
}

function argb(hex: string): string {
  return `FF${hex.replace('#', '').toUpperCase()}`
}

/* ------------------------------------------------------------------ */
/*  셀 · 행 쓰기 도우미                                                  */
/* ------------------------------------------------------------------ */

type FontSpec = { size?: number; bold?: boolean; italic?: boolean; color?: string }
type RichPart = { text: string; size?: number; bold?: boolean; italic?: boolean; color?: string }
type RichValue = { richText: Array<{ text: string; font: Record<string, unknown> }> }
type CellValue = string | number | RichValue | null | undefined

function rt(parts: RichPart[], fallbackSize = 10): RichValue {
  return {
    richText: parts.map((p) => ({
      text: p.text,
      font: {
        name: FONT_NAME,
        size: p.size ?? fallbackSize,
        bold: p.bold ?? false,
        italic: p.italic ?? false,
        color: { argb: argb(p.color ?? COLORS.body) },
      },
    })),
  }
}

type PutDef = {
  c: number // 1-based start column
  span?: number
  v: CellValue
  font?: FontSpec
  fill?: string
  h?: 'left' | 'center' | 'right'
  vAlign?: 'top' | 'middle' | 'bottom'
  wrap?: boolean
  border?: boolean
  borderColor?: string
  indent?: number
  numFmt?: string
}

function isWideChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0
  return (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x2460 && code <= 0x24ff)
  )
}

function charUnits(ch: string): number {
  if (ch === '\t') return 2
  if (ch === ' ') return 0.45
  if (ch === '·') return 0.65
  if (ch === '~') return 1
  if ('→←↔'.includes(ch)) return 1.8
  if ('★※■▍'.includes(ch)) return 2
  if (isWideChar(ch)) return 2
  if ("illI.,:;'|!".includes(ch)) return 0.6
  if ('mwMW@'.includes(ch)) return 1.35
  return 1
}

function textUnits(text: string): number {
  let u = 0
  for (const ch of text) u += charUnits(ch)
  return u
}

/** 줄바꿈·열 너비·폰트 크기를 반영해 필요한 행 높이(pt)를 보수적으로 계산한다. */
function estimateHeight(value: CellValue, widthChars: number, fallbackSize = 10): number {
  type Line = { units: number; maxSize: number }
  const lines: Line[] = [{ units: 0, maxSize: fallbackSize }]
  const pushText = (text: string, size: number) => {
    const segs = text.split('\n')
    segs.forEach((seg, i) => {
      if (i > 0) lines.push({ units: 0, maxSize: size })
      const cur = lines[lines.length - 1]
      cur.maxSize = Math.max(cur.maxSize, size)
      cur.units += textUnits(seg)
    })
  }
  if (typeof value === 'string' || typeof value === 'number') {
    pushText(String(value), fallbackSize)
  } else if (value && typeof value === 'object' && 'richText' in value) {
    for (const run of value.richText) {
      const size = Number((run.font as { size?: number }).size ?? fallbackSize) || fallbackSize
      pushText(run.text, size)
    }
  } else {
    return 0
  }
  let total = 0
  for (const ln of lines) {
    const cap = Math.max(4, widthChars * (11 / ln.maxSize) * 0.84)
    const count = ln.units <= 0 ? 1 : Math.ceil(ln.units / cap)
    total += count * (ln.maxSize * 1.42 + 2.2)
  }
  return total
}

function putRow(
  ws: Worksheet,
  r: number,
  defs: PutDef[],
  colWidths: number[],
  opts: { height?: number; minHeight?: number; maxHeight?: number } = {},
): number {
  let maxH = opts.minHeight ?? 16
  for (const def of defs) {
    const span = def.span ?? 1
    const c1 = def.c
    const c2 = def.c + span - 1
    if (span > 1) ws.mergeCells(r, c1, r, c2)
    const master = ws.getCell(r, c1)
    const isRich = Boolean(def.v && typeof def.v === 'object' && 'richText' in def.v)
    if (isRich) {
      master.value = def.v as unknown as Cell['value']
      master.font = { name: FONT_NAME, size: def.font?.size ?? 10, color: { argb: argb(COLORS.body) } }
    } else if (def.v !== null && def.v !== undefined && def.v !== '') {
      master.value = def.v as Cell['value']
      master.font = {
        name: FONT_NAME,
        size: def.font?.size ?? 10,
        bold: def.font?.bold ?? false,
        italic: def.font?.italic ?? false,
        color: { argb: argb(def.font?.color ?? COLORS.body) },
      }
    } else {
      master.font = {
        name: FONT_NAME,
        size: def.font?.size ?? 10,
        bold: def.font?.bold ?? false,
        italic: def.font?.italic ?? false,
        color: { argb: argb(def.font?.color ?? COLORS.body) },
      }
    }
    const indent =
      def.indent ?? ((def.h ?? 'left') === 'left' && def.wrap !== false ? 1 : 0)
    master.alignment = {
      horizontal: def.h ?? 'left',
      vertical: def.vAlign ?? 'middle',
      wrapText: def.wrap ?? true,
      indent,
    }
    if (def.numFmt) master.numFmt = def.numFmt

    for (let cc = c1; cc <= c2; cc += 1) {
      const cell = ws.getCell(r, cc)
      if (def.fill) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(def.fill) } }
      }
      if (def.border) {
        const b = (cell.border ?? {}) as Record<string, unknown>
        const borderColor = argb(def.borderColor ?? COLORS.lineSoft)
        b.top = { style: 'thin', color: { argb: borderColor } }
        b.bottom = { style: 'thin', color: { argb: borderColor } }
        if (cc === c1) b.left = { style: 'thin', color: { argb: borderColor } }
        if (cc === c2) b.right = { style: 'thin', color: { argb: borderColor } }
        cell.border = b as Cell['border']
      }
    }

    const widthSum = colWidths.slice(c1 - 1, c2).reduce((a, b) => a + b, 0) - indent * 1.6
    const est = estimateHeight(def.v, Math.max(4, widthSum), def.font?.size ?? 10) + 6
    if (est > maxH) maxH = est
  }
  const h =
    opts.height ??
    Math.min(opts.maxHeight ?? 409, Math.max(opts.minHeight ?? 16, Math.ceil(maxH)))
  ws.getRow(r).height = h
  return h
}

/** 표 바깥 테두리를 살짝 두껍게(outline). */
function outlineRange(
  ws: Worksheet,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
  color: string = COLORS.sky300,
): void {
  const setSide = (cell: Cell, side: 'top' | 'bottom' | 'left' | 'right') => {
    const b = (cell.border ?? {}) as Record<string, unknown>
    b[side] = { style: 'medium', color: { argb: argb(color) } }
    cell.border = b as Cell['border']
  }
  for (let c = c1; c <= c2; c += 1) {
    setSide(ws.getCell(r1, c), 'top')
    setSide(ws.getCell(r2, c), 'bottom')
  }
  for (let r = r1; r <= r2; r += 1) {
    setSide(ws.getCell(r, c1), 'left')
    setSide(ws.getCell(r, c2), 'right')
  }
}

function setColumnWidths(ws: Worksheet, widths: number[]): void {
  widths.forEach((w, i) => {
    ws.getColumn(i + 1).width = w
  })
}

function compactDate(dateKey: string): string {
  const [, mm, dd] = dateKey.split('-')
  return `${Number(mm)}/${Number(dd)}`
}

function localDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function monthIndexForWeek(plan: TrainingPlan, weekIndex: number): number {
  const m = plan.months.find((mo) => weekIndex >= mo.startWeek && weekIndex <= mo.endWeek)
  return m?.index ?? 1
}

/* ------------------------------------------------------------------ */
/*  시트 1 — 요약 (A4 세로 1페이지)                                      */
/* ------------------------------------------------------------------ */

type RunSpec = { text: string; size?: number; bold?: boolean; italic?: boolean; color?: string }

/** 월간 표 핵심 훈련 — 한 세션 제목을 짧은 라벨로 줄인다 */
function shortSessionLabel(title: string, plan: TrainingPlan): string {
  const t = String(title).trim()
  if (/레이스 데이/.test(t)) return `★ ${plan.goal.label}`
  const stride = /스트라이드\s*([\d.]+\s*m\s*×\s*\d+)/.exec(t)
  if (stride) return `스트라이드 ${stride[1].replace(/\s+/g, '')}`
  if (/^빌드업 조깅/.test(t)) {
    const m = /([\d.]+km)/.exec(t)
    return `빌드업${m ? ` ${m[1]}` : ''}`
  }
  const tempoSet = /^(\d+분\s*×\s*\d+세트)/.exec(t)
  if (tempoSet) {
    const pace = /·\s*([TM])\s*페이스/.exec(t)
    return `${tempoSet[1]}${pace ? ` ${pace[1]}` : ''}`
  }
  const sustained = /^(\d+분 지속주)/.exec(t)
  if (sustained) {
    const pace = /·\s*([TM])\s*페이스/.exec(t)
    return `${sustained[1]}${pace ? ` ${pace[1]}` : ''}`
  }
  if (/내려와/.test(t)) {
    const m = /^([\d.]+m)\s*×\s*([\d~]+)/.exec(t)
    if (m) return `언덕 ${m[1]}×${m[2]}`
  }
  if (/^자극 훈련/.test(t)) {
    const m = /(\d+m\s*×\s*[\d~]+)/.exec(t)
    return m ? `자극 ${m[1].replace(/\s+/g, '')}` : '자극 훈련'
  }
  const lsd = /^(?:테이퍼\s+)?(LSD|거리주)\s*([\d.]+km)/.exec(t)
  if (lsd) return `${lsd[1]} ${lsd[2]}`
  return stripParens(t).split(' · ')[0].trim()
}

/** 월간 표 핵심 훈련 — 그 달 마지막 주의 포인트 훈련 + 거리주를 2줄로 */
function monthKeyLines(keySessions: string[], plan: TrainingPlan): string[] {
  if (!keySessions.length) return ['—']
  const last = keySessions[keySessions.length - 1]
  const out: string[] = []
  last.split(' / ').forEach((part, idx) => {
    let p = part.trim()
    if (idx === 0) p = p.replace(/^\d+주\s+/, '')
    const m = /^(\S+)\s*(?:·\s*)?(.+)$/.exec(p)
    if (!m) {
      out.push(p)
      return
    }
    out.push(`${m[1]} ${shortSessionLabel(m[2], plan)}`)
  })
  return out
}

const SUMMARY_COLS = [13, 12, 12, 12, 12, 12, 12, 19]

function buildSummarySheet(wb: Workbook, plan: TrainingPlan, generatedAt: string): void {
  const ws = wb.addWorksheet('요약', {
    views: [{ showGridLines: false }],
    properties: { tabColor: { argb: argb(COLORS.primary) } },
  })
  setColumnWidths(ws, SUMMARY_COLS)
  const colW = SUMMARY_COLS

  const input = plan.input
  const w = plan.weight
  const v = plan.vdot
  const dur = PLANNER_DURATIONS[input.duration]
  const gapMode = v.currentVdot != null && Math.abs(v.endVdot - v.startVdot) > 0.05
  const raceDate = plan.weeks[plan.weeks.length - 1].endDate
  const avgKm = Math.round((plan.weeks.reduce((a, wk) => a + wk.totalKm, 0) / plan.weeksCount) * 10) / 10
  const peakKm = Math.max(...plan.weeks.map((wk) => wk.totalKm))
  const athlete = input.athleteName?.trim() || '회원 미입력'
  const hasCurrent =
    input.currentDistance != null && input.currentSeconds != null && Number(input.currentSeconds) > 0
  const verifyCount = plan.warnings.length + w.warnings.length

  let r = 1
  const spacer = (h = 6) => {
    putRow(ws, r, [{ c: 1, span: 8, v: '', fill: COLORS.white }], colW, { height: h })
    r += 1
  }
  const section = (title: string) => {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: title,
          font: { size: 11, bold: true, color: COLORS.primaryDark },
          fill: COLORS.skyBg,
          indent: 1,
        },
      ],
      colW,
      { height: 22 },
    )
    r += 1
  }
  const note = (
    text: string,
    opts: { size?: number; color?: string; bold?: boolean; fill?: string; italic?: boolean } = {},
  ) => {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: text,
          font: {
            size: opts.size ?? 8.5,
            color: opts.color ?? COLORS.muted,
            bold: opts.bold ?? false,
            italic: opts.italic ?? false,
          },
          fill: opts.fill,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 15 },
    )
    r += 1
  }

  /* 1) 타이틀 배너 */
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 8,
        v: '원스텝 맞춤 훈련 스케줄',
        font: { size: 18, bold: true, color: COLORS.white },
        fill: COLORS.primary,
        indent: 1,
      },
    ],
    colW,
    { height: 32 },
  )
  r += 1
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 8,
        v: `ONE STEP TRAINING CENTER   ·   ${athlete}   ·   ${plan.goal.label} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)   ·   ${plan.weeks[0].startDate} ~ ${raceDate}`,
        font: { size: 9.5, bold: true, color: COLORS.white },
        fill: COLORS.secondary,
        indent: 1,
      },
    ],
    colW,
    { height: 20 },
  )
  r += 1
  spacer(6)

  /* 2) 핵심 숫자 카드 4개 — 목표 기록 · 기간 · 체중 · 지수 갭 */
  section('■ 핵심 요약')

  let weightValue: string
  let weightSub: string
  if (w.status === 'loss') {
    weightValue = `${w.currentKg} → ${w.targetKg}kg`
    weightSub = `권장 감량 −${w.recommendedLossKg}kg · 주 ${w.weeklyRateKg}kg`
  } else if (w.status === 'underweight') {
    weightValue = `${w.currentKg}kg`
    weightSub = '저체중 · 감량 없이 체중 유지'
  } else if (w.status === 'hold') {
    weightValue = `${w.currentKg}kg`
    weightSub = '감량 보류 · 체중 유지'
  } else {
    weightValue = `${w.currentKg}kg 유지`
    weightSub = `적정 범위 ${w.band.lowKg}~${w.band.highKg}kg`
  }

  let vdotValue: string
  let vdotSub: string
  if (!hasCurrent) {
    vdotValue = v.goalVdot.toFixed(1)
    vdotSub = '목표 기록 기준 지수'
  } else if (gapMode) {
    vdotValue = `+${(v.gap ?? Math.max(0, v.goalVdot - v.startVdot)).toFixed(1)}`
    vdotSub =
      v.shortfall > 0
        ? `상한 +${v.achievableGain.toFixed(1)} · 초과 ${v.shortfall.toFixed(1)}`
        : `시작 ${v.startVdot.toFixed(1)} → 목표 ${v.endVdot.toFixed(1)}`
  } else {
    vdotValue = '유지'
    vdotSub = `현재 ${(v.currentVdot ?? v.goalVdot).toFixed(1)} · 목표 ${v.goalVdot.toFixed(1)}`
  }

  const cards: Array<{ label: string; value: string; sub: string; tone?: 'blue' | 'green' | 'amber' | 'rose' }> = [
    {
      label: '목표 기록',
      value: plan.goal.timeLabel,
      sub: `${plan.goal.label} · 평균 ${plan.goal.paceLabel}`,
    },
    {
      label: '훈련 기간',
      value: `${dur.label} · ${plan.weeksCount}주`,
      sub: `주 ${input.daysPerWeek}일 · 주간 ${avgKm}~${peakKm}km`,
    },
    {
      label: '현재 → 목표 체중',
      value: weightValue,
      sub: weightSub,
      tone: w.status === 'loss' ? 'green' : w.status === 'underweight' || w.status === 'hold' ? 'amber' : 'blue',
    },
    {
      label: '지수 갭 (VDOT)',
      value: vdotValue,
      sub: vdotSub,
      tone: hasCurrent && gapMode ? 'amber' : 'blue',
    },
  ]

  putRow(
    ws,
    r,
    cards.map((cd, i) => ({
      c: 1 + i * 2,
      span: 2,
      v: cd.label,
      font: { size: 8.5, bold: true, color: COLORS.primary },
      fill: COLORS.skySoft,
      h: 'center' as const,
      border: true,
      borderColor: COLORS.sky300,
    })),
    colW,
    { height: 18 },
  )
  r += 1
  putRow(
    ws,
    r,
    cards.map((cd, i) => ({
      c: 1 + i * 2,
      span: 2,
      v: rt([
        { text: cd.value, size: 14, bold: true, color: COLORS.ink },
        { text: `\n${cd.sub}`, size: 8.5, color: COLORS.muted },
      ]),
      fill: COLORS.white,
      h: 'center' as const,
      vAlign: 'middle' as const,
      border: true,
      borderColor: COLORS.sky300,
    })),
    colW,
    { minHeight: 40 },
  )
  r += 1

  if (verifyCount > 0) {
    const danger = plan.warnings.some((x) => x.level === 'danger')
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: `⚠ 확인이 필요한 안내 ${verifyCount}건은 「코칭 가이드」 시트에 정리했습니다.`,
          font: { size: 8.5, bold: true, color: danger ? COLORS.roseInk : COLORS.amberInk },
          fill: danger ? COLORS.roseBg : COLORS.amberBg,
          border: true,
          borderColor: danger ? COLORS.roseInk : COLORS.amberInk,
          indent: 1,
        },
      ],
      colW,
      { height: 19 },
    )
    r += 1
  }
  spacer(6)

  /* 3) 트레이닝 랩 페이스 (E · M · T · I · R) */
  section('■ 트레이닝 랩 페이스 (E · M · T · I · R)')
  note(
    gapMode
      ? `주차별 지수 ${v.startVdot.toFixed(1)} → ${v.endVdot.toFixed(1)} · 목표(${plan.goal.timeLabel}) / 시작 페이스 순 · 400m·1km·2km 랩 타임 포함`
      : `${plan.goal.label} ${plan.goal.timeLabel} 기준 · 지수 ${v.goalVdot.toFixed(1)} (${v.goalLevel}) · 400m·1km·2km 랩 타임 포함`,
    { size: 8, color: COLORS.muted },
  )

  const goalTable = buildPaceTable(v.goalResult, plan.hr.zones)
  const startTable = buildPaceTable(v.startResult, plan.hr.zones)
  const paceHeader: PutDef[] = [
    { c: 1, v: '구간', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
  ]
  if (gapMode) {
    paceHeader.push(
      { c: 2, v: '목표', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 3, v: '시작', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    )
  } else {
    paceHeader.push({
      c: 2,
      span: 2,
      v: '페이스 (/km)',
      font: { size: 9, bold: true, color: COLORS.white },
      fill: COLORS.primary,
      h: 'center',
      border: true,
      borderColor: COLORS.primary,
    })
  }
  paceHeader.push(
    { c: 4, v: '400m', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 5, v: '1,000m', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 6, v: '2,000m', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 7, span: 2, v: '심박 목표', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
  )
  const paceStart = r
  putRow(ws, r, paceHeader, colW, { height: 20 })
  r += 1
  goalTable.forEach((row, i) => {
    const range = row.rangeLabel.replace(/\/km\s*$/, '')
    const defs: PutDef[] = [
      {
        c: 1,
        v: `${row.key} · ${row.name}`,
        font: { size: 10, bold: true, color: COLORS.primary },
        fill: COLORS.skySoft,
        h: 'center',
        border: true,
      },
    ]
    if (gapMode) {
      defs.push({ c: 2, v: range, font: { size: 9, bold: true, color: COLORS.ink }, h: 'center', border: true })
      defs.push({
        c: 3,
        v: startTable[i].rangeLabel.replace(/\/km\s*$/, ''),
        font: { size: 8.5, color: COLORS.slate600 },
        h: 'center',
        border: true,
      })
    } else {
      defs.push({ c: 2, span: 2, v: range, font: { size: 10, bold: true, color: COLORS.ink }, h: 'center', border: true })
    }
    defs.push(
      { c: 4, v: row.lap400.replace(/^400m\s*/, ''), font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
      { c: 5, v: row.lap1000.replace(/^1km\s*/, ''), font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
      { c: 6, v: row.lap2000.replace(/^2km\s*/, ''), font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
      { c: 7, span: 2, v: row.hrLabel, font: { size: 8.5, bold: true, color: COLORS.rose700 }, h: 'center', border: true },
    )
    putRow(ws, r, defs, colW, { height: 20 })
    r += 1
  })
  outlineRange(ws, paceStart, 1, r - 1, 8)
  spacer(6)

  /* 4) 월별 목표 · 거리 표 */
  section('■ 월별 목표 · 거리')
  const monthStart = r
  putRow(
    ws,
    r,
    [
      { c: 1, v: '월', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 2, span: 2, v: '기간', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 4, v: '단계', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 5, v: '평균 주간', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 6, v: '피크 주간', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 7, v: '월말 체중', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 8, v: '핵심 훈련', font: { size: 8.5, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    ],
    colW,
    { height: 22 },
  )
  r += 1
  for (const m of plan.months) {
    const firstWeek = plan.weeks[m.startWeek - 1]
    const pastel = PHASE_PASTEL[firstWeek?.phase ?? 'base']
    const keyLines = monthKeyLines(m.keySessions, plan)
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          v: rt([
            { text: `${m.index}개월차`, size: 10, bold: true, color: pastel.ink },
            { text: `\n${m.startWeek}~${m.endWeek}주`, size: 8, color: COLORS.slate600 },
          ]),
          fill: pastel.bg,
          h: 'center',
          vAlign: 'middle',
          border: true,
        },
        {
          c: 2,
          span: 2,
          v: `${compactDate(m.startDate)} ~ ${compactDate(m.endDate)}`,
          font: { size: 8.5, color: COLORS.slate700 },
          fill: pastel.bg,
          h: 'center',
          border: true,
        },
        {
          c: 4,
          v: m.phaseNames.map((p) => p.split(' · ')[0]).join(' → '),
          font: { size: 8, bold: true, color: pastel.ink },
          fill: pastel.bg,
          h: 'center',
          border: true,
        },
        { c: 5, v: `${m.avgWeeklyKm}km`, font: { size: 9.5, bold: true, color: COLORS.ink }, fill: pastel.bg, h: 'center', border: true },
        { c: 6, v: `${m.peakWeeklyKm}km`, font: { size: 9.5, bold: true, color: COLORS.ink }, fill: pastel.bg, h: 'center', border: true },
        { c: 7, v: `${m.weightMilestoneKg}kg`, font: { size: 9.5, bold: true, color: COLORS.primaryDark }, fill: pastel.bg, h: 'center', border: true },
        {
          c: 8,
          v: keyLines.join('\n'),
          font: { size: 8, color: COLORS.slate700 },
          fill: pastel.bg,
          vAlign: 'middle',
          border: true,
        },
      ],
      colW,
      { minHeight: 30 },
    )
    r += 1
  }
  outlineRange(ws, monthStart, 1, r - 1, 8)
  spacer(4)

  /* 꼬리말 — 긴 설명은 코칭 가이드로 */
  note(
    `※ 세부 세트·보강·코칭 메모는 「일간 상세」, 감량 근거·심박 구간·코칭 원칙은 「코칭 가이드」 시트에 정리했습니다.   |   생성일 ${generatedAt}   |   원스텝 트레이닝 센터`,
    { size: 8, color: COLORS.faint },
  )

  /* 인쇄 설정: A4 세로 1페이지 고정 */
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    verticalCentered: false,
    margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
  }
  ws.headerFooter = { oddFooter: '&L원스텝 트레이닝 센터&R요약 · &P / &N' }
}

/* ------------------------------------------------------------------ */
/*  주간 표 셀 파생 규칙 — 핵심만 3~4줄로                                 */
/* ------------------------------------------------------------------ */

/** 괄호 설명 제거: "1km × 4 (r 200m 2분)" → "1km × 4" */
function stripParens(text: string): string {
  return String(text)
    .replace(/\s*\([^)]*\)/g, '')
    .trim()
}

/** 주간 표 둘째 줄 — 훈련명 + 핵심 거리 (짧고 굵게) */
function compactDayHeadline(day: PlannerDay, goalLabel: string): string {
  if (day.kind === 'race') return `★ ${goalLabel}`
  if (day.kind === 'rest') return '휴식'
  if (day.kind === 'recovery') return day.title
  if (day.kind === 'easy') {
    return day.title.replace(/\s*\+\s*스트라이드.*$/, '').trim()
  }
  if (day.kind === 'long') {
    return stripParens(day.title).replace(/^테이퍼\s+/, '').trim()
  }
  if (day.kind === 'speed') {
    const stride = /스트라이드\s*([\d.]+\s*m\s*×\s*\d+)/.exec(day.title)
    if (stride) return `스트라이드 ${stride[1]}`
    return stripParens(day.title)
  }
  if (day.kind === 'tempo') {
    let t = day.title.replace(/\s*·\s*[TM]\s*페이스.*$/, '')
    t = stripParens(t)
    return t
  }
  if (day.kind === 'hills') {
    return `언덕 ${stripParens(day.title)}`
  }
  if (day.kind === 'interval' || day.kind === 'threshold') {
    let t = stripParens(day.title).replace(/^자극 훈련:\s*/, '자극 ')
    if (t.includes(' + ')) t = t.split(' + ')[0].trim()
    return t
  }
  return stripParens(day.title)
}

/** 페이스 텍스트에서 첫 구간만: "I 4'12"~4'23"/km · 1km ... ×4" → "I 4'12"~4'23"" */
function shortPaceRange(paceText: string | null): string {
  if (!paceText) return ''
  return paceText
    .split(' · ')[0]
    .split(' → ')[0]
    .trim()
    .replace(/\/km\s*$/, '')
    .trim()
}

/** 포인트 훈련의 회복(인터벌 r 거리 등) 한 조각 */
function recoverySuffix(day: PlannerDay): string {
  if (day.kind === 'hills') return ' · 내리막'
  if (day.kind === 'interval' || day.kind === 'threshold' || day.kind === 'speed') {
    const dist = /\(r\s*(\d+m)/.exec(day.title)
    if (dist) return ` · r${dist[1]}`
    const sec = /\(r\s*([\d~]+초)/.exec(day.title)
    if (sec) {
      const first = /(\d+)/.exec(sec[1])
      return first ? ` · r${first[1]}초` : ''
    }
    if (day.kind === 'speed') {
      const walk = /걷기\s*회복\s*(\d+초)/.exec(day.main.join(' '))
      if (walk) return ` · 걷기 ${walk[1]}`
    }
  }
  return ''
}

/** 주간 표 셋째 줄 — 핵심 수치 1줄 */
function compactDayMetric(day: PlannerDay): string {
  if (day.kind === 'rest' || day.kind === 'recovery') return '가벼운 회복'
  if (day.kind === 'race') {
    const base = shortPaceRange(day.paceText)
    return base ? `목표 ${base}` : day.title
  }
  const base = shortPaceRange(day.paceText)
  if (!base) {
    if (day.durationMin) return formatDurationLabel(day.durationMin)
    return day.kindLabel
  }
  return `${base}${recoverySuffix(day)}`
}

/** 주간 표 선택 4줄 — 짧은 태그 칩 (+ 보강 / + 스트라이드 / 후반 M) */
function compactDayTags(day: PlannerDay): Array<{ text: string; color: string; bold?: boolean }> {
  const tags: Array<{ text: string; color: string; bold?: boolean }> = []
  if (day.strength) tags.push({ text: '+ 보강', color: COLORS.violetInk, bold: true })
  if (day.kind !== 'speed' && day.kind !== 'race' && /스트라이드/.test(day.title)) {
    tags.push({ text: '+ 스트라이드', color: COLORS.slate600 })
  }
  if (day.kind === 'long') {
    if (/후반\s*\d+km\s*M/.test(day.title)) tags.push({ text: '+ 후반 M', color: COLORS.greenInk })
    else if (/후반 빌드업/.test(day.title)) tags.push({ text: '+ 후반 빌드업', color: COLORS.greenInk })
  }
  return tags
}

/* ------------------------------------------------------------------ */
/*  시트 2 — 주간 스케줄 표 (초간결 · 월~일 달력형)                        */
/* ------------------------------------------------------------------ */

const WEEK_COLS = [16, 13.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5]

const LEGEND: Array<{ label: string; bg: string; fg: string; bold?: boolean }> = [
  { label: '휴식', bg: COLORS.slateBg, fg: COLORS.muted },
  { label: '이지런', bg: COLORS.sky100, fg: COLORS.skyInk },
  { label: '포인트', bg: COLORS.amberBg, fg: COLORS.amberInk },
  { label: 'LSD', bg: COLORS.greenBg, fg: COLORS.greenInk },
  { label: '+ 보강 태그', bg: COLORS.violetBg, fg: COLORS.violetInk },
  { label: '디로딩', bg: COLORS.tealBg, fg: COLORS.tealInk },
  { label: 'RACE DAY', bg: COLORS.primary, fg: COLORS.white, bold: true },
]

type DayCell = { value: RichValue; fill: string; lines: number }

/** 주간 표 요일 셀 — 날짜 / 훈련명+거리 / 핵심 수치 / (선택) 짧은 태그 3~4줄만 */
function buildDayCell(day: PlannerDay, goalLabel: string): DayCell {
  const fill = dayKindFill(day.kind)
  const dateLabel = compactDate(day.date)
  const isRace = day.kind === 'race'
  const headline = compactDayHeadline(day, goalLabel)
  const metric = compactDayMetric(day)
  const tags = compactDayTags(day)

  const dateColor = isRace ? 'BFDBFE' : COLORS.faint
  const headColor = isRace ? COLORS.white : day.kind === 'rest' ? COLORS.slate600 : COLORS.ink
  const metricColor = isRace ? 'DBEAFE' : day.kind === 'rest' || day.kind === 'recovery' ? COLORS.muted : COLORS.slate600

  const headUnits = textUnits(headline)
  const headSize = headUnits <= 13.5 ? 11.5 : headUnits <= 17 ? 10.5 : 10
  const metricUnits = textUnits(metric)
  const metricSize = metricUnits <= 19.5 ? 8.5 : 8

  const parts: RunSpec[] = [
    { text: dateLabel, size: 7.5, color: dateColor },
    { text: `\n${headline}`, size: headSize, bold: true, color: headColor },
    { text: `\n${metric}`, size: metricSize, color: metricColor },
  ]
  let lines = 3
  if (tags.length > 0) {
    tags.forEach((t, i) => {
      parts.push({
        text: `${i === 0 ? '\n' : '  '}${t.text}`,
        size: 8,
        bold: t.bold ?? false,
        color: t.color,
      })
    })
    lines = 4
  }
  return { value: rt(parts), fill, lines }
}

function buildWeekCellRuns(week: PlannerWeek): { a: RunSpec[]; b: RunSpec[] } {
  const labelInk = week.isDeload ? COLORS.tealInk : COLORS.white
  const subInk = week.isDeload ? COLORS.teal700 : 'DBEAFE'
  const shortPhase = week.phaseName.split(' · ')[0]
  const a: RunSpec[] = [
    { text: `${week.index}주차`, size: 11.5, bold: true, color: labelInk },
    { text: `\n${shortPhase} ${week.phaseWeek}/${week.phaseWeeks}`, size: 8, bold: true, color: subInk },
  ]
  if (week.isDeload) a.push({ text: '\n디로딩 주간', size: 8, bold: true, color: labelInk })
  if (week.isRaceWeek) a.push({ text: '\n레이스 위크', size: 8, bold: true, color: labelInk })
  const b: RunSpec[] = [
    { text: `주간 ${formatKm(week.totalKm)}`, size: 10.5, bold: true, color: COLORS.ink },
    { text: `\n체중 ${week.weightKg}kg`, size: 8.5, bold: true, color: COLORS.slate600 },
    { text: `\n지수 ${week.vdot.toFixed(1)}`, size: 8, color: COLORS.muted },
  ]
  return { a, b }
}

function buildWeeklySheet(wb: Workbook, plan: TrainingPlan): void {
  const ws = wb.addWorksheet('주간 스케줄 표', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 4, showGridLines: false }],
    properties: { tabColor: { argb: argb(COLORS.secondary) } },
  })
  setColumnWidths(ws, WEEK_COLS)
  const colW = WEEK_COLS
  const input = plan.input
  const dur = PLANNER_DURATIONS[input.duration]
  const athlete = input.athleteName?.trim() || '회원 미입력'
  const firstDate = plan.weeks[0].startDate
  const lastDate = plan.weeks[plan.weeks.length - 1].endDate
  const goalLabel = plan.goal.label

  /* 1) 타이틀 배너 */
  putRow(
    ws,
    1,
    [
      {
        c: 1,
        span: 9,
        v: '원스텝 맞춤 훈련 · 주간 스케줄 표',
        font: { size: 16, bold: true, color: COLORS.white },
        fill: COLORS.primary,
        indent: 1,
      },
    ],
    colW,
    { height: 28 },
  )
  putRow(
    ws,
    2,
    [
      {
        c: 1,
        span: 9,
        v: `${athlete}   ·   ${goalLabel} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)   ·   ${firstDate} ~ ${lastDate}`,
        font: { size: 9.5, bold: true, color: COLORS.white },
        fill: COLORS.secondary,
        indent: 1,
      },
    ],
    colW,
    { height: 19 },
  )

  /* 2) 색상 범례 (한 줄) */
  const legendDefs: PutDef[] = [
    {
      c: 1,
      span: 2,
      v: '색상 범례',
      font: { size: 9, bold: true, color: COLORS.primaryDark },
      fill: COLORS.skyBg,
      h: 'center',
      border: true,
      borderColor: COLORS.white,
    },
    ...LEGEND.map<PutDef>((item, i) => ({
      c: 3 + i,
      v: item.label,
      font: { size: 8.5, bold: item.bold ?? true, color: item.fg },
      fill: item.bg,
      h: 'center',
      border: true,
      borderColor: COLORS.white,
    })),
  ]
  putRow(ws, 3, legendDefs, colW, { height: 20 })

  /* 3) 요일 헤더 */
  const headerDefs: PutDef[] = [
    {
      c: 1,
      v: '주차 · 단계',
      font: { size: 10, bold: true, color: COLORS.white },
      fill: COLORS.navy,
      h: 'center',
      border: true,
      borderColor: COLORS.white,
    },
    {
      c: 2,
      v: '주간 거리 · 체중',
      font: { size: 10, bold: true, color: COLORS.white },
      fill: COLORS.navy,
      h: 'center',
      border: true,
      borderColor: COLORS.white,
    },
    ...PLANNER_WEEKDAYS.map<PutDef>((label, i) => ({
      c: 3 + i,
      v: label,
      font: { size: 12, bold: true, color: COLORS.white },
      fill: COLORS.primary,
      h: 'center',
      border: true,
      borderColor: COLORS.white,
    })),
  ]
  putRow(ws, 4, headerDefs, colW, { height: 21 })

  /* 4) 주차별 달력 행 — 슬림 높이 */
  let r = 5
  for (const week of plan.weeks) {
    const { a, b } = buildWeekCellRuns(week)
    const aFill = week.isDeload ? COLORS.tealBg : week.isRaceWeek ? '1E3A8A' : COLORS.primary
    const bFill = week.isDeload ? COLORS.tealBg : week.isRaceWeek ? COLORS.skyBg : COLORS.slate50
    const defs: PutDef[] = [
      {
        c: 1,
        v: rt(a),
        fill: aFill,
        h: 'center',
        vAlign: 'middle',
        border: true,
        borderColor: COLORS.line,
      },
      {
        c: 2,
        v: rt(b),
        fill: bFill,
        h: 'center',
        vAlign: 'middle',
        border: true,
        borderColor: COLORS.line,
      },
    ]
    let hasTagLine = false
    for (const day of week.days) {
      const dayIdx = PLANNER_WEEKDAYS.indexOf(day.weekday)
      const col = 3 + (dayIdx >= 0 ? dayIdx : 0)
      const cell = buildDayCell(day, goalLabel)
      if (cell.lines >= 4) hasTagLine = true
      defs.push({
        c: col,
        v: cell.value,
        fill: cell.fill,
        h: 'left',
        vAlign: 'top',
        border: true,
        borderColor: COLORS.line,
      })
    }
    putRow(ws, r, defs, colW, { height: hasTagLine ? 58 : 48 })
    r += 1
  }

  /* 5) 바닥 안내 */
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 9,
        v: '※ 셀에는 핵심만 표시합니다. 세부 세트·보강 루틴·코칭 메모는 「일간 상세」, 감량 근거·심박 구간·코칭 원칙은 「코칭 가이드」 시트를 확인하세요.',
        font: { size: 8, color: COLORS.muted },
        fill: COLORS.skySoft,
        border: true,
        borderColor: COLORS.lineSoft,
        indent: 1,
      },
    ],
    colW,
    { height: 18 },
  )

  /* 인쇄 설정: A4 가로 · 1페이지 너비 맞춤 · 상단 4행 반복 */
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    verticalCentered: false,
    printTitlesRow: '1:4',
    margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.4, header: 0.15, footer: 0.2 },
  }
  ws.headerFooter = { oddFooter: `&L원스텝 맞춤 훈련 · 주간 스케줄 표&R${athlete} · &P / &N` }
}

/* ------------------------------------------------------------------ */
/*  시트 3 — 일간 상세 (복잡한 설명을 모은 뒷장)                           */
/* ------------------------------------------------------------------ */

const DETAIL_COLS = [7, 6, 11, 5, 12, 20, 11, 26, 8, 8, 22, 22, 48, 30, 38]

const DETAIL_HEADERS = [
  '개월차',
  '주차',
  '날짜',
  '요일',
  '단계',
  '주제',
  '구분',
  '훈련',
  '거리(km)',
  '시간(분)',
  '페이스',
  '심박',
  '메인 내용',
  '보강',
  '코칭 메모',
]

function buildDetailSheet(wb: Workbook, plan: TrainingPlan): void {
  const ws = wb.addWorksheet('일간 상세', {
    views: [{ state: 'frozen', xSplit: 4, ySplit: 3, showGridLines: false }],
    properties: { tabColor: { argb: argb(COLORS.sky300) } },
  })
  setColumnWidths(ws, DETAIL_COLS)
  const colW = DETAIL_COLS
  const input = plan.input
  const dur = PLANNER_DURATIONS[input.duration]
  const athlete = input.athleteName?.trim() || '회원 미입력'

  putRow(
    ws,
    1,
    [
      {
        c: 1,
        span: DETAIL_COLS.length,
        v: '원스텝 맞춤 훈련 · 일간 상세',
        font: { size: 15, bold: true, color: COLORS.white },
        fill: COLORS.primary,
        indent: 1,
      },
    ],
    colW,
    { height: 28 },
  )
  putRow(
    ws,
    2,
    [
      {
        c: 1,
        span: DETAIL_COLS.length,
        v: `${athlete}   ·   ${plan.goal.label} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)   ·   ${plan.weeks[0].startDate} ~ ${plan.weeks[plan.weeks.length - 1].endDate}   ·   총 ${plan.weeksCount * 7}일   ·   세부 세트·보강·코칭 메모 전문`,
        font: { size: 9, bold: true, color: COLORS.white },
        fill: COLORS.secondary,
        indent: 1,
      },
    ],
    colW,
    { height: 19 },
  )
  putRow(
    ws,
    3,
    DETAIL_HEADERS.map<PutDef>((label, i) => ({
      c: i + 1,
      v: label,
      font: { size: 9.5, bold: true, color: COLORS.white },
      fill: COLORS.primary,
      h: 'center',
      border: true,
      borderColor: COLORS.white,
    })),
    colW,
    { height: 26 },
  )

  let r = 4
  for (const week of plan.weeks) {
    const monthIdx = monthIndexForWeek(plan, week.index)
    const stripe = week.index % 2 === 0 ? COLORS.slate50 : COLORS.white
    for (const day of week.days) {
      const isRace = day.kind === 'race'
      const rowFill = isRace ? 'EFF6FF' : stripe
      const kindFill = dayKindFill(day.kind)
      const kindText = day.kind === 'race' ? COLORS.white : dayKindLegendInk(day.kind)
      const defs: PutDef[] = [
        { c: 1, v: monthIdx, font: { size: 9, color: COLORS.slate600 }, h: 'center', fill: rowFill, border: true },
        {
          c: 2,
          v: week.index,
          font: { size: 9, bold: true, color: week.isDeload ? COLORS.tealInk : COLORS.slate600 },
          h: 'center',
          fill: week.isDeload ? COLORS.tealBg : rowFill,
          border: true,
        },
        { c: 3, v: day.date, font: { size: 9, color: COLORS.slate700 }, h: 'center', fill: rowFill, border: true },
        { c: 4, v: day.weekday, font: { size: 9, bold: true, color: COLORS.slate700 }, h: 'center', fill: rowFill, border: true },
        { c: 5, v: week.phaseName, font: { size: 9, color: COLORS.slate700 }, fill: rowFill, border: true },
        { c: 6, v: week.theme, font: { size: 8.5, color: COLORS.slate600 }, fill: rowFill, border: true },
        {
          c: 7,
          v: day.kindLabel,
          font: { size: 8.5, bold: true, color: kindText },
          h: 'center',
          fill: kindFill,
          border: true,
        },
        { c: 8, v: day.title, font: { size: 9, bold: day.isKey, color: isRace ? COLORS.primaryDark : COLORS.ink }, fill: rowFill, border: true },
        {
          c: 9,
          v: day.kind === 'rest' ? null : day.distanceKm,
          font: { size: 9, color: COLORS.slate700 },
          h: 'center',
          fill: rowFill,
          border: true,
          numFmt: '0.0',
        },
        {
          c: 10,
          v: day.durationMin ?? null,
          font: { size: 9, color: COLORS.slate700 },
          h: 'center',
          fill: rowFill,
          border: true,
          numFmt: '0',
        },
        { c: 11, v: day.paceText ?? '', font: { size: 8.5, color: COLORS.skyInk }, fill: rowFill, border: true },
        { c: 12, v: day.hrText ?? '', font: { size: 8.5, color: COLORS.roseInk }, fill: rowFill, border: true },
        { c: 13, v: day.main.join('\n'), font: { size: 8.5, color: COLORS.slate700 }, fill: rowFill, border: true },
        { c: 14, v: day.strength ?? '', font: { size: 8.5, color: COLORS.violetInk }, fill: rowFill, border: true },
        { c: 15, v: day.note ? (day.note.startsWith('※') ? day.note : `※ ${day.note}`) : '', font: { size: 8.5, color: COLORS.muted }, fill: rowFill, border: true },
      ]
      putRow(ws, r, defs, colW, { minHeight: 18 })
      r += 1
    }
  }

  ws.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 3, column: DETAIL_COLS.length },
  }

  ws.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    verticalCentered: false,
    printTitlesRow: '1:3',
    margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.4, header: 0.15, footer: 0.2 },
  }
  ws.headerFooter = { oddFooter: `&L원스텝 맞춤 훈련 · 일간 상세&R${athlete} · &P / &N` }
}

/* ------------------------------------------------------------------ */
/*  시트 4 — 코칭 가이드 (긴 설명 전용)                                   */
/* ------------------------------------------------------------------ */

const GUIDE_COLS = [11, 14, 14, 14, 14, 16, 20]

function buildGuideSheet(wb: Workbook, plan: TrainingPlan, generatedAt: string): void {
  const ws = wb.addWorksheet('코칭 가이드', {
    views: [{ showGridLines: false }],
    properties: { tabColor: { argb: argb(COLORS.teal700) } },
  })
  setColumnWidths(ws, GUIDE_COLS)
  const colW = GUIDE_COLS
  const input = plan.input
  const w = plan.weight
  const v = plan.vdot
  const dur = PLANNER_DURATIONS[input.duration]
  const gapMode = v.currentVdot != null && Math.abs(v.endVdot - v.startVdot) > 0.05
  const athlete = input.athleteName?.trim() || '회원 미입력'

  let r = 1
  const spacer = (h = 6) => {
    putRow(ws, r, [{ c: 1, span: 7, v: '', fill: COLORS.white }], colW, { height: h })
    r += 1
  }
  const section = (title: string) => {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 7,
          v: title,
          font: { size: 11, bold: true, color: COLORS.primaryDark },
          fill: COLORS.skyBg,
          indent: 1,
        },
      ],
      colW,
      { height: 20 },
    )
    r += 1
  }
  const note = (
    text: string,
    opts: { size?: number; color?: string; bold?: boolean; fill?: string; height?: number } = {},
  ) => {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 7,
          v: text,
          font: { size: opts.size ?? 8, color: opts.color ?? COLORS.faint, bold: opts.bold ?? false },
          fill: opts.fill,
          indent: 1,
        },
      ],
      colW,
      opts.height ? { height: opts.height } : { minHeight: 15 },
    )
    r += 1
  }
  const headCell = (c: number, span: number, text: string): PutDef => ({
    c,
    span,
    v: text,
    font: { size: 9, bold: true, color: COLORS.white },
    fill: COLORS.primary,
    h: 'center',
    border: true,
    borderColor: COLORS.primary,
  })

  /* 타이틀 배너 */
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 7,
        v: '원스텝 맞춤 훈련 · 코칭 가이드',
        font: { size: 16, bold: true, color: COLORS.white },
        fill: COLORS.primary,
        indent: 1,
      },
    ],
    colW,
    { height: 28 },
  )
  r += 1
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 7,
        v: `ONE STEP TRAINING CENTER   ·   ${athlete}   ·   ${plan.goal.label} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)   ·   생성일 ${generatedAt}`,
        font: { size: 9.5, bold: true, color: COLORS.white },
        fill: COLORS.secondary,
        indent: 1,
      },
    ],
    colW,
    { height: 18 },
  )
  r += 1
  spacer(2)

  /* 1) 감량 · 체중 관리 근거 */
  section('■ 감량 · 체중 관리 근거')
  const statusStyle =
    w.status === 'loss'
      ? { fill: COLORS.greenBg, color: COLORS.greenInk }
      : w.status === 'underweight'
        ? { fill: COLORS.roseBg, color: COLORS.roseInk }
        : w.status === 'hold'
          ? { fill: COLORS.amberBg, color: COLORS.amberInk }
          : { fill: COLORS.sky100, color: COLORS.skyInk }
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 7,
        v: `상태   ${w.statusLabel}`,
        font: { size: 9.5, bold: true, color: statusStyle.color },
        fill: statusStyle.fill,
        border: true,
        borderColor: statusStyle.color,
        indent: 1,
      },
    ],
    colW,
    { height: 20 },
  )
  r += 1
  putRow(ws, r, [headCell(1, 2, '항목'), headCell(3, 5, '내용')], colW, { height: 19 })
  r += 1
  const kv = (label: string, value: string, opts: { fill?: string; color?: string; bold?: boolean } = {}) => {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 2,
          v: label,
          font: { size: 9, bold: true, color: COLORS.skyInk },
          fill: COLORS.sky50,
          border: true,
          indent: 1,
        },
        {
          c: 3,
          span: 5,
          v: value,
          font: { size: 9, color: opts.color ?? COLORS.slate700, bold: opts.bold ?? false },
          fill: opts.fill,
          border: true,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 18 },
    )
    r += 1
  }
  kv(
    'BMI · 적정 체중',
    `${w.bmi.toFixed(1)} (${w.bmiLabel}) · 러너 적정 BMI ${w.band.lowBmi}~${w.band.highBmi} (${w.band.lowKg}~${w.band.highKg}kg)`,
  )
  kv(
    '권장 감량 · 목표 체중',
    w.recommendedLossKg > 0
      ? `${w.recommendedLossKg}kg 감량 → 목표 체중 ${w.targetKg}kg (현재 ${w.currentKg}kg)`
      : `감량 없음 · 현재 ${w.currentKg}kg 유지`,
  )
  kv('주당 감량 · 안전 상한', `주 ${w.weeklyRateKg}kg · 안전 상한 ${w.maxSafeWeeklyRateKg}kg/주`)
  kv('안전 상한 안내', w.safeRateNote || '—')
  kv('예상 페이스 이득', w.paceGainNote || '—')
  kv(
    '월별 체중 목표',
    w.monthlyMilestones.length > 0
      ? w.monthlyMilestones
          .map((m) => `${m.month}개월(${m.endWeek}주) ${m.weightKg}kg`)
          .join(' · ')
      : `감량 없음 — 현재 ${w.currentKg}kg 유지`,
  )
  kv(
    '컨디션',
    `근력 ${STRENGTH_LEVEL_LABELS[input.strengthLevel]} · 근육 ${MUSCLE_CONDITION_LABELS[input.muscleCondition]}`,
  )
  if (w.rationale.length > 0) {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 7,
          v: '감량 근거',
          font: { size: 8.5, bold: true, color: COLORS.skyInk },
          fill: COLORS.skySoft,
          border: true,
          indent: 1,
        },
      ],
      colW,
      { height: 17 },
    )
    r += 1
    for (const line of w.rationale) {
      putRow(
        ws,
        r,
        [
          {
            c: 1,
            span: 7,
            v: `· ${line}`,
            font: { size: 9, color: COLORS.slate700 },
            border: true,
            indent: 1,
          },
        ],
        colW,
        { minHeight: 18 },
      )
      r += 1
    }
  }
  const planWarningTexts = new Set(plan.warnings.map((item) => item.text.trim()))
  for (const t of w.warnings.filter((text) => !planWarningTexts.has(text.trim()))) {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 7,
          v: `[확인]  ${t}`,
          font: { size: 9, bold: true, color: COLORS.amberInk },
          fill: COLORS.amberBg,
          border: true,
          borderColor: COLORS.amberInk,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 20 },
    )
    r += 1
  }
  for (const item of plan.warnings) {
    const style =
      item.level === 'danger'
        ? { fill: COLORS.roseBg, color: COLORS.roseInk, tag: '[주의]' }
        : item.level === 'warn'
          ? { fill: COLORS.amberBg, color: COLORS.amberInk, tag: '[확인]' }
          : { fill: COLORS.sky100, color: COLORS.skyInk, tag: '[안내]' }
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 7,
          v: `${style.tag}  ${item.text}`,
          font: { size: 9, bold: true, color: style.color },
          fill: style.fill,
          border: true,
          borderColor: style.color,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 20 },
    )
    r += 1
  }
  spacer(2)

  /* 2) 심박 7구간 상세 + LT1/LT2 */
  const hrSourceText =
    plan.hr.hrMaxSource === 'input'
      ? '직접 입력'
      : plan.hr.hrMaxSource === 'age'
        ? `나이 ${input.age}세 추정 (208 − 0.7×나이)`
        : '기본값 175 (나이·최대심박수 미입력)'
  section(`■ 심박 구간 (최대심박수 ${plan.hr.hrMax} bpm · ${hrSourceText})`)
  const hrStart = r
  putRow(
    ws,
    r,
    [
      headCell(1, 2, '구간'),
      headCell(3, 1, '강도 (%HRmax)'),
      headCell(4, 1, '심박수 (bpm)'),
      headCell(5, 2, '매칭 페이스'),
      headCell(7, 1, '구간 컬러 밴드'),
    ],
    colW,
    { height: 20 },
  )
  r += 1
  for (const z of plan.hr.zones) {
    const bandColor = z.color.replace('#', '').toUpperCase()
    putRow(
      ws,
      r,
      [
        { c: 1, span: 2, v: z.name, font: { size: 9.5, bold: true, color: COLORS.ink }, border: true, indent: 1 },
        { c: 3, v: `${z.loPct}~${z.hiPct}%`, font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
        { c: 4, v: `${z.low}~${z.high} bpm`, font: { size: 9.5, bold: true, color: COLORS.ink }, h: 'center', border: true },
        { c: 5, span: 2, v: `${z.paceKey} · ${z.paceName}`, font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
        { c: 7, v: '', fill: bandColor, border: true },
      ],
      colW,
      { height: 20 },
    )
    r += 1
  }
  putRow(
    ws,
    r,
    [
      { c: 1, span: 2, v: 'LT1 · 유산소 역치 (75~82%)', font: { size: 9.5, bold: true, color: COLORS.tealInk }, fill: COLORS.tealBg, border: true, indent: 1 },
      { c: 3, span: 2, v: `${plan.hr.lt.lt1.low}~${plan.hr.lt.lt1.high} bpm`, font: { size: 9.5, bold: true, color: COLORS.tealInk }, fill: COLORS.tealBg, h: 'center', border: true },
      { c: 5, span: 3, v: '이 강도 아래(Z2)에서 긴 거리를 편하게 소화합니다. 이지런·LSD·회복 조깅은 LT1 아래로 유지합니다.', font: { size: 8.5, color: COLORS.slate600 }, fill: COLORS.tealBg, border: true },
    ],
    colW,
    { minHeight: 20 },
  )
  r += 1
  putRow(
    ws,
    r,
    [
      { c: 1, span: 2, v: 'LT2 · 젖산 역치 (88~92%)', font: { size: 9.5, bold: true, color: COLORS.amberInk }, fill: COLORS.amberBg, border: true, indent: 1 },
      { c: 3, span: 2, v: `${plan.hr.lt.lt2.low}~${plan.hr.lt.lt2.high} bpm`, font: { size: 9.5, bold: true, color: COLORS.amberInk }, fill: COLORS.amberBg, h: 'center', border: true },
      { c: 5, span: 3, v: '템포·역치 훈련(T 페이스)의 목표 구간입니다. 이 구간을 오래 버티는 힘이 레이스 후반 페이스를 지켜 줍니다.', font: { size: 8.5, color: COLORS.slate600 }, fill: COLORS.amberBg, border: true },
    ],
    colW,
    { minHeight: 21 },
  )
  r += 1
  note('※ 최대심박수 비율 기반 추정치로, 개인별 역치 측정 결과가 아닙니다.', { size: 8, color: COLORS.faint })
  spacer(2)

  /* 3) 트레이닝 랩 페이스 활용법 */
  section('■ 트레이닝 랩 페이스 활용법 (E · M · T · I · R)')
  note(
    gapMode
      ? `주차별 지수 ${v.startVdot.toFixed(1)} → ${v.endVdot.toFixed(1)} · 표는 목표 기록 ${plan.goal.label} ${plan.goal.timeLabel}(지수 ${v.goalVdot.toFixed(1)}) 기준 · 각 주차는 그 주 지수 기준 페이스를 사용`
      : `${plan.goal.label} ${plan.goal.timeLabel} 기준 · 지수 ${v.goalVdot.toFixed(1)} (${v.goalLevel})`,
    { size: 8.5, color: COLORS.muted, height: 17 },
  )
  const goalTable = buildPaceTable(v.goalResult, plan.hr.zones)
  const paceStart = r
  putRow(
    ws,
    r,
    [
      headCell(1, 1, '구간'),
      headCell(2, 1, '이름'),
      headCell(3, 2, '훈련 목적'),
      headCell(5, 2, '페이스 (/km)'),
      headCell(7, 1, '심박 목표'),
    ],
    colW,
    { height: 20 },
  )
  r += 1
  goalTable.forEach((row) => {
    putRow(
      ws,
      r,
      [
        { c: 1, v: row.key, font: { size: 9.5, bold: true, color: COLORS.primary }, fill: COLORS.skySoft, h: 'center', border: true },
        { c: 2, v: row.name, font: { size: 9, bold: true, color: COLORS.ink }, fill: COLORS.skySoft, h: 'center', border: true },
        { c: 3, span: 2, v: row.purpose, font: { size: 9, color: COLORS.slate700 }, border: true, indent: 1 },
        { c: 5, span: 2, v: row.rangeLabel.replace(/\/km\s*$/, ''), font: { size: 9.5, bold: true, color: COLORS.ink }, h: 'center', border: true },
        { c: 7, v: row.hrLabel.replace(/\s*\(.*\)\s*$/, ''), font: { size: 8.5, bold: true, color: COLORS.rose700 }, h: 'center', border: true },
      ],
      colW,
      { height: 19 },
    )
    r += 1
  })
  outlineRange(ws, paceStart, 1, r - 1, 7)
  spacer(2)

  /* 4) 엑셀 62개 공통 코칭 원칙 10가지 (인쇄 시 새 페이지에서 시작) */
  ws.getRow(r - 1).addPageBreak()
  section('■ 원스텝 엑셀 62개 공통 코칭 원칙 10')
  putRow(
    ws,
    r,
    [headCell(1, 1, '#'), headCell(2, 2, '원칙'), headCell(4, 3, '내용'), headCell(7, 1, '출처')],
    colW,
    { height: 20 },
  )
  r += 1
  const principlesStart = r
  plan.principles.forEach((p, i) => {
    putRow(
      ws,
      r,
      [
        { c: 1, v: i + 1, font: { size: 9, bold: true, color: COLORS.primary }, h: 'center', fill: i % 2 === 0 ? COLORS.white : COLORS.slate50, border: true },
        { c: 2, span: 2, v: p.title, font: { size: 9, bold: true, color: COLORS.ink }, fill: i % 2 === 0 ? COLORS.white : COLORS.slate50, border: true, indent: 1 },
        { c: 4, span: 3, v: p.detail, font: { size: 8.5, color: COLORS.slate700 }, fill: i % 2 === 0 ? COLORS.white : COLORS.slate50, border: true, indent: 1 },
        { c: 7, v: p.source, font: { size: 8, color: COLORS.muted }, fill: i % 2 === 0 ? COLORS.white : COLORS.slate50, border: true, indent: 1 },
      ],
      colW,
      { minHeight: 20 },
    )
    r += 1
  })
  outlineRange(ws, principlesStart - 1, 1, r - 1, 7)
  spacer(2)

  /* 5) 부상 · 근육통 · 날씨 대체 원칙 */
  section('■ 부상 · 근육통 · 날씨 대체 원칙')
  putRow(ws, r, [headCell(1, 2, '상황'), headCell(3, 5, '대응 원칙')], colW, { height: 20 })
  r += 1
  const ruleById = new Map(plan.principles.map((p) => [p.id, p.detail]))
  const altRows: Array<[string, string]> = [
    [
      '부상 · 통증',
      '통증이 있는 부위는 훈련을 중단하고 완전 휴식 또는 가벼운 폼롤러·스트레칭으로 전환합니다. 통증이 지속되면 전문가와 상담하세요.',
    ],
    ['근육통 · 피로 80~90%', ruleById.get('adjust-intensity') ?? '강도를 한 템포 낮추고 휴식·수영·바이크로 대체합니다.'],
    ['비 오는 날', '언덕 인터벌은 터널·실내 트레드밀로, 그 외 러닝은 실내 트레드밀로 전환합니다.'],
    ['추운 날', '센터 실내 훈련으로 전환합니다.'],
    ['매우 더운 날', '강도를 낮추고 수분·전해질을 충분히 보충합니다.'],
    ['감량 중 훈련', ruleById.get('energy-gel') ?? '출발 전·후 체중을 체크하고 에너지젤·카드를 지참합니다.'],
    ['포인트 훈련 전날', ruleById.get('pre-massage') ?? '가벼운 마사지·스트레칭을 미리 합니다.'],
    ['주말 조깅', ruleById.get('weekend-once') ?? '토·일 중 1회만 조깅합니다.'],
    ['스파이크 · 카본화', ruleById.get('gear') ?? '스파이크는 인터벌 데이, 카본화는 거리주·레이스 데이에 착용합니다.'],
    ['웨이트 · 보강', ruleById.get('strength') ?? '웨이트는 3세트 이하·6~8회 이하, 세트 휴식 2분으로 진행합니다.'],
    ['폼롤러 · 스트레칭', ruleById.get('foam-roller') ?? '1일 1폼롤러 + 스트레칭 30분을 유지합니다.'],
    ['점진 빌드업', ruleById.get('build-up') ?? '거리주 후반 2~4km는 빌드업으로 마무리합니다.'],
  ]
  const altStart = r
  altRows.forEach(([situation, rule], i) => {
    const fill = i % 2 === 0 ? COLORS.white : COLORS.slate50
    putRow(
      ws,
      r,
      [
        { c: 1, span: 2, v: situation, font: { size: 9, bold: true, color: COLORS.skyInk }, fill: COLORS.sky50, border: true, indent: 1 },
        { c: 3, span: 5, v: rule, font: { size: 8.5, color: COLORS.slate700 }, fill, border: true, indent: 1 },
      ],
      colW,
      { minHeight: 18 },
    )
    r += 1
  })
  outlineRange(ws, altStart - 1, 1, r - 1, 7)
  spacer(2)

  /* 6) 월간 코칭 포인트 · 핵심 훈련 (요약에서 옮겨온 긴 설명) */
  ws.getRow(r - 1).addPageBreak()
  section('■ 월간 코칭 포인트 · 핵심 훈련')
  const monthStart = r
  putRow(
    ws,
    r,
    [headCell(1, 1, '월'), headCell(2, 2, '기간'), headCell(4, 4, '코칭 포인트 · 핵심 훈련')],
    colW,
    { height: 20 },
  )
  r += 1
  for (const m of plan.months) {
    const firstWeek = plan.weeks[m.startWeek - 1]
    const pastel = PHASE_PASTEL[firstWeek?.phase ?? 'base']
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          v: rt([
            { text: `${m.index}개월차`, size: 10, bold: true, color: pastel.ink },
            { text: `\n${m.startWeek}~${m.endWeek}주`, size: 8, color: COLORS.slate600 },
          ]),
          fill: pastel.bg,
          h: 'center',
          vAlign: 'middle',
          border: true,
        },
        {
          c: 2,
          span: 2,
          v: `${m.startDate}\n~ ${m.endDate}`,
          font: { size: 8.5, color: COLORS.slate700 },
          fill: pastel.bg,
          h: 'center',
          border: true,
        },
        {
          c: 4,
          span: 4,
          v: rt([
            { text: '코칭 포인트   ', size: 8.5, bold: true, color: pastel.ink },
            { text: m.focus, size: 8.5, color: COLORS.slate700 },
            { text: '\n핵심 훈련   ', size: 8.5, bold: true, color: pastel.ink },
            {
              text: m.keySessions.length > 0 ? m.keySessions.map((k) => `· ${k}`).join('\n') : '—',
              size: 8.5,
              color: COLORS.slate600,
            },
          ]),
          fill: pastel.bg,
          border: true,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 24 },
    )
    r += 1
  }
  outlineRange(ws, monthStart, 1, r - 1, 7)
  spacer(2)

  /* 꼬리말 */
  note(
    `※ 이 스케줄은 원스텝 엑셀 훈련 데이터(파일 ${plan.sourceTotals.files}개 · 고유 내용 ${plan.sourceTotals.uniqueContents}개)의 패턴과 트레이닝 랩 계산 로직을 바탕으로 자동 생성한 참고안입니다. 통증·질환이 있으면 전문가와 상담하세요.`,
    { size: 8, color: COLORS.faint },
  )
  note(
    `원스텝 트레이닝 센터 · ONE STEP TRAINING CENTER   |   생성일 ${generatedAt}   |   관리자 전용 도구 (DB 저장 없음)`,
    { size: 8, color: COLORS.faint },
  )

  ws.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    verticalCentered: false,
    margins: { left: 0.4, right: 0.4, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
  }
  ws.headerFooter = { oddFooter: `&L원스텝 맞춤 훈련 · 코칭 가이드&R${athlete} · &P / &N` }
}

/* ------------------------------------------------------------------ */
/*  공개 API                                                            */
/* ------------------------------------------------------------------ */

export type PlanXlsxOptions = {
  /** 생성일 표기(기본: 오늘 YYYY-MM-DD) */
  generatedAt?: string
}

/** 스타일 .xlsx 파일명 (CSV 파일명과 같은 규칙 + .xlsx 확장자) */
export function buildPlanXlsxFileName(plan: TrainingPlan): string {
  return buildPlanFileName(plan).replace(/\.csv$/i, '.xlsx')
}

/** 4시트(요약·주간 스케줄 표·일간 상세·코칭 가이드) 워크북을 만들어 ArrayBuffer 로 돌려준다. */
export async function buildPlanXlsxArrayBuffer(
  plan: TrainingPlan,
  options: PlanXlsxOptions = {},
): Promise<ArrayBuffer> {
  const ExcelJS = await loadExcelJS()
  const wb = new ExcelJS.Workbook()
  const now = new Date()
  wb.creator = '원스텝 트레이닝 센터 (OneStep Training Center)'
  wb.lastModifiedBy = '원스텝 맞춤 훈련 스케줄 생성기'
  wb.created = now
  wb.modified = now
  wb.title = `원스텝 맞춤 훈련 스케줄 — ${plan.input.athleteName?.trim() || '회원'} · ${plan.goal.label} ${plan.goal.timeLabel}`
  wb.subject = '맞춤 훈련 스케줄 (요약 · 주간 스케줄 표 · 일간 상세 · 코칭 가이드)'
  wb.company = '원스텝 트레이닝 센터'
  wb.keywords = '원스텝, 맞춤 훈련, 마라톤, 트레이닝 랩'

  const generatedAt = options.generatedAt ?? localDateKey(now)
  buildSummarySheet(wb, plan, generatedAt)
  buildWeeklySheet(wb, plan)
  buildDetailSheet(wb, plan)
  buildGuideSheet(wb, plan, generatedAt)

  const out: unknown = await wb.xlsx.writeBuffer()
  if (out instanceof ArrayBuffer) return out
  if (ArrayBuffer.isView(out)) {
    const u8 = new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
    const copy = new Uint8Array(u8.byteLength)
    copy.set(u8)
    return copy.buffer
  }
  const arr = new Uint8Array(out as ArrayLike<number>)
  return arr.buffer
}

/** 브라우저 다운로드용 Blob */
export async function buildPlanXlsxBlob(
  plan: TrainingPlan,
  options: PlanXlsxOptions = {},
): Promise<Blob> {
  const buf = await buildPlanXlsxArrayBuffer(plan, options)
  return new Blob([buf], { type: PLAN_XLSX_MIME })
}
