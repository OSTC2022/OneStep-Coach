import 'server-only'

import { revalidatePath } from 'next/cache'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const PRIMARY_JSON_URL =
  'https://raw.githubusercontent.com/pilyeooong/kr-marathon-schedule/refs/heads/master/marathon_data/latest-marathon-schedule.json'
const GORUNNING_RACES_URL = 'https://gorunning.kr/races/'
const GORUNNING_ORIGIN = 'https://gorunning.kr'
const DEFAULT_USER_AGENT = 'Mozilla/5.0 (compatible; OneStepCoachMarathonSync/1.0)'
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const UPSERT_CHUNK_SIZE = 250

export type MarathonSyncStatus = 'open' | 'closed' | 'cancelled' | 'unknown'

export type MarathonSyncResult =
  | {
      ok: true
      inserted: number
      updated: number
      skippedManual: number
      primaryCount: number
      gorunningCount: number
      message: string
      warning?: string
    }
  | { ok: false; error: string }

type PrimaryRace = {
  event_id?: string | number | null
  event_name?: string | null
  year?: string | number | null
  month?: string | number | null
  day?: string | number | null
  region?: string | null
  location?: string | null
  map_address?: string | null
  latitude?: string | number | null
  longitude?: string | number | null
  tags?: unknown
  organizer?: unknown
  registration_period?: string | null
  homepage?: string | null
  description?: string | null
}

type GorunningRace = {
  id: string
  title: string
  eventDate: string
  distances: string[]
  region: string
  location: string
  organizer: string
  status: MarathonSyncStatus
  detailUrl: string
}

export type SyncedMarathonEvent = {
  source_key: string
  catalog_key: string | null
  title: string
  event_date: string
  region: string
  location: string
  distances: string[]
  registration_period: string | null
  status: MarathonSyncStatus
  homepage_url: string | null
  detail_url: string | null
  organizer: string | null
  latitude: number | null
  longitude: number | null
  notes: string
}

type ExistingEventRow = {
  id: string
  source_key: string | null
  catalog_key: string | null
  title: string | null
  event_date: string | null
  is_manual: boolean | null
}

const REGION_ALIASES: Record<string, string> = {
  서울: '서울',
  서울특별시: '서울',
  경기: '경기',
  경기도: '경기',
  인천: '인천',
  인천광역시: '인천',
  강원: '강원',
  강원도: '강원',
  강원특별자치도: '강원',
  충북: '충북',
  충청북도: '충북',
  충남: '충남',
  충청남도: '충남',
  대전: '대전',
  대전광역시: '대전',
  세종: '세종',
  세종특별자치시: '세종',
  전북: '전북',
  전라북도: '전북',
  전북특별자치도: '전북',
  전남: '전남',
  전라남도: '전남',
  광주: '광주',
  광주광역시: '광주',
  경북: '경북',
  경상북도: '경북',
  대구: '대구',
  대구광역시: '대구',
  경남: '경남',
  경상남도: '경남',
  부산: '부산',
  부산광역시: '부산',
  울산: '울산',
  울산광역시: '울산',
  제주: '제주',
  제주도: '제주',
  제주특별자치도: '제주',
  해외: '해외',
  기타: '기타',
}

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function stripTags(value: string): string {
  return decodeHtml(value.replace(/<[^>]+>/g, ' '))
}

export function normalizeMarathonRegion(value: string | null | undefined): string {
  const raw = value?.trim() ?? ''
  if (!raw) return ''
  return REGION_ALIASES[raw] ?? raw
}

export function normalizeMarathonTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/&amp;/g, '&')
    .replace(/20\d{2}/g, '')
    .replace(/제\s*\d+\s*회/g, '')
    .replace(/국제/g, '')
    .replace(/\bwith\b/g, '')
    .replace(/[\s·・.,'"“”‘’()[\]{}&]/g, '')
}

function titlesMatch(a: string, b: string): boolean {
  const left = normalizeMarathonTitleKey(a)
  const right = normalizeMarathonTitleKey(b)
  if (!left || !right) return false
  if (left === right) return true
  const shorter = left.length <= right.length ? left : right
  const longer = left.length <= right.length ? right : left
  return shorter.length >= 6 && longer.includes(shorter)
}

function toNumber(value: string | number | null | undefined): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return null
  const parsed = Number(value.trim())
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeHomepage(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  if (!trimmed) return null
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function organizerText(value: unknown): string | null {
  if (Array.isArray(value)) {
    const joined = value.map((item) => String(item ?? '').trim()).filter(Boolean).join(', ')
    return joined || null
  }
  if (typeof value === 'string' && value.trim()) return value.trim()
  return null
}

function tagList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const text = String(item ?? '').trim()
    if (!text || out.includes(text)) continue
    out.push(text)
  }
  return out
}

