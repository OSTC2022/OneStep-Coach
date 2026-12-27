/**
 * 맞춤 훈련 스케줄 — 스타일 엑셀(.xlsx) 내보내기.
 *
 *  · exceljs 를 동적 import 해서 필요할 때만 내려받는다(초기 번들 부담 최소화).
 *  · 시트 3개: 「요약」 · 「주간 스케줄 표」 · 「일간 상세」.
 *  · 브라우저에서만 동작하며 서버·DB 접근은 전혀 없다(순수 계산).
 */

import type { Cell, Workbook, Worksheet } from 'exceljs'
import {
  buildPaceTable,
  formatDurationLabel,
  formatKm,
  formatRaceTime,
  normalizePointDays,
  weekdayFromKey,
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

function clipNote(text: string, maxLen: number): string {
  const clean = String(text).replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLen) return clean
  const slice = clean.slice(0, maxLen)
  const boundary = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf(' · '),
    slice.lastIndexOf(' '),
  )
  if (boundary >= Math.floor(maxLen * 0.5)) {
    return `${slice.slice(0, boundary).trim()}…`
  }
  return `${slice.trim()}…`
}

/** 주간 표 셀용 — 보강 문구를 짧게 줄인다. */
function shortStrength(text: string): string {
  const s = String(text)
    .replace(/^근력:\s*/, '')
    .replace(/\s*·\s*세트 휴식.*$/, '')
    .trim()
  return clipNote(s, 40)
}

function monthIndexForWeek(plan: TrainingPlan, weekIndex: number): number {
  const m = plan.months.find((mo) => weekIndex >= mo.startWeek && weekIndex <= mo.endWeek)
  return m?.index ?? 1
}

/* ------------------------------------------------------------------ */
/*  시트 1 — 요약                                                        */
/* ------------------------------------------------------------------ */

