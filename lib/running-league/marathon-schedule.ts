import { format, parseISO, startOfMonth, endOfMonth } from 'date-fns'
import { diffKstDateKeys, getKstDateKey } from '@/lib/date'
import { ko } from 'date-fns/locale'

/** 회원 포털 거리/종목 필터 */
export type MarathonDistanceFilter = '5km' | '10km' | 'half' | 'full'

export type MarathonEventSignup = {
  member_id: string
  member_name: string
  signed_at: string
  /** 이 대회에서 뛰는 종목 */
  distances: MarathonDistanceFilter[]
}

export type MarathonLabelTone =
  | 'amber'
  | 'sky'
  | 'lime'
  | 'rose'
  | 'violet'
  | 'zinc'

export type MarathonCustomLabel = {
  text: string
  tone: MarathonLabelTone
}

export const MARATHON_LABEL_TONES: MarathonLabelTone[] = [
  'amber',
  'sky',
  'lime',
  'rose',
  'violet',
  'zinc',
]

export type MarathonEventInput = {
  id?: string | null
  title: string
  event_date: string
  location_label: string
  registration_url: string
  notes: string
  is_hidden: boolean
  region: string
  is_featured: boolean
  registration_open: boolean
  /** 신청 마감일 (없으면 대회일 기준으로 자동 종료) */
  registration_end_date: string
  /** 회원 포털 목록 상단 고정 */
  is_pinned: boolean
  custom_labels: MarathonCustomLabel[]
  catalog_key?: string | null
}

export type MarathonRegistrationStatus = 'open' | 'closed' | 'cancelled' | 'unknown'

export type MarathonEventView = {
  id: string
  title: string
  event_date: string
  event_date_label: string
  weekday_label: string
  day_label: string
  days_until: number
  location_label: string
  registration_url: string | null
  registration_href: string | null
  notes: string
  is_hidden: boolean
  region: string
  is_featured: boolean
  registration_open: boolean
  registration_end_date: string | null
  /** 신청기간 반영된 표시용 */
  registration_open_active: boolean
  is_pinned: boolean
  custom_labels: MarathonCustomLabel[]
  catalog_key: string | null
  status: MarathonRegistrationStatus
  registration_period: string | null
  homepage_url: string | null
  detail_url: string | null
  distances: string[]
  signup_count: number
  signups: MarathonEventSignup[]
  is_signed_up: boolean
  /** 대회 메모·제목에서 감지된 종목 (없으면 전체 선택 가능) */
  available_distances: MarathonDistanceFilter[]
  /** 현재 로그인 회원이 선택한 종목 */
  my_distances: MarathonDistanceFilter[]
}

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const

export function normalizeMarathonDate(value: string | null | undefined): string | null {
  const raw = value?.trim().slice(0, 10)
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  return raw
}

export const MARATHON_SCHEDULE_ALL_KEY = 'all'

export function normalizeMarathonMonthKey(
  value: string | null | undefined,
  fallback = getKstDateKey().slice(0, 7),
): string {
  const trimmed = value?.trim() ?? ''
  if (trimmed === MARATHON_SCHEDULE_ALL_KEY) return MARATHON_SCHEDULE_ALL_KEY
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) return trimmed
  return fallback
}

export function isMarathonScheduleAllKey(value: string | null | undefined): boolean {
  return value?.trim() === MARATHON_SCHEDULE_ALL_KEY
}

export function marathonMonthDateRange(monthKey: string): { start: string; end: string } {
  const reference = parseISO(`${monthKey}-01`)
  return {
    start: format(startOfMonth(reference), 'yyyy-MM-dd'),
    end: format(endOfMonth(reference), 'yyyy-MM-dd'),
  }
}

export function formatMarathonMonthLabel(monthKey: string): string {
  if (isMarathonScheduleAllKey(monthKey)) return '전체'
  try {
    return format(parseISO(`${monthKey}-01`), 'yyyy년 M월', { locale: ko })
  } catch {
    return monthKey
  }
}

export function formatMarathonEventDateLabel(eventDate: string): string {
  const raw = normalizeMarathonDate(eventDate)
  if (!raw) return eventDate
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw)
  if (!match) return eventDate
  return `${match[2]}/${match[3]}`
}

export function marathonWeekdayLabel(eventDate: string): string {
  const raw = normalizeMarathonDate(eventDate)
  if (!raw) return ''
  try {
    return WEEKDAY_LABELS[parseISO(raw).getDay()] ?? ''
  } catch {
    return ''
  }
}

/** D-Day / D-3 / D+2 — KST 자정 기준 달력일 차이 */
export function formatMarathonDayLabel(
  eventDate: string,
  today: Date | string = new Date(),
): { day_label: string; days_until: number } {
  const raw = normalizeMarathonDate(eventDate)
  if (!raw) return { day_label: '—', days_until: 0 }
  try {
    const todayKey =
      typeof today === 'string'
        ? (normalizeMarathonDate(today) ?? today.slice(0, 10))
        : getKstDateKey(today)
    const daysUntil = diffKstDateKeys(todayKey, raw)
    if (daysUntil === 0) return { day_label: 'D-Day', days_until: 0 }
    if (daysUntil > 0) return { day_label: `D-${daysUntil}`, days_until: daysUntil }
    return { day_label: `D+${Math.abs(daysUntil)}`, days_until: daysUntil }
  } catch {
    return { day_label: '—', days_until: 0 }
  }
}