function eventDateKey(year: unknown, month: unknown, day: unknown): string | null {
  const y = Number(year)
  const m = Number(month)
  const d = Number(day)
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const utc = new Date(Date.UTC(y, m - 1, d))
  if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
    return null
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** 접수기간 원문에서 시작·종료일. 예: 2025년11월6일~2025년12월15일 */
export function parseMarathonRegistrationPeriod(period: string | null | undefined): {
  start: string | null
  end: string | null
} {
  const raw = period?.trim() ?? ''
  if (!raw) return { start: null, end: null }
  const matches = [...raw.matchAll(/(20\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g)]
  const dates = matches
    .map((match) => eventDateKey(match[1], match[2], match[3]))
    .filter((value): value is string => Boolean(value))
  if (dates.length === 0) return { start: null, end: null }
  return { start: dates[0] ?? null, end: dates[dates.length - 1] ?? null }
}

function statusFromRegistrationPeriod(
  period: string | null | undefined,
  today: string,
): MarathonSyncStatus {
  const { start, end } = parseMarathonRegistrationPeriod(period)
  if (start && today < start) return 'unknown'
  if (end && today > end) return 'closed'
  if (start && end && today >= start && today <= end) return 'open'
  if (end && today <= end) return 'open'
  return 'unknown'
}

function mapGorunningStatus(rowHtml: string): MarathonSyncStatus {
  if (/data-race-status-badge="cancelled"/.test(rowHtml) || rowHtml.includes('대회 취소')) {
    return 'cancelled'
  }
  if (rowHtml.includes('등록중')) return 'open'
  if (rowHtml.includes('등록마감') || />\s*마감\s*</.test(rowHtml)) return 'closed'
  if (rowHtml.includes('등록예정')) return 'unknown'
  return 'unknown'
}

export function parseGorunningRacesHtml(html: string): GorunningRace[] {
  const races: GorunningRace[] = []
  const seen = new Set<string>()
  const dayRe = /id="race-(20\d{2}-\d{2}-\d{2})"[\s\S]*?(?=id="race-20\d{2}-\d{2}-\d{2}"|$)/g
  let dayMatch: RegExpExecArray | null

  while ((dayMatch = dayRe.exec(html))) {
    const eventDate = dayMatch[1]
    const block = dayMatch[0]
    const desktop = block.match(/hidden md:block[\s\S]*?<\/table>/)?.[0] ?? block
    const rowRe = /<tr class="hover:bg-gray-50">([\s\S]*?)<\/tr>/g
    let rowMatch: RegExpExecArray | null

    while ((rowMatch = rowRe.exec(desktop))) {
      const rowHtml = rowMatch[1] ?? ''
      const link = rowHtml.match(/href="\/races\/(\d+)\/[^"]*"/)
      const titleMatch = rowHtml.match(/<a href="\/races\/\d+\/[^"]*"[^>]*>([\s\S]*?)<\/a>/)
      const id = link?.[1]
      const title = stripTags(titleMatch?.[1] ?? '')
      if (!id || !title || seen.has(id)) continue
      seen.add(id)

      const cells = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cell[1] ?? '')
      const distanceHtml = cells[2] ?? ''
      const distances = [...distanceHtml.matchAll(/rounded-full">([^<]+)</g)]
        .map((item) => decodeHtml(item[1] ?? ''))
        .filter(Boolean)
      const region = normalizeMarathonRegion(stripTags(cells[3] ?? ''))
      const location = stripTags(cells[4] ?? '')
      const organizer = stripTags(cells[5] ?? '')

      races.push({
        id,
        title,
        eventDate,
        distances,
        region,
        location,
        organizer,
        status: mapGorunningStatus(rowHtml),
        detailUrl: `${GORUNNING_ORIGIN}/races/${id}/`,
      })
    }
  }

  return races
}

function primaryToSynced(row: PrimaryRace, todayYears: Set<number>): SyncedMarathonEvent | null {
  const eventId = String(row.event_id ?? '').trim()
  const title = String(row.event_name ?? '').trim()
  const eventDate = eventDateKey(row.year, row.month, row.day)
  if (!eventId || !title || !eventDate) return null
  const year = Number(eventDate.slice(0, 4))
  if (!todayYears.has(year)) return null

  const distances = tagList(row.tags)
  const location = String(row.location ?? row.map_address ?? '').trim()
  const homepage = normalizeHomepage(row.homepage)
  const registrationPeriod = String(row.registration_period ?? '').trim() || null

  return {
    source_key: `roadrun:${eventId}`,
    catalog_key: `roadrun-${eventId}`,
    title,
    event_date: eventDate,
    region: normalizeMarathonRegion(row.region),
    location,
    distances,
    registration_period: registrationPeriod,
    status: statusFromRegistrationPeriod(registrationPeriod, getKstDateKey()),
    homepage_url: homepage,
    detail_url: null,
    organizer: organizerText(row.organizer),
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    notes: distances.join(', '),
  }
}

function gorunningToSynced(race: GorunningRace): SyncedMarathonEvent {
  return {
    source_key: `gorunning:${race.id}`,
    catalog_key: null,
    title: race.title,
    event_date: race.eventDate,
    region: race.region,
    location: race.location,
    distances: race.distances,
    registration_period: null,
    status: race.status,
    homepage_url: null,
    detail_url: race.detailUrl,
    organizer: race.organizer || null,
    latitude: null,
    longitude: null,
    notes: race.distances.join(', '),
  }
}

export function mergeMarathonSources(
  primary: SyncedMarathonEvent[],
  gorunning: GorunningRace[],
): SyncedMarathonEvent[] {
  const merged = primary.map((item) => ({ ...item, distances: [...item.distances] }))
  const used = new Set<string>()

  for (const race of gorunning) {
    const candidates = merged.filter(
      (item) => item.event_date === race.eventDate && !used.has(item.source_key),
    )
    const exact = candidates.find((item) => titlesMatch(item.title, race.title))
    const match = exact ?? (candidates.length === 1 ? candidates[0] : undefined)

    if (match) {
      used.add(match.source_key)
      match.status = race.status
      match.detail_url = race.detailUrl
      if (!match.region && race.region) match.region = race.region
      if (!match.location && race.location) match.location = race.location
      if (!match.organizer && race.organizer) match.organizer = race.organizer
      if (match.distances.length === 0 && race.distances.length > 0) {
        match.distances = [...race.distances]
        match.notes = race.distances.join(', ')
      }
      continue
    }

    merged.push(gorunningToSynced(race))
  }

  return merged
}

async function fetchText(
  url: string,
  accept: string,
  userAgent = DEFAULT_USER_AGENT,
): Promise<string> {
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'follow',
    headers: {
      'User-Agent': userAgent,
      Accept: accept,
    },
    signal: AbortSignal.timeout(25000),
  })
  if (!response.ok) {
    throw new Error(`${url} 응답 오류 (${response.status})`)
  }
  return response.text()
}

function formatSupabaseError(
  prefix: string,
  error: { code?: string; message?: string } | null | undefined,
): string {
  const code = error?.code?.trim()
  const message = error?.message?.trim()
  if (code === '42P10') {
    return `${prefix} (${code}: ${message || 'source_key 유니크 인덱스가 없습니다.'}). Supabase SQL Editor에서 supabase/add-marathon-auto-sync.sql 을 실행해주세요.`
  }
  if (code && message) return `${prefix} (${code}: ${message})`
  if (message) return `${prefix} (${message})`
  if (code) return `${prefix} (${code})`
  return prefix
}

function revalidateMarathonSyncPaths() {
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/settings/marathon-schedule')
  revalidatePath('/dashboard/settings/adult-running-portal')
}

function normalizeSourceKey(value: string | null | undefined): string {
  return value?.trim() ?? ''
}

function dedupeRowsBySourceKey<T extends { source_key?: string | null }>(rows: T[]): T[] {
  const unique = new Map<string, T>()
  for (const row of rows) {
    const key = normalizeSourceKey(row.source_key)
    if (!key) continue
    unique.set(key, { ...row, source_key: key })
  }
  return [...unique.values()]
}

async function syncClient() {
  try {
    return createServiceRoleClient()
  } catch {
    return createClient()
  }
}

function isMissingSyncSchema(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42P10') return false
  if (error.code === '42703' || error.code === 'PGRST204' || error.code === '42P01' || error.code === 'PGRST205') {
    return true
  }
  const message = error.message?.toLowerCase() ?? ''
  return message.includes('source_key') || message.includes('is_manual') || message.includes('column')
}

function findExisting(
  event: SyncedMarathonEvent,
  rows: ExistingEventRow[],
  claimed: Set<string>,
): ExistingEventRow | null {
  const bySource = rows.find(
    (row) => row.source_key === event.source_key && !claimed.has(row.id),
  )
  if (bySource) return bySource

  if (event.catalog_key) {
    const byCatalog = rows.find(
      (row) => row.catalog_key === event.catalog_key && !claimed.has(row.id),
    )
    if (byCatalog) return byCatalog
  }

  const sameDay = rows.filter(
    (row) =>
      !claimed.has(row.id) &&
      (row.event_date ?? '').slice(0, 10) === event.event_date &&
      titlesMatch(row.title ?? '', event.title),
  )
  return sameDay.length === 1 ? sameDay[0] : null
}

function syncPayload(event: SyncedMarathonEvent, syncedAt: string) {
  const registrationOpen = event.status === 'open'
  const { end } = parseMarathonRegistrationPeriod(event.registration_period)
  return {
    source_key: event.source_key,
    catalog_key: event.catalog_key,
    title: event.title,
    event_date: event.event_date,
    location_label: event.location,
    registration_url: event.homepage_url,
    notes: event.notes,
    region: event.region,
    registration_open: registrationOpen,
    registration_end_date: end,
    distances: event.distances,
    registration_period: event.registration_period,
    status: event.status,
    homepage_url: event.homepage_url,
    detail_url: event.detail_url,
    organizer: event.organizer,
    latitude: event.latitude,
    longitude: event.longitude,
    is_manual: false,
    synced_at: syncedAt,
    updated_at: syncedAt,
  }
}

export async function collectMarathonSyncEvents(): Promise<{
  events: SyncedMarathonEvent[]
  primaryCount: number
  gorunningCount: number
  warning?: string
}> {
  const today = getKstDateKey()
  const year = Number(today.slice(0, 4))
  const years = new Set([year, year + 1])

  let primary: SyncedMarathonEvent[] = []
  let gorunning: GorunningRace[] = []
  const errors: string[] = []
  let warning: string | undefined

  try {
    const text = await fetchText(PRIMARY_JSON_URL, 'application/json')
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) throw new Error('대회 JSON 형식이 올바르지 않습니다.')
    primary = parsed
      .map((row) => primaryToSynced(row as PrimaryRace, years))
      .filter((row): row is SyncedMarathonEvent => Boolean(row))
    if (primary.length < 20) {
      throw new Error('올해·내년 대회 JSON을 충분히 읽지 못했습니다.')
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : '대회 JSON을 가져오지 못했습니다.')
  }

  try {
    const html = await fetchText(GORUNNING_RACES_URL, 'text/html', BROWSER_USER_AGENT)
    gorunning = parseGorunningRacesHtml(html)
    if (gorunning.length < 5) {
      throw new Error('고러닝 대회 목록을 읽지 못했습니다.')
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : '고러닝 일정을 가져오지 못했습니다.'
    warning = `고러닝 일정을 가져오지 못해 로드런 일정만 저장합니다. (${reason})`
    console.warn('collectMarathonSyncEvents.gorunning', reason)
    gorunning = []
  }

  if (primary.length === 0 && gorunning.length === 0) {
    throw new Error([warning, ...errors].filter(Boolean).join(' ') || '대회 일정을 가져오지 못했습니다.')
  }

  return {
    events: dedupeRowsBySourceKey(mergeMarathonSources(primary, gorunning)),
    primaryCount: primary.length,
    gorunningCount: gorunning.length,
    warning: primary.length > 0 ? warning : undefined,
  }
}

export async function syncMarathonEvents(): Promise<MarathonSyncResult> {
  let collected: Awaited<ReturnType<typeof collectMarathonSyncEvents>>
  try {
    collected = await collectMarathonSyncEvents()
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '대회 일정을 가져오지 못했습니다.',
    }
  }

  const supabase = await syncClient()
  const { data, error } = await supabase
    .from('center_marathon_events')
    .select('id, source_key, catalog_key, title, event_date, is_manual')

  if (error) {
    if (isMissingSyncSchema(error)) {
      return {
        ok: false,
        error:
          '마라톤 자동 동기화 컬럼이 없습니다. Supabase SQL Editor에서 supabase/add-marathon-auto-sync.sql 을 실행해주세요.',
      }
    }
    console.error('syncMarathonEvents.select', error)
    return {
      ok: false,
      error: formatSupabaseError('기존 대회 일정을 불러오지 못했습니다.', error),
    }
  }

  const rows = (data ?? []) as ExistingEventRow[]
  const claimed = new Set<string>()
  const syncedAt = new Date().toISOString()
  let inserted = 0
  let updated = 0
  let skippedManual = 0
  const pendingUpdates: Array<ReturnType<typeof syncPayload> & { catalog_key: string | null }> = []
  const pendingInserts: Array<ReturnType<typeof syncPayload> & {
    is_hidden: boolean
    is_featured: boolean
    is_pinned: boolean
    custom_labels: unknown[]
  }> = []
  const sourceKeyUpdates: Array<{ id: string; source_key: string; manual: boolean }> = []

  for (const event of collected.events) {
    const sourceKey = normalizeSourceKey(event.source_key)
    if (!sourceKey) continue

    const existing = findExisting(event, rows, claimed)
    if (existing) {
      claimed.add(existing.id)
      if (existing.is_manual) {
        skippedManual += 1
        if (!normalizeSourceKey(existing.source_key)) {
          sourceKeyUpdates.push({ id: existing.id, source_key: sourceKey, manual: true })
          existing.source_key = sourceKey
        }
        continue
      }

      if (normalizeSourceKey(existing.source_key) !== sourceKey) {
        sourceKeyUpdates.push({ id: existing.id, source_key: sourceKey, manual: false })
      }
      pendingUpdates.push({
        ...syncPayload({ ...event, source_key: sourceKey }, syncedAt),
        catalog_key: event.catalog_key ?? existing.catalog_key,
      })
      existing.source_key = sourceKey
      existing.catalog_key = event.catalog_key ?? existing.catalog_key
      continue
    }

    pendingInserts.push({
      ...syncPayload({ ...event, source_key: sourceKey }, syncedAt),
      is_hidden: false,
      is_featured: false,
      is_pinned: false,
      custom_labels: [],
    })
  }

  for (const item of sourceKeyUpdates) {
    let keyQuery = supabase
      .from('center_marathon_events')
      .update({ source_key: item.source_key })
      .eq('id', item.id)
    if (item.manual) keyQuery = keyQuery.is('source_key', null)
    const { error: keyError } = await keyQuery
    if (keyError && keyError.code !== '23505') {
      console.error('syncMarathonEvents.sourceKey', keyError)
      return {
        ok: false,
        error: formatSupabaseError('대회 일정 저장에 실패했습니다.', keyError),
      }
    }
  }

  const updateRows = dedupeRowsBySourceKey(pendingUpdates)
  const insertRows = dedupeRowsBySourceKey(pendingInserts)

  for (let index = 0; index < updateRows.length; index += UPSERT_CHUNK_SIZE) {
    const chunk = updateRows.slice(index, index + UPSERT_CHUNK_SIZE)
    const { error: updateError } = await supabase
      .from('center_marathon_events')
      .upsert(chunk, { onConflict: 'source_key' })
    if (updateError) {
      console.error('syncMarathonEvents.update', updateError)
      return {
        ok: false,
        error: formatSupabaseError('대회 일정 갱신에 실패했습니다.', updateError),
      }
    }
    updated += chunk.length
  }

  for (let index = 0; index < insertRows.length; index += UPSERT_CHUNK_SIZE) {
    const chunk = insertRows.slice(index, index + UPSERT_CHUNK_SIZE)
    const { error: insertError } = await supabase
      .from('center_marathon_events')
      .upsert(chunk, { onConflict: 'source_key' })
    if (insertError) {
      console.error('syncMarathonEvents.insert', insertError)
      return {
        ok: false,
        error: formatSupabaseError('대회 일정 저장에 실패했습니다.', insertError),
      }
    }
    inserted += chunk.length
  }

  revalidateMarathonSyncPaths()

  const message = collected.warning
    ? `추가 ${inserted}건 · 갱신 ${updated}건 · ${collected.warning}`
    : `추가 ${inserted}건 · 갱신 ${updated}건`

  return {
    ok: true,
    inserted,
    updated,
    skippedManual,
    primaryCount: collected.primaryCount,
    gorunningCount: collected.gorunningCount,
    warning: collected.warning,
    message,
  }
}