const SUMMARY_COLS = [12, 13, 13, 13, 13, 13, 13, 30]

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
  const pointDays = normalizePointDays(input.pointDays)
  const raceDate = plan.weeks[plan.weeks.length - 1].endDate
  const raceWeekday = weekdayFromKey(raceDate)
  const avgKm = Math.round((plan.weeks.reduce((a, wk) => a + wk.totalKm, 0) / plan.weeksCount) * 10) / 10
  const peakKm = Math.max(...plan.weeks.map((wk) => wk.totalKm))
  const athlete = input.athleteName?.trim() || '회원 미입력'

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
      { height: 23 },
    )
    r += 1
  }
  const note = (text: string, opts: { size?: number; color?: string; bold?: boolean; fill?: string; italic?: boolean } = {}) => {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: text,
          font: { size: opts.size ?? 8.5, color: opts.color ?? COLORS.muted, bold: opts.bold ?? false, italic: opts.italic ?? false },
          fill: opts.fill,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 16 },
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
    { height: 34 },
  )
  r += 1
  putRow(
    ws,
    r,
    [
      {
        c: 1,
        span: 8,
        v: `ONE STEP TRAINING CENTER   ·   ${athlete}   ·   ${plan.goal.label} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)`,
        font: { size: 10, bold: true, color: COLORS.white },
        fill: COLORS.secondary,
        indent: 1,
      },
    ],
    colW,
    { height: 22 },
  )
  r += 1
  spacer(6)

  /* 2) 회원 정보 · 목표 */
  section('■ 회원 정보 · 목표')
  const infoStart = r
  const labelDef = (c: number, text: string): PutDef => ({
    c,
    v: text,
    font: { size: 9.5, bold: true, color: COLORS.skyInk },
    fill: COLORS.sky50,
    border: true,
    indent: 1,
  })
  const valueDef = (c: number, span: number, text: string): PutDef => ({
    c,
    span,
    v: text,
    font: { size: 9.5, bold: true, color: COLORS.ink },
    border: true,
    indent: 1,
  })
  const infoRow = (
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    l3: string,
    v3: string,
  ) => {
    putRow(
      ws,
      r,
      [
        labelDef(1, l1),
        valueDef(2, 2, v1),
        labelDef(4, l2),
        valueDef(5, 2, v2),
        labelDef(7, l3),
        valueDef(8, 1, v3),
      ],
      colW,
      { minHeight: 21 },
    )
    r += 1
  }

  const genderAge = `${input.gender === 'male' ? '남' : '여'}${input.age && input.age > 0 ? ` · ${input.age}세` : ''}`
  const body = `${input.heightCm}cm · ${input.weightKg}kg (BMI ${w.bmi.toFixed(1)} · ${w.bmiLabel})`
  const vdotText = gapMode
    ? `시작 ${v.startVdot.toFixed(1)} → 최종 ${v.endVdot.toFixed(1)} (목표 ${v.goalVdot.toFixed(1)})`
    : v.currentVdot != null
      ? `현재 ${v.currentVdot.toFixed(1)} 유지 (목표 ${v.goalVdot.toFixed(1)} · ${v.goalLevel})`
      : `목표 기록 기준 ${v.goalVdot.toFixed(1)} (${v.goalLevel})`

  const hasCurrent =
    input.currentDistance != null && input.currentSeconds != null && Number(input.currentSeconds) > 0
  const curRecordText = hasCurrent
    ? `${PLANNER_GOAL_DISTANCES[input.currentDistance as keyof typeof PLANNER_GOAL_DISTANCES].label} ${formatRaceTime(Number(input.currentSeconds))} (지수 ${v.currentVdot?.toFixed(1) ?? '-'})`
    : '미입력 — 목표 기록 기준 처방'
  let gapText: string
  if (!hasCurrent) gapText = `목표 지수 ${v.goalVdot.toFixed(1)} 기준 전 구간 처방`
  else if (v.gap != null && v.gap > 0)
    gapText =
      v.shortfall > 0
        ? `+${v.gap.toFixed(1)} · 기간 내 상한 +${v.achievableGain.toFixed(1)} (도달 어려움)`
        : `+${v.gap.toFixed(1)} · ${plan.weeksCount}주 내 도달 가능 (상한 +${v.achievableGain.toFixed(1)})`
  else gapText = '이미 목표 수준 이상 — 유지·강화'

  infoRow('회원명', athlete, '성별 · 나이', genderAge, '키 · 체중', body)
  infoRow(
    '목표 종목',
    plan.goal.label,
    '목표 기록',
    `${plan.goal.timeLabel} · 평균 ${plan.goal.paceLabel}`,
    '랩 지수 (VDOT)',
    vdotText,
  )
  infoRow(
    '현재 기록',
    curRecordText,
    '기록 갭',
    gapText,
    '훈련 기간',
    `${dur.label} · ${plan.weeksCount}주 · 주 ${input.daysPerWeek}일 (포인트 ${pointDays.join('·')})`,
  )
  infoRow(
    '시작일',
    `${plan.weeks[0].startDate} (월)`,
    '레이스 데이',
    `${raceDate} (${raceWeekday}) · ${plan.goal.label}`,
    '주간 거리',
    `평균 ${avgKm}km · 피크 ${peakKm}km`,
  )
  outlineRange(ws, infoStart, 1, r - 1, 8)

  /* 주의 배너 (계획 경고) */
  if (plan.warnings.length > 0) {
    r += 0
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
            span: 8,
            v: `${style.tag}  ${item.text}`,
            font: { size: 9, bold: true, color: style.color },
            fill: style.fill,
            border: true,
            borderColor: style.color,
            indent: 1,
          },
        ],
        colW,
        { minHeight: 22 },
      )
      r += 1
    }
  }
  spacer(6)

  /* 3) 추천 감량 · 컨디션 분석 */
  section('■ 추천 감량 · 컨디션 분석')
  const cards = [
    { label: 'BMI', value: `${w.bmi.toFixed(1)}`, sub: w.bmiLabel },
    {
      label: '러너 적정 체중',
      value: `${w.band.lowKg}~${w.band.highKg}kg`,
      sub: `BMI ${w.band.lowBmi}~${w.band.highBmi}`,
    },
    {
      label: '권장 감량',
      value: w.recommendedLossKg > 0 ? `−${w.recommendedLossKg}kg` : '0kg',
      sub: `목표 체중 ${w.targetKg}kg`,
    },
    {
      label: '주당 감량 · 상한',
      value: w.recommendedLossKg > 0 ? `${w.weeklyRateKg}kg/주` : '0kg/주',
      sub: `안전 상한 ${w.maxSafeWeeklyRateKg}kg/주`,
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
    { height: 19 },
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
        { text: `  ${cd.sub}`, size: 8.5, color: COLORS.muted },
      ]),
      fill: COLORS.white,
      h: 'center' as const,
      border: true,
      borderColor: COLORS.sky300,
    })),
    colW,
    { minHeight: 28 },
  )
  r += 1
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
        span: 8,
        v: `상태   ${w.statusLabel}${w.paceGainNote ? `   ·   ${w.paceGainNote}` : ''}`,
        font: { size: 9.5, bold: true, color: statusStyle.color },
        fill: statusStyle.fill,
        border: true,
        borderColor: statusStyle.color,
        indent: 1,
      },
    ],
    colW,
    { minHeight: 22 },
  )
  r += 1
  if (w.safeRateNote) note(w.safeRateNote, { size: 8.5, color: COLORS.slate600 })
  if (w.rationale.length > 0) {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: w.rationale.map((t) => `· ${t}`).join('\n'),
          font: { size: 9, color: COLORS.slate700 },
          indent: 1,
        },
      ],
      colW,
    )
    r += 1
  }
  note(
    `컨디션   근력  ${STRENGTH_LEVEL_LABELS[input.strengthLevel]}   ·   근육  ${MUSCLE_CONDITION_LABELS[input.muscleCondition]}`,
    { size: 8.5, color: COLORS.slate600 },
  )

  if (w.recommendedLossKg > 0 && w.monthlyMilestones.length > 0) {
    const ms = w.monthlyMilestones.slice(0, 7)
    const headDefs: PutDef[] = [
      {
        c: 1,
        v: '월별 체중',
        font: { size: 8.5, bold: true, color: COLORS.skyInk },
        fill: COLORS.sky50,
        h: 'center',
        border: true,
      },
    ]
    ms.forEach((m, i) => {
      headDefs.push({
        c: 2 + i,
        v: `${m.month}개월차 (${m.endWeek}주)`,
        font: { size: 8.5, bold: true, color: COLORS.primaryDark },
        fill: COLORS.skyBg,
        h: 'center',
        border: true,
      })
    })
    if (2 + ms.length <= 8) {
      headDefs.push({
        c: 2 + ms.length,
        span: 8 - (2 + ms.length) + 1,
        v: '권장 체중(kg) · 매월 말 기준',
        font: { size: 8, color: COLORS.muted },
        fill: COLORS.sky50,
        border: true,
      })
    }
    putRow(ws, r, headDefs, colW, { height: 22 })
    r += 1
    const valDefs: PutDef[] = [
      {
        c: 1,
        v: '권장 체중',
        font: { size: 8.5, bold: true, color: COLORS.skyInk },
        fill: COLORS.sky50,
        h: 'center',
        border: true,
      },
      ...ms.map<PutDef>((m, i) => ({
        c: 2 + i,
        v: `${m.weightKg}kg`,
        font: { size: 10.5, bold: true, color: COLORS.primaryDark },
        fill: COLORS.white,
        h: 'center',
        border: true,
      })),
    ]
    if (2 + ms.length <= 8) {
      valDefs.push({
        c: 2 + ms.length,
        span: 8 - (2 + ms.length) + 1,
        v: `시작 ${w.currentKg}kg → ${w.targetKg}kg`,
        font: { size: 8.5, color: COLORS.muted },
        fill: COLORS.white,
        border: true,
      })
    }
    putRow(ws, r, valDefs, colW, { height: 22 })
    r += 1
  } else {
    note(
      w.status === 'underweight'
        ? '저체중 구간 — 감량 없이 체중 유지·회복을 우선합니다.'
        : '감량 불필요 — 현재 체중을 유지하며 훈련에 집중합니다.',
      { size: 9, color: COLORS.slate600 },
    )
  }
  for (const t of w.warnings) {
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: `[확인]  ${t}`,
          font: { size: 9, bold: true, color: COLORS.amberInk },
          fill: COLORS.amberBg,
          border: true,
          borderColor: COLORS.amberInk,
          indent: 1,
        },
      ],
      colW,
      { minHeight: 21 },
    )
    r += 1
  }
  spacer(6)

  /* 4) 트레이닝 랩 페이스 */
  section('■ 트레이닝 랩 페이스 (E · M · T · I · R)')
  const goalTable = buildPaceTable(v.goalResult, plan.hr.zones)
  const startTable = buildPaceTable(v.startResult, plan.hr.zones)
  note(
    gapMode
      ? `주차별 트레이닝 랩 지수 ${v.startVdot.toFixed(1)} → ${v.endVdot.toFixed(1)} · 「시작 페이스」는 초기(현재 수준), 「목표 페이스」는 ${plan.goal.label} ${plan.goal.timeLabel}(지수 ${v.goalVdot.toFixed(1)}) 기준 · 400m / 1,000m / 2,000m 랩 타임 포함`
      : `${plan.goal.label} ${plan.goal.timeLabel} 기준 · 지수 ${v.goalVdot.toFixed(1)} (${v.goalLevel}) · 400m / 1,000m / 2,000m 랩 타임 포함`,
    { size: 8.5, color: COLORS.muted },
  )

  const paceHeader: PutDef[] = [
    {
      c: 1,
      span: 2,
      v: '구간 · 훈련 목적',
      font: { size: 9, bold: true, color: COLORS.white },
      fill: COLORS.primary,
      h: 'center',
      border: true,
      borderColor: COLORS.primary,
    },
  ]
  if (gapMode) {
    paceHeader.push(
      { c: 3, v: '목표 페이스', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 4, v: '시작 페이스', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    )
  } else {
    paceHeader.push({
      c: 3,
      span: 2,
      v: '목표 페이스',
      font: { size: 9, bold: true, color: COLORS.white },
      fill: COLORS.primary,
      h: 'center',
      border: true,
      borderColor: COLORS.primary,
    })
  }
  paceHeader.push(
    { c: 5, v: '400m 랩', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 6, v: '1,000m 랩', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 7, v: '2,000m 랩', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 8, v: '심박 목표', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
  )
  const paceStart = r
  putRow(ws, r, paceHeader, colW, { height: 24 })
  r += 1
  goalTable.forEach((row, i) => {
    const defs: PutDef[] = [
      {
        c: 1,
        span: 2,
        v: rt([
          { text: `${row.key} · ${row.name}`, size: 10, bold: true, color: COLORS.primary },
          { text: `\n${row.purpose}`, size: 8.5, color: COLORS.muted },
        ]),
        fill: COLORS.skySoft,
        border: true,
      },
    ]
    if (gapMode) {
      defs.push({ c: 3, v: row.rangeLabel, font: { size: 9.5, bold: true, color: COLORS.ink }, h: 'center', border: true })
      defs.push({ c: 4, v: startTable[i].rangeLabel, font: { size: 9, color: COLORS.slate600 }, h: 'center', border: true })
    } else {
      defs.push({ c: 3, span: 2, v: row.rangeLabel, font: { size: 10, bold: true, color: COLORS.ink }, h: 'center', border: true })
    }
    defs.push(
      { c: 5, v: row.lap400.replace(/^400m\s*/, ''), font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
      { c: 6, v: row.lap1000.replace(/^1km\s*/, ''), font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
      { c: 7, v: row.lap2000.replace(/^2km\s*/, ''), font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
      { c: 8, v: row.hrLabel, font: { size: 8.5, bold: true, color: COLORS.rose700 }, h: 'center', border: true },
    )
    putRow(ws, r, defs, colW, { minHeight: 30 })
    r += 1
  })
  outlineRange(ws, paceStart, 1, r - 1, 8)
  spacer(6)

  /* 5) 심박 구간 · LT1/LT2 */
  const hrSourceText =
    plan.hr.hrMaxSource === 'input'
      ? '직접 입력'
      : plan.hr.hrMaxSource === 'age'
        ? `나이 ${input.age}세 추정 (208 − 0.7×나이)`
        : '기본값 175 (나이·최대심박수 미입력)'
  section(`■ 심박 구간 (최대심박수 ${plan.hr.hrMax} bpm · ${hrSourceText})`)
  const hrStart = r
  const hrHeader: PutDef[] = [
    { c: 1, span: 3, v: '구간', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 4, v: '강도 (%HRmax)', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 5, v: '심박수 (bpm)', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 6, v: '매칭 페이스', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    { c: 7, span: 2, v: '구간 컬러 밴드', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
  ]
  putRow(ws, r, hrHeader, colW, { height: 22 })
  r += 1
  for (const z of plan.hr.zones) {
    const bandColor = z.color.replace('#', '').toUpperCase()
    putRow(
      ws,
      r,
      [
        { c: 1, span: 3, v: z.name, font: { size: 9.5, bold: true, color: COLORS.ink }, border: true, indent: 1 },
        { c: 4, v: `${z.loPct}~${z.hiPct}%`, font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
        { c: 5, v: `${z.low}~${z.high} bpm`, font: { size: 9.5, bold: true, color: COLORS.ink }, h: 'center', border: true },
        { c: 6, v: `${z.paceKey} · ${z.paceName}`, font: { size: 9, color: COLORS.slate700 }, h: 'center', border: true },
        { c: 7, span: 2, v: '', fill: bandColor, border: true },
      ],
      colW,
      { minHeight: 19 },
    )
    r += 1
  }
  outlineRange(ws, hrStart, 1, r - 1, 8)

  putRow(
    ws,
    r,
    [
      { c: 1, span: 3, v: 'LT1 · 유산소 역치 (75~82%)', font: { size: 9.5, bold: true, color: COLORS.tealInk }, fill: COLORS.tealBg, border: true },
      { c: 4, span: 2, v: `${plan.hr.lt.lt1.low}~${plan.hr.lt.lt1.high} bpm`, font: { size: 9.5, bold: true, color: COLORS.tealInk }, fill: COLORS.tealBg, h: 'center', border: true },
      { c: 6, span: 3, v: '이 강도 아래(Z2)에서 긴 거리를 편하게 소화합니다.', font: { size: 8.5, color: COLORS.slate600 }, fill: COLORS.tealBg, border: true },
    ],
    colW,
    { minHeight: 21 },
  )
  r += 1
  putRow(
    ws,
    r,
    [
      { c: 1, span: 3, v: 'LT2 · 젖산 역치 (88~92%)', font: { size: 9.5, bold: true, color: COLORS.amberInk }, fill: COLORS.amberBg, border: true },
      { c: 4, span: 2, v: `${plan.hr.lt.lt2.low}~${plan.hr.lt.lt2.high} bpm`, font: { size: 9.5, bold: true, color: COLORS.amberInk }, fill: COLORS.amberBg, h: 'center', border: true },
      { c: 6, span: 3, v: '템포·역치 훈련(T 페이스)의 목표 구간입니다.', font: { size: 8.5, color: COLORS.slate600 }, fill: COLORS.amberBg, border: true },
    ],
    colW,
    { minHeight: 21 },
  )
  r += 1
  note('※ 최대심박수 비율 기반 추정치로, 개인별 역치 측정 결과가 아닙니다.', { size: 8, color: COLORS.faint })
  spacer(6)

  /* 6) 월간 요약 */
  section('■ 월간 요약')
  const monthHeaderStart = r
  putRow(
    ws,
    r,
    [
      { c: 1, v: '월', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 2, span: 2, v: '기간', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 4, v: '단계', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 5, v: '평균 주간', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 6, v: '피크 주간', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 7, v: '월말 체중', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
      { c: 8, v: '핵심 포인트 훈련', font: { size: 9, bold: true, color: COLORS.white }, fill: COLORS.primary, h: 'center', border: true, borderColor: COLORS.primary },
    ],
    colW,
    { height: 24 },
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
          border: true,
        },
        { c: 2, span: 2, v: `${m.startDate}\n~ ${m.endDate}`, font: { size: 8.5, color: COLORS.slate700 }, fill: pastel.bg, h: 'center', border: true },
        { c: 4, v: m.phaseNames.join('\n→ '), font: { size: 8.5, bold: true, color: pastel.ink }, fill: pastel.bg, h: 'center', border: true },
        { c: 5, v: `${m.avgWeeklyKm}km`, font: { size: 9.5, bold: true, color: COLORS.ink }, fill: pastel.bg, h: 'center', border: true },
        { c: 6, v: `${m.peakWeeklyKm}km`, font: { size: 9.5, bold: true, color: COLORS.ink }, fill: pastel.bg, h: 'center', border: true },
        { c: 7, v: `${m.weightMilestoneKg}kg`, font: { size: 9.5, bold: true, color: COLORS.primaryDark }, fill: pastel.bg, h: 'center', border: true },
        {
          c: 8,
          v: m.keySessions.length > 0 ? m.keySessions.map((k) => `· ${k}`).join('\n') : '—',
          font: { size: 8.5, color: COLORS.slate700 },
          fill: pastel.bg,
          border: true,
        },
      ],
      colW,
      { minHeight: 30 },
    )
    r += 1
    putRow(
      ws,
      r,
      [
        {
          c: 1,
          span: 8,
          v: rt([
            { text: '코칭 포인트   ', size: 8.5, bold: true, color: pastel.ink },
            { text: m.focus, size: 8.5, color: COLORS.slate600 },
          ]),
          fill: pastel.bg,
          border: true,
        },
      ],
      colW,
      { minHeight: 23 },
    )
    r += 1
  }
  outlineRange(ws, monthHeaderStart, 1, r - 1, 8)
  spacer(6)

  /* 7) 꼬리말 */
  note(
    `※ 이 스케줄은 원스텝 엑셀 훈련 데이터(파일 ${plan.sourceTotals.files}개 · 고유 내용 ${plan.sourceTotals.uniqueContents}개)의 패턴과 트레이닝 랩 계산 로직을 바탕으로 자동 생성한 참고안입니다. 통증·질환이 있으면 전문가와 상담하세요.`,
    { size: 8, color: COLORS.faint },
  )
  note(
    `원스텝 트레이닝 센터 · ONE STEP TRAINING CENTER   |   생성일 ${generatedAt}   |   관리자 전용 도구 (DB 저장 없음)`,
    { size: 8, color: COLORS.faint },
  )

  /* 인쇄 설정: A4 세로 1페이지 너비 맞춤 */
  ws.pageSetup = {
    paperSize: 9,
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    verticalCentered: false,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
  }
  ws.headerFooter = { oddFooter: '&L원스텝 트레이닝 센터&R요약 · &P / &N' }
}

/* ------------------------------------------------------------------ */
/*  시트 2 — 주간 스케줄 표 (월~일 달력형)                                 */
/* ------------------------------------------------------------------ */

const WEEK_COLS = [17, 14.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5, 19.5]

const LEGEND: Array<{ label: string; bg: string; fg: string; bold?: boolean }> = [
  { label: '휴식 · 회복', bg: COLORS.slateBg, fg: COLORS.muted },
  { label: '이지런 · 조깅', bg: COLORS.sky100, fg: COLORS.skyInk },
  { label: '포인트\n(템포·역치·인터벌·스피드)', bg: COLORS.amberBg, fg: COLORS.amberInk },
  { label: 'LSD · 장거리', bg: COLORS.greenBg, fg: COLORS.greenInk },
  { label: '근력 · 보강\n(★ 보강 표시)', bg: COLORS.violetBg, fg: COLORS.violetInk },
  { label: '디로딩 주차\n(주차 라벨)', bg: COLORS.tealBg, fg: COLORS.tealInk },
  { label: 'RACE DAY', bg: COLORS.primary, fg: COLORS.white, bold: true },
]

type RunSpec = { text: string; size?: number; bold?: boolean; italic?: boolean; color?: string }

function restSummary(day: PlannerDay): string {
  const line = day.main.find((m) => m.includes('폼롤러')) ?? day.main[0] ?? ''
  return line.replace(/^완전 휴식 또는 가벼운\s*/, '')
}

function buildDayCell(day: PlannerDay): { value: RichValue; fill: string } {
  const fill = dayKindFill(day.kind)
  const dateLabel = compactDate(day.date)
  const parts: RunSpec[] = []

  if (day.kind === 'race') {
    parts.push({ text: '★ RACE DAY', size: 10, bold: true, color: COLORS.white })
    parts.push({ text: `\n${dateLabel} (${day.weekday}) · ${day.kindLabel}`, size: 8, bold: true, color: 'BFDBFE' })
    parts.push({ text: `\n${day.title}`, size: 10.5, bold: true, color: COLORS.white })
    parts.push({
      text: `\n${formatKm(day.distanceKm)}${day.durationMin ? ` · ${formatDurationLabel(day.durationMin)}` : ''}`,
      size: 8.5,
      bold: true,
      color: 'BFDBFE',
    })
    if (day.paceText) parts.push({ text: `\n페이스 ${day.paceText}`, size: 8, color: 'DBEAFE' })
    if (day.hrText) parts.push({ text: `\n심박 ${day.hrText}`, size: 8, color: 'DBEAFE' })
    if (day.note) parts.push({ text: `\n※ ${clipNote(day.note, 68)}`, size: 7.5, color: 'BFDBFE' })
    return { value: rt(parts), fill }
  }

  const kindInk = dayKindLegendInk(day.kind)
  parts.push({
    text: `${dateLabel} (${day.weekday}) · ${day.kindLabel}${day.isKey && day.kind !== 'rest' ? ' ★' : ''}`,
    size: 8,
    bold: day.isKey,
    color: kindInk,
  })
  parts.push({
    text: `\n${day.title}`,
    size: 10,
    bold: true,
    color: day.kind === 'rest' ? COLORS.slate600 : COLORS.ink,
  })
  if (day.kind !== 'rest') {
    parts.push({
      text: `\n${formatKm(day.distanceKm)}${day.durationMin ? ` · ${formatDurationLabel(day.durationMin)}` : ''}`,
      size: 8.5,
      bold: true,
      color: COLORS.slate700,
    })
    if (day.paceText) parts.push({ text: `\n페이스 ${day.paceText}`, size: 8, color: COLORS.sky700 })
    if (day.hrText) parts.push({ text: `\n심박 ${day.hrText}`, size: 8, color: COLORS.rose700 })
  } else {
    const line = restSummary(day)
    if (line) parts.push({ text: `\n${line}`, size: 8, color: COLORS.muted })
  }
  if (day.strength) {
    parts.push({ text: `\n★ 보강  ${shortStrength(day.strength)}`, size: 8, bold: true, color: COLORS.violetInk })
  }
  if (day.note && day.isKey) {
    parts.push({ text: `\n※ ${clipNote(day.note, 48)}`, size: 7.5, color: COLORS.muted })
  }
  return { value: rt(parts), fill }
}

function buildWeekCellRuns(week: PlannerWeek): { a: RunSpec[]; b: RunSpec[] } {
  const labelInk = week.isDeload ? COLORS.tealInk : COLORS.white
  const subInk = week.isDeload ? COLORS.teal700 : 'DBEAFE'
  const a: RunSpec[] = [
    { text: `${week.index}주차`, size: 11.5, bold: true, color: labelInk },
    { text: `\n${week.phaseName} ${week.phaseWeek}/${week.phaseWeeks}`, size: 8, bold: true, color: subInk },
  ]
  if (week.isDeload) a.push({ text: '\n디로딩 주간 · 볼륨↓', size: 8, bold: true, color: labelInk })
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
    { height: 30 },
  )
  putRow(
    ws,
    2,
    [
      {
        c: 1,
        span: 9,
        v: `${athlete}   ·   ${plan.goal.label} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)   ·   ${firstDate} ~ ${lastDate}`,
        font: { size: 9.5, bold: true, color: COLORS.white },
        fill: COLORS.secondary,
        indent: 1,
      },
    ],
    colW,
    { height: 20 },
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
  putRow(ws, 3, legendDefs, colW, { minHeight: 34 })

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
  putRow(ws, 4, headerDefs, colW, { height: 22 })

  /* 4) 주차별 달력 행 */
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
    for (const day of week.days) {
      const dayIdx = PLANNER_WEEKDAYS.indexOf(day.weekday)
      const col = 3 + (dayIdx >= 0 ? dayIdx : 0)
      const { value, fill } = buildDayCell(day)
      defs.push({
        c: col,
        v: value,
        fill,
        h: 'left',
        vAlign: 'top',
        border: true,
        borderColor: COLORS.line,
        font: { size: 9, color: COLORS.ink },
      })
    }
    putRow(ws, r, defs, colW, { minHeight: 40 })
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
        v: '※ 포인트 훈련(★)은 앰버, LSD·거리주는 민트, 이지런은 스카이, 휴식·회복은 그레이, RACE DAY는 딥 블루로 표시합니다. 훈련별 상세 내용·메인 세트·보강·코칭 메모는 「일간 상세」 시트를 확인하세요.',
        font: { size: 8, color: COLORS.muted },
        fill: COLORS.skySoft,
        border: true,
        borderColor: COLORS.lineSoft,
        indent: 1,
      },
    ],
    colW,
    { minHeight: 20 },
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
/*  시트 3 — 일간 상세                                                   */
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
        v: `${athlete}   ·   ${plan.goal.label} ${plan.goal.timeLabel}   ·   ${dur.label} (${plan.weeksCount}주)   ·   ${plan.weeks[0].startDate} ~ ${plan.weeks[plan.weeks.length - 1].endDate}   ·   총 ${plan.weeksCount * 7}일`,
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
        { c: 15, v: day.note ?? '', font: { size: 8.5, color: COLORS.muted }, fill: rowFill, border: true },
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

/** 3시트(요약·주간 스케줄 표·일간 상세) 워크북을 만들어 ArrayBuffer 로 돌려준다. */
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
  wb.subject = '맞춤 훈련 스케줄 (요약 · 주간 스케줄 표 · 일간 상세)'
  wb.company = '원스텝 트레이닝 센터'
  wb.keywords = '원스텝, 맞춤 훈련, 마라톤, 트레이닝 랩'

  const generatedAt = options.generatedAt ?? localDateKey(now)
  buildSummarySheet(wb, plan, generatedAt)
  buildWeeklySheet(wb, plan)
  buildDetailSheet(wb, plan)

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