export function resolveMarathonRegistrationHref(
  registrationUrl: string | null | undefined,
): string | null {
  const trimmed = registrationUrl?.trim()
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export function isVisibleMarathonEvent(event: Pick<MarathonEventView, 'is_hidden' | 'title'>): boolean {
  return !event.is_hidden && Boolean(event.title.trim())
}

/** 대회일이 오늘 이후(오늘 포함)인지 — 지난 대회 숨김용 */
export function isMarathonEventUpcomingOrToday(
  eventDate: string | null | undefined,
  today: Date | string = new Date(),
): boolean {
  const date = normalizeMarathonDate(eventDate)
  if (!date) return false
  const todayRaw =
    typeof today === 'string' ? today : getKstDateKey(today)
  const todayKey = normalizeMarathonDate(todayRaw) ?? todayRaw.slice(0, 10)
  return date >= todayKey
}

export const MARATHON_DISTANCE_FILTERS: Array<{
  id: MarathonDistanceFilter
  label: string
}> = [
  { id: '5km', label: '5KM' },
  { id: '10km', label: '10KM' },
  { id: 'half', label: 'HALF' },
  { id: 'full', label: 'FULL' },
]

export function formatMarathonDistanceLabel(id: MarathonDistanceFilter): string {
  return MARATHON_DISTANCE_FILTERS.find((item) => item.id === id)?.label ?? id
}

export function formatMarathonDistancesLabel(
  distances: MarathonDistanceFilter[],
): string {
  if (!distances.length) return ''
  return distances.map(formatMarathonDistanceLabel).join(' · ')
}

/** JSON/알 수 없는 값 → 유효한 종목 ID만 순서 유지 */
export function normalizeMarathonDistances(value: unknown): MarathonDistanceFilter[] {
  const allowed = new Set<MarathonDistanceFilter>(
    MARATHON_DISTANCE_FILTERS.map((item) => item.id),
  )
  const raw = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? (() => {
          try {
            return JSON.parse(value) as unknown
          } catch {
            return value.split(/[,|/·\s]+/)
          }
        })()
      : []
  if (!Array.isArray(raw)) return []
  const out: MarathonDistanceFilter[] = []
  for (const item of raw) {
    const id = String(item ?? '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '') as MarathonDistanceFilter
    const mapped =
      id === 'half' || id === '하프'
        ? 'half'
        : id === 'full' || id === '풀'
          ? 'full'
          : id === '5km' || id === '5k'
            ? '5km'
            : id === '10km' || id === '10k'
              ? '10km'
              : (id as MarathonDistanceFilter)
    if (!allowed.has(mapped) || out.includes(mapped)) continue
    out.push(mapped)
  }
  return MARATHON_DISTANCE_FILTERS.map((item) => item.id).filter((id) =>
    out.includes(id),
  )
}

/** 대회에 선택 가능한 종목 — 메모/제목에서 감지, 없으면 전체 */
export function resolveMarathonEventDistanceOptions(
  event: Pick<
    { notes?: string | null; title?: string | null; distances?: string[] | null },
    'notes' | 'title' | 'distances'
  >,
): MarathonDistanceFilter[] {
  const fromStored = normalizeMarathonDistances(event.distances ?? [])
  if (fromStored.length > 0) return fromStored
  const detected = detectMarathonDistanceFilters(
    event.notes,
    event.title,
    ...(event.distances ?? []),
  )
  return detected.length > 0
    ? detected
    : MARATHON_DISTANCE_FILTERS.map((item) => item.id)
}

export function normalizeMarathonRegistrationStatus(
  value: string | null | undefined,
): MarathonRegistrationStatus {
  if (value === 'open' || value === 'closed' || value === 'cancelled' || value === 'unknown') {
    return value
  }
  return 'unknown'
}

export function marathonRegistrationStatusLabel(status: MarathonRegistrationStatus): string | null {
  if (status === 'open') return '접수중'
  if (status === 'closed') return '마감'
  if (status === 'cancelled') return '취소'
  return null
}

/**
 * 대회 메모·제목에서 종목(5km/10km/하프/풀) 추출.
 * 예: "풀,하프,10km,5km" / "하프 · 10km" / "Full"
 */
export function detectMarathonDistanceFilters(
  ...parts: Array<string | null | undefined>
): MarathonDistanceFilter[] {
  const source = parts.filter(Boolean).join(' ')
  if (!source.trim()) return []

  const found = new Set<MarathonDistanceFilter>()
  const lower = source.toLowerCase()

  // 토큰 단위 (쉼표·슬래시·가운뎃점 등)
  const tokens = lower
    .split(/[,/·|+\n]+/)
    .map((token) => token.trim())
    .filter(Boolean)

  for (const token of tokens) {
    const compact = token.replace(/\s+/g, '')
    if (
      compact === '풀' ||
      compact === '풀코스' ||
      compact === 'full' ||
      compact === '풀마라톤' ||
      /^42(\.195)?k?m?$/.test(compact)
    ) {
      found.add('full')
    }
    if (
      compact === '하프' ||
      compact === '하프코스' ||
      compact === 'half' ||
      compact === '하프마라톤' ||
      /^21(\.0975?)?k?m?$/.test(compact)
    ) {
      found.add('half')
    }
    if (/^10k(m)?$/.test(compact) || compact === '10킬로') {
      found.add('10km')
    }
    if (/^5k(m)?$/.test(compact) || compact === '5킬로') {
      found.add('5km')
    }
  }

  // 토큰이 비어도 문자열 전체에서 재탐지
  if (/(?:^|[^0-9])10\s*k(?:m)?(?:[^a-z0-9]|$)/i.test(lower)) found.add('10km')
  if (/(?:^|[^0-9])5\s*k(?:m)?(?:[^a-z0-9]|$)/i.test(lower)) found.add('5km')
  if (/하프|\bhalf\b|21\.?\s*097/i.test(lower)) found.add('half')
  if (
    /풀코스|풀마라톤|\bfull\b|42\.?\s*195/i.test(lower) ||
    /(?:^|[,/·|\s])풀(?:[,/·|\s]|$)/.test(source)
  ) {
    found.add('full')
  }

  return MARATHON_DISTANCE_FILTERS.map((item) => item.id).filter((id) => found.has(id))
}

export function marathonEventMatchesDistanceFilters(
  event: Pick<MarathonEventView, 'notes' | 'title'> & {
    distances?: string[] | null
    available_distances?: MarathonDistanceFilter[]
  },
  selected: MarathonDistanceFilter[],
): boolean {
  if (selected.length === 0) return true
  const stored = normalizeMarathonDistances(event.distances ?? [])
  const tags =
    stored.length > 0
      ? stored
      : detectMarathonDistanceFilters(event.notes, event.title, ...(event.distances ?? []))
  if (tags.length === 0) return false
  return selected.some((id) => tags.includes(id))
}

/** 신청가능 라벨 — 마감일(또는 대회일)이 지나면 false */
export function isMarathonRegistrationOpenActive(options: {
  registration_open?: boolean | null
  event_date?: string | null
  registration_end_date?: string | null
  today?: Date | string
}): boolean {
  if (!options.registration_open) return false
  const todayRaw =
    typeof options.today === 'string'
      ? options.today
      : getKstDateKey(options.today ?? new Date())
  const today = normalizeMarathonDate(todayRaw) ?? todayRaw.slice(0, 10)
  const end =
    normalizeMarathonDate(options.registration_end_date) ??
    normalizeMarathonDate(options.event_date)
  if (!end) return Boolean(options.registration_open)
  return today <= end
}

export function normalizeMarathonCustomLabels(
  value: unknown,
): MarathonCustomLabel[] {
  if (!Array.isArray(value)) return []
  const tones = new Set<string>(MARATHON_LABEL_TONES)
  const out: MarathonCustomLabel[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const text = String((item as { text?: unknown }).text ?? '').trim()
    if (!text) continue
    const toneRaw = String((item as { tone?: unknown }).tone ?? 'zinc')
    const tone = (tones.has(toneRaw) ? toneRaw : 'zinc') as MarathonLabelTone
    out.push({ text: text.slice(0, 20), tone })
    if (out.length >= 8) break
  }
  return out
}

export function createEmptyMarathonEventInput(
  eventDate = getKstDateKey(),
): MarathonEventInput {
  return {
    id: null,
    title: '',
    event_date: eventDate,
    location_label: '',
    registration_url: '',
    notes: '',
    is_hidden: false,
    region: '',
    is_featured: false,
    registration_open: false,
    registration_end_date: '',
    is_pinned: false,
    custom_labels: [],
    catalog_key: null,
  }
}

/** 고정 대회를 위로, 이후 날짜순 */
export function compareMarathonEventsForDisplay(
  a: Pick<MarathonEventView, 'is_pinned' | 'event_date' | 'title'>,
  b: Pick<MarathonEventView, 'is_pinned' | 'event_date' | 'title'>,
): number {
  if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) {
    return a.is_pinned ? -1 : 1
  }
  const byDate = a.event_date.localeCompare(b.event_date)
  if (byDate !== 0) return byDate
  return a.title.localeCompare(b.title, 'ko')
}

export function listNearbyMarathonMonthKeys(reference = new Date(), past = 2, future = 6): string[] {
  const keys: string[] = []
  for (let offset = -past; offset <= future; offset += 1) {
    const date = new Date(reference.getFullYear(), reference.getMonth() + offset, 1)
    keys.push(format(date, 'yyyy-MM'))
  }
  return keys
}
