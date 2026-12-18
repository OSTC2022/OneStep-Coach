'use server'

import { getKstDateKey } from '@/lib/date'
import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import {
  formatMarathonDayLabel,
  formatMarathonEventDateLabel,
  isMarathonScheduleAllKey,
  isVisibleMarathonEvent,
  isMarathonEventUpcomingOrToday,
  marathonMonthDateRange,
  marathonWeekdayLabel,
  normalizeMarathonCustomLabels,
  normalizeMarathonDate,
  normalizeMarathonMonthKey,
  resolveMarathonRegistrationHref,
  isMarathonRegistrationOpenActive,
  compareMarathonEventsForDisplay,
  normalizeMarathonDistances,
  normalizeMarathonRegistrationStatus,
  resolveMarathonEventDistanceOptions,
  MARATHON_SCHEDULE_ALL_KEY,
  type MarathonCustomLabel,
  type MarathonDistanceFilter,
  type MarathonEventInput,
  type MarathonEventSignup,
  type MarathonEventView,
} from '@/lib/running-league/marathon-schedule'
import { fetchLatestMarathonCatalog } from '@/lib/running-league/marathon-catalog-fetch'
import { syncMarathonEvents, type MarathonSyncResult } from '@/lib/marathon-sync'
import {
  filterMarathonCatalog,
  listMarathonCatalogYear,
  MARATHON_CATALOG_2026,
  mergeMarathonCatalogItems,
  type MarathonCatalogItem,
} from '@/lib/running-league/marathon-catalog-2026'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

const EVENT_SELECT =
  'id, title, event_date, location_label, registration_url, notes, is_hidden, region, is_featured, registration_open, registration_end_date, is_pinned, custom_labels, catalog_key, source_key, distances, registration_period, status, homepage_url, detail_url, organizer, is_manual, synced_at, created_at, updated_at'

const EVENT_SELECT_BEFORE_SYNC =
  'id, title, event_date, location_label, registration_url, notes, is_hidden, region, is_featured, registration_open, registration_end_date, is_pinned, custom_labels, catalog_key, created_at, updated_at'

const EVENT_SELECT_NO_PIN =
  'id, title, event_date, location_label, registration_url, notes, is_hidden, region, is_featured, registration_open, registration_end_date, custom_labels, catalog_key, created_at, updated_at'

const EVENT_SELECT_LEGACY =
  'id, title, event_date, location_label, registration_url, notes, is_hidden, created_at, updated_at'

export type CenterMarathonScheduleBundle = {
  monthKey: string
  events: MarathonEventView[]
  tableReady: boolean
  /** 현재 로그인 러닝 포털 회원 (종목 표시·낙관적 갱신용) */
  viewerMemberId: string | null
  viewerMemberName: string | null
}

type MarathonEventRow = {
  id: string
  title: string
  event_date: string
  location_label: string | null
  registration_url: string | null
  notes: string | null
  is_hidden: boolean
  region?: string | null
  is_featured?: boolean | null
  registration_open?: boolean | null
  registration_end_date?: string | null
  is_pinned?: boolean | null
  custom_labels?: unknown
  catalog_key?: string | null
  distances?: unknown
  registration_period?: string | null
  status?: string | null
  homepage_url?: string | null
  detail_url?: string | null
}

type MarathonSignupRow = {
  id: string
  event_id: string
  member_id: string
  created_at: string
  distances?: unknown
  member: { name: string } | { name: string }[] | null
}

const SIGNUP_SELECT =
  'id, event_id, member_id, created_at, distances, member:members(name)'
const SIGNUP_SELECT_LEGACY =
  'id, event_id, member_id, created_at, member:members(name)'

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  // 컬럼 없음(42703/PGRST204)은 테이블 없음과 메시지가 비슷하므로 제외
  if (error.code === '42703' || error.code === 'PGRST204') return false
  const message = error.message?.toLowerCase() ?? ''
  if (message.includes('column')) return false
  return (
    message.includes('could not find the table') ||
    message.includes('schema cache') ||
    (message.includes('does not exist') && message.includes('relation'))
  )
}

function marathonMigrationErrorMessage(kind: 'table' | 'column'): string {
  if (kind === 'column') {
    return '마라톤 일정 컬럼이 없습니다. Supabase SQL Editor에서 supabase/add-center-marathon-schedule.sql 을 다시 실행해주세요.'
  }
  return '마라톤 일정 테이블이 없습니다. Supabase SQL Editor에서 supabase/add-center-marathon-schedule.sql 을 실행해주세요.'
}

async function scheduleClient() {
  try {
    return createServiceRoleClient()
  } catch {
    return createClient()
  }
}

function memberNameFromJoin(
  member: MarathonSignupRow['member'],
): string {
  if (!member) return '회원'
  if (Array.isArray(member)) return member[0]?.name?.trim() || '회원'
  return member.name?.trim() || '회원'
}

function mapEventView(
  row: MarathonEventRow,
  signups: MarathonEventSignup[],
  viewerMemberId: string | null,
): MarathonEventView {
  const eventDate = normalizeMarathonDate(row.event_date) ?? row.event_date
  const { day_label, days_until } = formatMarathonDayLabel(eventDate)
  const homepageUrl = row.homepage_url?.trim() || null
  const registrationUrl = homepageUrl || row.registration_url?.trim() || null
  const notes = row.notes?.trim() || ''
  const title = row.title?.trim() || ''
  const distances = Array.isArray(row.distances)
    ? row.distances.map((item) => String(item ?? '').trim()).filter(Boolean)
    : []
  const availableDistances = resolveMarathonEventDistanceOptions({ notes, title, distances })
  const status = normalizeMarathonRegistrationStatus(row.status)
  const registrationOpen = status === 'open' || (status === 'unknown' && Boolean(row.registration_open))
  const mySignup = viewerMemberId
    ? signups.find((signup) => signup.member_id === viewerMemberId)
    : undefined

  return {
    id: row.id,
    title,
    event_date: eventDate,
    event_date_label: formatMarathonEventDateLabel(eventDate),
    weekday_label: marathonWeekdayLabel(eventDate),
    day_label,
    days_until,
    location_label: row.location_label?.trim() || '',
    registration_url: registrationUrl,
    registration_href: resolveMarathonRegistrationHref(registrationUrl),
    notes,
    is_hidden: Boolean(row.is_hidden),
    region: row.region?.trim() || '',
    is_featured: Boolean(row.is_featured),
    registration_open: registrationOpen,
    registration_end_date: normalizeMarathonDate(row.registration_end_date),
    registration_open_active:
      status === 'cancelled'
        ? false
        : status === 'open' ||
          isMarathonRegistrationOpenActive({
            registration_open: registrationOpen,
            event_date: eventDate,
            registration_end_date: row.registration_end_date,
          }),
    is_pinned: Boolean(row.is_pinned),
    custom_labels: normalizeMarathonCustomLabels(row.custom_labels),
    catalog_key: row.catalog_key?.trim() || null,
    status,
    registration_period: row.registration_period?.trim() || null,
    homepage_url: homepageUrl,
    detail_url: row.detail_url?.trim() || null,
    distances,
    signup_count: signups.length,
    signups,
    is_signed_up: Boolean(mySignup),
    available_distances: availableDistances,
    my_distances: mySignup?.distances ?? [],
  }
}

function revalidateMarathonPaths() {
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/settings/marathon-schedule')
  revalidatePath('/dashboard/settings/adult-running-portal')
}

/** 새로고침으로 받아 온 최신 카탈로그. 같은 서버 프로세스에서 추천 목록·추가에 사용 */
const liveMarathonCatalogByYear = new Map<number, MarathonCatalogItem[]>()

function catalogItemsForYear(year: number): MarathonCatalogItem[] {
  const live = liveMarathonCatalogByYear.get(year)
  if (!live || live.length === 0) return listMarathonCatalogYear(year)
  return live.filter(
    (item) =>
      item.event_date.startsWith(`${year}-`) && isMarathonEventUpcomingOrToday(item.event_date),
  )
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  if (error.code === '42703' || error.code === 'PGRST204') return true
  const message = error.message?.toLowerCase() ?? ''
  return (
    message.includes('column') ||
    (message.includes('could not find the') && !message.includes('table')) ||
    (message.includes('does not exist') && message.includes('column'))
  )
}

async function fetchCenterMarathonSchedule(
  monthKeyInput: string | null | undefined,
  viewerMemberId: string | null,
  options?: { includeHidden?: boolean; includePast?: boolean },
): Promise<CenterMarathonScheduleBundle> {
  const monthKey = normalizeMarathonMonthKey(monthKeyInput)
  const includeAll = isMarathonScheduleAllKey(monthKey)
  const includeHidden = options?.includeHidden === true
  const includePast = options?.includePast === true
  const todayKey = getKstDateKey()

  const empty: CenterMarathonScheduleBundle = {
    monthKey,
    events: [],
    tableReady: true,
    viewerMemberId,
    viewerMemberName: null,
  }

  try {
    const supabase = await scheduleClient()

    async function queryEvents(select: string) {
      let eventQuery = supabase
        .from('center_marathon_events')
        .select(select)
        .order('event_date', { ascending: true })
        .order('created_at', { ascending: true })

      if (!includeAll) {
        const { start, end } = marathonMonthDateRange(monthKey)
        eventQuery = eventQuery.gte('event_date', start).lte('event_date', end)
      }

      if (!includePast) {
        eventQuery = eventQuery.gte('event_date', todayKey)
      }

      if (!includeHidden) {
        eventQuery = eventQuery.eq('is_hidden', false)
      }

      return eventQuery
    }

    let { data: eventRows, error: eventError } = await queryEvents(EVENT_SELECT)

    // 컬럼 누락은 테이블 누락보다 먼저 폴백 (동기화 컬럼 / is_pinned / custom_labels 등)
    if (eventError && isMissingColumnError(eventError)) {
      ;({ data: eventRows, error: eventError } = await queryEvents(EVENT_SELECT_BEFORE_SYNC))
    }
    if (eventError && isMissingColumnError(eventError)) {
      ;({ data: eventRows, error: eventError } = await queryEvents(EVENT_SELECT_NO_PIN))
    }
    if (eventError && isMissingColumnError(eventError)) {
      ;({ data: eventRows, error: eventError } = await queryEvents(EVENT_SELECT_LEGACY))
    }

    if (isMissingTableError(eventError)) {
      return { ...empty, tableReady: false }
    }
    if (eventError) {
      console.error('fetchCenterMarathonSchedule.events', eventError)
      return empty
    }

    const rows = (eventRows ?? []) as unknown as MarathonEventRow[]
    if (rows.length === 0) return empty

    const eventIds = rows.map((row) => row.id)
    let { data: signupRows, error: signupError } = await supabase
      .from('center_marathon_event_signups')
      .select(SIGNUP_SELECT)
      .in('event_id', eventIds)
      .order('created_at', { ascending: true })

    if (signupError && isMissingColumnError(signupError)) {
      ;({ data: signupRows, error: signupError } = await supabase
        .from('center_marathon_event_signups')
        .select(SIGNUP_SELECT_LEGACY)
        .in('event_id', eventIds)
        .order('created_at', { ascending: true }))
    }

    if (signupError && !isMissingTableError(signupError)) {
      console.error('fetchCenterMarathonSchedule.signups', signupError)
    }

    const signupsByEvent = new Map<string, MarathonEventSignup[]>()
    for (const signup of (signupRows ?? []) as MarathonSignupRow[]) {
      const list = signupsByEvent.get(signup.event_id) ?? []
      list.push({
        member_id: signup.member_id,
        member_name: memberNameFromJoin(signup.member),
        signed_at: signup.created_at,
        distances: normalizeMarathonDistances(signup.distances),
      })
      signupsByEvent.set(signup.event_id, list)
    }

    const events = rows
      .map((row) => mapEventView(row, signupsByEvent.get(row.id) ?? [], viewerMemberId))
      .filter((event) => includeHidden || isVisibleMarathonEvent(event))
      .filter((event) => includePast || isMarathonEventUpcomingOrToday(event.event_date, todayKey))
      .sort(compareMarathonEventsForDisplay)

    const viewerMemberName =
      viewerMemberId == null
        ? null
        : events
            .flatMap((event) => event.signups)
            .find((signup) => signup.member_id === viewerMemberId)?.member_name ?? null

    return {
      monthKey,
      events,
      tableReady: true,
      viewerMemberId,
      viewerMemberName,
    }
  } catch (error) {
    console.error('fetchCenterMarathonSchedule', error)
    return empty
  }
}

export async function getCenterMarathonScheduleForMember(
  monthKey?: string | null,
): Promise<CenterMarathonScheduleBundle> {
  const member = await getRunningPortalMemberForCurrentUser()
  // 회원 포털 기본: 다가오는 대회 전체 (당월만 보면 비어 보이는 경우 방지)
  const resolved =
    monthKey === undefined || monthKey === null || monthKey === ''
      ? MARATHON_SCHEDULE_ALL_KEY
      : monthKey
  const bundle = await fetchCenterMarathonSchedule(resolved, member?.id ?? null)
  if (!bundle.viewerMemberName && member?.name) {
    return {
      ...bundle,
      viewerMemberName: member.name.trim() || null,
    }
  }
  return bundle
}

export async function getCenterMarathonScheduleForAdmin(
  monthKey?: string | null,
): Promise<CenterMarathonScheduleBundle> {
  await requireRole(['admin'])
  // 관리 화면에서는 지난 대회도 수정·삭제할 수 있게 유지
  return fetchCenterMarathonSchedule(monthKey, null, {
    includeHidden: true,
    includePast: true,
  })
}

export async function getCenterMarathonScheduleAdminPreview(
  monthKey?: string | null,
): Promise<CenterMarathonScheduleBundle> {
  await requireRole(['admin'])
  const resolved =
    monthKey === undefined || monthKey === null || monthKey === ''
      ? MARATHON_SCHEDULE_ALL_KEY
      : monthKey
  return fetchCenterMarathonSchedule(resolved, null)
}

export async function saveMarathonEvent(
  input: MarathonEventInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireRole(['admin'])

  const title = input.title.trim()
  const eventDate = normalizeMarathonDate(input.event_date)
  if (!title) return { ok: false, error: '대회명을 입력해주세요.' }
  if (!eventDate) return { ok: false, error: '대회 날짜를 선택해주세요.' }

  const registrationUrl = input.registration_url.trim() || null
  if (registrationUrl && !resolveMarathonRegistrationHref(registrationUrl)) {
    return { ok: false, error: '참가신청 URL 형식을 확인해주세요.' }
  }

  const customLabels = normalizeMarathonCustomLabels(input.custom_labels)
  const catalogKey = input.catalog_key?.trim() || null
  const registrationEndDate = normalizeMarathonDate(input.registration_end_date)

  const payload = {
    title,
    event_date: eventDate,
    location_label: input.location_label.trim(),
    registration_url: registrationUrl,
    notes: input.notes.trim(),
    is_hidden: Boolean(input.is_hidden),
    region: input.region.trim(),
    is_featured: Boolean(input.is_featured),
    registration_open: Boolean(input.registration_open),
    registration_end_date: registrationEndDate,
    is_pinned: Boolean(input.is_pinned),
    custom_labels: customLabels,
    catalog_key: catalogKey,
    is_manual: true,
    updated_at: new Date().toISOString(),
  }

  try {
    const supabase = await scheduleClient()
    const existingId = input.id?.trim() || null

    if (existingId) {
      let { error } = await supabase
        .from('center_marathon_events')
        .update(payload)
        .eq('id', existingId)

      if (error && isMissingColumnError(error) && 'is_manual' in payload) {
        const { is_manual: _manual, ...legacyPayload } = payload
        ;({ error } = await supabase
          .from('center_marathon_events')
          .update(legacyPayload)
          .eq('id', existingId))
      }

      if (isMissingTableError(error)) {
        return {
          ok: false,
          error: marathonMigrationErrorMessage('table'),
        }
      }
      if (error && isMissingColumnError(error)) {
        return {
          ok: false,
          error: marathonMigrationErrorMessage('column'),
        }
      }
      if (error) {
        console.error('saveMarathonEvent.update', error)
        return { ok: false, error: error.message || '저장에 실패했습니다.' }
      }
      revalidateMarathonPaths()
      return { ok: true, id: existingId }
    }

    let { data, error } = await supabase
      .from('center_marathon_events')
      .insert(payload)
      .select('id')
      .single()

    if (error && isMissingColumnError(error) && 'is_manual' in payload) {
      const { is_manual: _manual, ...legacyPayload } = payload
      ;({ data, error } = await supabase
        .from('center_marathon_events')
        .insert(legacyPayload)
        .select('id')
        .single())
    }

    if (isMissingTableError(error)) {
      return {
        ok: false,
        error: marathonMigrationErrorMessage('table'),
      }
    }
    if (error && isMissingColumnError(error)) {
      return {
        ok: false,
        error: marathonMigrationErrorMessage('column'),
      }
    }
    if (error || !data) {
      console.error('saveMarathonEvent.insert', error)
      if (error?.code === '23505') {
        return { ok: false, error: '이미 일정에 추가된 추천 대회입니다.' }
      }
      return { ok: false, error: error?.message || '저장에 실패했습니다.' }
    }

    revalidateMarathonPaths()
    return { ok: true, id: String(data.id) }
  } catch (error) {
    console.error('saveMarathonEvent', error)
    return { ok: false, error: '저장에 실패했습니다.' }
  }
}

export async function listMarathonRecommendations(options?: {
  region?: string
  monthKey?: string | null
  featuredOnly?: boolean
  registrationOpenOnly?: boolean
  year?: number
}): Promise<{
  items: MarathonCatalogItem[]
  addedKeys: string[]
}> {
  await requireRole(['admin'])
  const year = options?.year ?? new Date().getFullYear()
  const items = filterMarathonCatalog(catalogItemsForYear(year), {
    region: options?.region,
    monthKey: options?.monthKey,
    featuredOnly: options?.featuredOnly,
    registrationOpenOnly: options?.registrationOpenOnly,
  })

  const addedKeys: string[] = []
  try {
    const supabase = await scheduleClient()
    const keys = items.map((item) => item.key)
    if (keys.length > 0) {
      const { data, error } = await supabase
        .from('center_marathon_events')
        .select('catalog_key')
        .in('catalog_key', keys)
      if (!error && data) {
        for (const row of data as Array<{ catalog_key: string | null }>) {
          const key = row.catalog_key?.trim()
          if (key) addedKeys.push(key)
        }
      }
    }
  } catch {
    // ignore — 추천 목록은 카탈로그만으로도 표시
  }

  return { items, addedKeys }
}

export type MarathonCatalogRefreshResult =
  | {
      ok: true
      items: MarathonCatalogItem[]
      addedKeys: string[]
      newCount: number
      updatedCount: number
      fetchedAt: string
      message: string
    }
  | { ok: false; error: string }

function marathonRefreshMessage(newCount: number, updatedCount: number): string {
  if (newCount > 0 && updatedCount > 0) {
    return `최신 정보를 반영했습니다. 추천 목록에 새 대회 ${newCount}건이 올라왔고, 등록된 대회 ${updatedCount}건을 갱신했습니다.`
  }
  if (newCount > 0) {
    return `최신 정보를 반영했습니다. 추천 목록에 새 대회 ${newCount}건이 올라왔습니다. 대회 추가로 일정에 넣을 수 있습니다.`
  }
  if (updatedCount > 0) {
    return `최신 정보를 반영했습니다. 등록된 대회 ${updatedCount}건을 갱신했습니다.`
  }
  return '최신 일정을 확인했습니다. 새로 올라온 대회는 없습니다.'
}

type StoredCatalogEventRow = {
  id: string
  catalog_key: string | null
  title: string | null
  event_date: string | null
  location_label: string | null
  registration_url: string | null
  notes: string | null
  region: string | null
  is_featured: boolean | null
  registration_open: boolean | null
}

function catalogEventChanged(row: StoredCatalogEventRow, item: MarathonCatalogItem): boolean {
  const date = (row.event_date ?? '').slice(0, 10)
  return (
    (row.title ?? '').trim() !== item.title ||
    date !== item.event_date ||
    (row.location_label ?? '').trim() !== item.location_label ||
    (row.registration_url ?? '').trim() !== item.registration_url ||
    (row.notes ?? '').trim() !== item.notes ||
    (row.region ?? '').trim() !== item.region ||
    Boolean(row.is_featured) !== item.is_featured ||
    Boolean(row.registration_open) !== item.registration_open
  )
}

/** 마라톤온라인 최신 일정을 받아 추천 목록과 등록된 대회를 갱신한다. */
export async function refreshMarathonCatalog(
  year = new Date().getFullYear(),
): Promise<MarathonCatalogRefreshResult> {
  await requireRole(['admin'])

  let incoming: MarathonCatalogItem[]
  try {
    incoming = await fetchLatestMarathonCatalog(year)
  } catch (error) {
    console.error('refreshMarathonCatalog.fetch', error)
    return {
      ok: false,
      error: '마라톤온라인에서 최신 일정을 가져오지 못했습니다. 잠시 후 다시 시도해주세요.',
    }
  }

  const base = MARATHON_CATALOG_2026.filter((item) => item.event_date.startsWith(`${year}-`))
  const merged = mergeMarathonCatalogItems(base, incoming)
  liveMarathonCatalogByYear.set(year, merged)

  const staticKeys = new Set(base.map((item) => item.key))
  const freshItems = incoming.filter(
    (item) => !staticKeys.has(item.key) && isMarathonEventUpcomingOrToday(item.event_date),
  )
  const newCount = freshItems.length
  const byKey = new Map(incoming.map((item) => [item.key, item]))
  let updatedCount = 0

  try {
    const supabase = await scheduleClient()
    const { data, error } = await supabase
      .from('center_marathon_events')
      .select(
        'id, catalog_key, title, event_date, location_label, registration_url, notes, region, is_featured, registration_open',
      )

    if (isMissingTableError(error)) {
      return { ok: false, error: marathonMigrationErrorMessage('table') }
    }
    if (error) {
      console.error('refreshMarathonCatalog.select', error)
      return { ok: false, error: '등록된 마라톤 일정을 확인하지 못했습니다.' }
    }

    const rows = (data ?? []) as StoredCatalogEventRow[]
    const now = new Date().toISOString()

    const pendingUpdates = rows.flatMap((row) => {
      const key = row.catalog_key?.trim()
      if (!key) return []
      const item = byKey.get(key)
      if (!item || !catalogEventChanged(row, item)) return []
      return [{ id: row.id, item }]
    })

    const batchSize = 20
    for (let index = 0; index < pendingUpdates.length; index += batchSize) {
      const batch = pendingUpdates.slice(index, index + batchSize)
      const results = await Promise.all(
        batch.map(async ({ id, item }) => {
          const { error: updateError } = await supabase
            .from('center_marathon_events')
            .update({
              title: item.title,
              event_date: item.event_date,
              location_label: item.location_label,
              registration_url: item.registration_url || null,
              notes: item.notes,
              region: item.region,
              is_featured: item.is_featured,
              registration_open: item.registration_open,
              updated_at: now,
            })
            .eq('id', id)
          if (updateError) {
            console.error('refreshMarathonCatalog.update', updateError)
            return false
          }
          return true
        }),
      )
      updatedCount += results.filter(Boolean).length
    }
  } catch (error) {
    console.error('refreshMarathonCatalog', error)
    return { ok: false, error: '최신 일정을 반영하지 못했습니다.' }
  }

  const items = catalogItemsForYear(year)
  const addedKeys = await addedCatalogKeys(items.map((item) => item.key))
  revalidateMarathonPaths()

  return {
    ok: true,
    items,
    addedKeys,
    newCount,
    updatedCount,
    fetchedAt: new Date().toISOString(),
    message: marathonRefreshMessage(newCount, updatedCount),
  }
}

async function addedCatalogKeys(keys: string[]): Promise<string[]> {
  if (keys.length === 0) return []
  try {
    const supabase = await scheduleClient()
    const added: string[] = []
    const chunkSize = 100
    for (let index = 0; index < keys.length; index += chunkSize) {
      const chunk = keys.slice(index, index + chunkSize)
      const { data, error } = await supabase
        .from('center_marathon_events')
        .select('catalog_key')
        .in('catalog_key', chunk)
      if (error || !data) continue
      for (const row of data as Array<{ catalog_key: string | null }>) {
        const key = row.catalog_key?.trim()
        if (key) added.push(key)
      }
    }
    return added
  } catch {
    return []
  }
}

export async function addMarathonEventFromCatalog(
  catalogKey: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const key = catalogKey.trim()
  const item = catalogItemsForYear(new Date().getFullYear()).find((entry) => entry.key === key)
  if (!item) return { ok: false, error: '추천 대회를 찾을 수 없습니다.' }

  return saveMarathonEvent({
    id: null,
    title: item.title,
    event_date: item.event_date,
    location_label: item.location_label,
    registration_url: item.registration_url,
    notes: item.notes,
    is_hidden: false,
    region: item.region,
    is_featured: item.is_featured,
    registration_open: item.registration_open,
    registration_end_date: item.registration_end_date ?? '',
    is_pinned: false,
    custom_labels: [] as MarathonCustomLabel[],
    catalog_key: item.key,
  })
}

/** 추천 카탈로그에서 추가된 대회를 catalog_key 기준으로 제거 */
export async function removeMarathonEventFromCatalog(
  catalogKey: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const key = catalogKey.trim()
  if (!key) return { ok: false, error: '추천 대회를 찾을 수 없습니다.' }

  try {
    const supabase = await scheduleClient()
    const { data, error: findError } = await supabase
      .from('center_marathon_events')
      .select('id')
      .eq('catalog_key', key)

    if (isMissingTableError(findError)) {
      return { ok: false, error: marathonMigrationErrorMessage('table') }
    }
    if (findError) {
      console.error('removeMarathonEventFromCatalog.find', findError)
      return { ok: false, error: findError.message || '대회를 찾지 못했습니다.' }
    }

    const ids = ((data ?? []) as Array<{ id: string }>).map((row) => row.id)
    if (ids.length === 0) {
      return { ok: false, error: '일정에 추가된 대회가 없습니다.' }
    }

    const { error } = await supabase.from('center_marathon_events').delete().in('id', ids)

    if (error) {
      console.error('removeMarathonEventFromCatalog.delete', error)
      return { ok: false, error: error.message || '취소에 실패했습니다.' }
    }

    revalidateMarathonPaths()
    return { ok: true }
  } catch (error) {
    console.error('removeMarathonEventFromCatalog', error)
    return { ok: false, error: '취소에 실패했습니다.' }
  }
}

export async function deleteMarathonEvent(
  eventId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole(['admin'])
  const id = eventId.trim()
  if (!id) return { ok: false, error: '대회를 찾을 수 없습니다.' }

  try {
    const supabase = await scheduleClient()
    const { error } = await supabase.from('center_marathon_events').delete().eq('id', id)

    if (isMissingTableError(error)) {
      return {
        ok: false,
        error: marathonMigrationErrorMessage('table'),
      }
    }
    if (error) {
      console.error('deleteMarathonEvent', error)
      return { ok: false, error: error.message || '삭제에 실패했습니다.' }
    }

    revalidateMarathonPaths()
    return { ok: true }
  } catch (error) {
    console.error('deleteMarathonEvent', error)
    return { ok: false, error: '삭제에 실패했습니다.' }
  }
}

export async function toggleMarathonEventSignup(
  eventId: string,
  distancesInput?: MarathonDistanceFilter[],
): Promise<
  | {
      ok: true
      signedUp: boolean
      signupCount: number
      distances: MarathonDistanceFilter[]
      signup: MarathonEventSignup | null
      memberId: string
    }
  | { ok: false; error: string }
> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }

  const id = eventId.trim()
  if (!id) return { ok: false, error: '대회를 찾을 수 없습니다.' }

  try {
    const supabase = await scheduleClient()
    const { data: eventRow, error: eventError } = await supabase
      .from('center_marathon_events')
      .select('id, title, notes, is_hidden')
      .eq('id', id)
      .maybeSingle()

    if (isMissingTableError(eventError)) {
      return { ok: false, error: '마라톤 일정 기능이 준비되지 않았습니다.' }
    }
    if (eventError || !eventRow) {
      return { ok: false, error: '대회를 찾을 수 없습니다.' }
    }
    if (eventRow.is_hidden || !String(eventRow.title ?? '').trim()) {
      return { ok: false, error: '참여할 수 없는 일정입니다.' }
    }

    const { data: existing, error: existingError } = await supabase
      .from('center_marathon_event_signups')
      .select('id, distances')
      .eq('event_id', id)
      .eq('member_id', member.id)
      .maybeSingle()

    if (existingError && !isMissingTableError(existingError) && !isMissingColumnError(existingError)) {
      console.error('toggleMarathonEventSignup.existing', existingError)
      return { ok: false, error: '참여 상태를 확인하지 못했습니다.' }
    }

    let existingRow = existing as { id: string; distances?: unknown } | null
    if (existingError && isMissingColumnError(existingError)) {
      const legacy = await supabase
        .from('center_marathon_event_signups')
        .select('id')
        .eq('event_id', id)
        .eq('member_id', member.id)
        .maybeSingle()
      if (legacy.error && !isMissingTableError(legacy.error)) {
        return { ok: false, error: '참여 상태를 확인하지 못했습니다.' }
      }
      existingRow = legacy.data ? { id: legacy.data.id, distances: [] } : null
    }

    let signedUp = false
    let distances: MarathonDistanceFilter[] = []
    let signup: MarathonEventSignup | null = null

    if (existingRow) {
      const { error: deleteError } = await supabase
        .from('center_marathon_event_signups')
        .delete()
        .eq('id', existingRow.id)

      if (deleteError) {
        console.error('toggleMarathonEventSignup.delete', deleteError)
        return { ok: false, error: '참여 취소에 실패했습니다.' }
      }
      signedUp = false
    } else {
      const allowed = resolveMarathonEventDistanceOptions({
        notes: eventRow.notes,
        title: eventRow.title,
      })
      distances = normalizeMarathonDistances(distancesInput).filter((item) =>
        allowed.includes(item),
      )
      if (distances.length === 0) {
        return { ok: false, error: '참가할 종목을 하나 이상 선택해주세요.' }
      }

      let insertError = (
        await supabase.from('center_marathon_event_signups').insert({
          event_id: id,
          member_id: member.id,
          distances,
        })
      ).error

      if (insertError && isMissingColumnError(insertError)) {
        insertError = (
          await supabase.from('center_marathon_event_signups').insert({
            event_id: id,
            member_id: member.id,
          })
        ).error
      }

      if (insertError) {
        console.error('toggleMarathonEventSignup.insert', insertError)
        return { ok: false, error: '참여 신청에 실패했습니다.' }
      }
      signedUp = true
      signup = {
        member_id: member.id,
        member_name: member.name?.trim() || '회원',
        signed_at: new Date().toISOString(),
        distances,
      }
    }

    const { count, error: countError } = await supabase
      .from('center_marathon_event_signups')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', id)

    if (countError) {
      console.error('toggleMarathonEventSignup.count', countError)
    }

    return {
      ok: true,
      signedUp,
      signupCount: count ?? 0,
      distances,
      signup,
      memberId: member.id,
    }
  } catch (error) {
    console.error('toggleMarathonEventSignup', error)
    return { ok: false, error: '참여 처리에 실패했습니다.' }
  }
}

/** 이미 참여 중인 대회의 종목만 변경 */
export async function updateMarathonEventSignupDistances(
  eventId: string,
  distancesInput: MarathonDistanceFilter[],
): Promise<
  | { ok: true; distances: MarathonDistanceFilter[]; signupCount: number }
  | { ok: false; error: string }
> {
  const member = await getRunningPortalMemberForCurrentUser()
  if (!member) return { ok: false, error: '로그인이 필요합니다.' }

  const id = eventId.trim()
  if (!id) return { ok: false, error: '대회를 찾을 수 없습니다.' }

  try {
    const supabase = await scheduleClient()
    const { data: eventRow, error: eventError } = await supabase
      .from('center_marathon_events')
      .select('id, title, notes, is_hidden')
      .eq('id', id)
      .maybeSingle()

    if (eventError || !eventRow) {
      return { ok: false, error: '대회를 찾을 수 없습니다.' }
    }

    const allowed = resolveMarathonEventDistanceOptions({
      notes: eventRow.notes,
      title: eventRow.title,
    })
    const distances = normalizeMarathonDistances(distancesInput).filter((item) =>
      allowed.includes(item),
    )
    if (distances.length === 0) {
      return { ok: false, error: '참가할 종목을 하나 이상 선택해주세요.' }
    }

    const { data: existing, error: existingError } = await supabase
      .from('center_marathon_event_signups')
      .select('id')
      .eq('event_id', id)
      .eq('member_id', member.id)
      .maybeSingle()

    if (existingError || !existing) {
      return { ok: false, error: '먼저 참여 신청을 해주세요.' }
    }

    const { error: updateError } = await supabase
      .from('center_marathon_event_signups')
      .update({ distances })
      .eq('id', existing.id)

    if (updateError) {
      if (isMissingColumnError(updateError)) {
        return {
          ok: false,
          error:
            '종목 저장 컬럼이 없습니다. Supabase에서 supabase/add-marathon-signup-distances.sql 을 실행해주세요.',
        }
      }
      console.error('updateMarathonEventSignupDistances', updateError)
      return { ok: false, error: '종목 변경에 실패했습니다.' }
    }

    const { count } = await supabase
      .from('center_marathon_event_signups')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', id)

    return { ok: true, distances, signupCount: count ?? 0 }
  } catch (error) {
    console.error('updateMarathonEventSignupDistances', error)
    return { ok: false, error: '종목 변경에 실패했습니다.' }
  }
}

/** 관리자·강사 — 대회 참여 명단에 회원 추가 */
export async function staffAddMarathonEventSignup(
  eventId: string,
  memberId: string,
  distancesInput?: MarathonDistanceFilter[],
): Promise<
  | {
      ok: true
      signupCount: number
      signup: MarathonEventSignup
      alreadySignedUp: boolean
    }
  | { ok: false; error: string }
> {
  await requireRole(['admin', 'instructor'])

  const id = eventId.trim()
  const targetMemberId = memberId.trim()
  if (!id) return { ok: false, error: '대회를 찾을 수 없습니다.' }
  if (!targetMemberId) return { ok: false, error: '회원을 선택해 주세요.' }

  try {
    const supabase = await scheduleClient()
    const [{ data: eventRow, error: eventError }, { data: memberRow, error: memberError }] =
      await Promise.all([
        supabase
          .from('center_marathon_events')
          .select('id, title, notes, is_hidden')
          .eq('id', id)
          .maybeSingle(),
        supabase
          .from('members')
          .select('id, name')
          .eq('id', targetMemberId)
          .is('deleted_at', null)
          .maybeSingle(),
      ])

    if (isMissingTableError(eventError)) {
      return { ok: false, error: '마라톤 일정 기능이 준비되지 않았습니다.' }
    }
    if (eventError || !eventRow) {
      return { ok: false, error: '대회를 찾을 수 없습니다.' }
    }
    if (eventRow.is_hidden || !String(eventRow.title ?? '').trim()) {
      return { ok: false, error: '참여할 수 없는 일정입니다.' }
    }
    if (memberError || !memberRow) {
      return { ok: false, error: '회원을 찾을 수 없습니다.' }
    }

    const allowed = resolveMarathonEventDistanceOptions({
      notes: eventRow.notes,
      title: eventRow.title,
    })
    const distances = normalizeMarathonDistances(distancesInput).filter((item) =>
      allowed.includes(item),
    )
    if (distances.length === 0) {
      return { ok: false, error: '참가할 종목을 하나 이상 선택해주세요.' }
    }

    const { data: existing, error: existingError } = await supabase
      .from('center_marathon_event_signups')
      .select('id, created_at, distances')
      .eq('event_id', id)
      .eq('member_id', targetMemberId)
      .maybeSingle()

    if (existingError && isMissingColumnError(existingError)) {
      const legacy = await supabase
        .from('center_marathon_event_signups')
        .select('id, created_at')
        .eq('event_id', id)
        .eq('member_id', targetMemberId)
        .maybeSingle()
      if (legacy.error && !isMissingTableError(legacy.error)) {
        return { ok: false, error: '참여 상태를 확인하지 못했습니다.' }
      }
      if (legacy.data) {
        return {
          ok: true,
          signupCount: 0,
          alreadySignedUp: true,
          signup: {
            member_id: targetMemberId,
            member_name: (memberRow.name as string)?.trim() || '회원',
            signed_at: legacy.data.created_at,
            distances: [],
          },
        }
      }
    } else if (existingError && !isMissingTableError(existingError)) {
      console.error('staffAddMarathonEventSignup.existing', existingError)
      return { ok: false, error: '참여 상태를 확인하지 못했습니다.' }
    }

    if (existing) {
      const { error: updateError } = await supabase
        .from('center_marathon_event_signups')
        .update({ distances })
        .eq('id', existing.id)
      if (updateError && !isMissingColumnError(updateError)) {
        console.error('staffAddMarathonEventSignup.update', updateError)
        return { ok: false, error: '종목 저장에 실패했습니다.' }
      }
    } else {
      let insertError = (
        await supabase.from('center_marathon_event_signups').insert({
          event_id: id,
          member_id: targetMemberId,
          distances,
        })
      ).error

      if (insertError && isMissingColumnError(insertError)) {
        insertError = (
          await supabase.from('center_marathon_event_signups').insert({
            event_id: id,
            member_id: targetMemberId,
          })
        ).error
      }

      if (insertError) {
        console.error('staffAddMarathonEventSignup.insert', insertError)
        return { ok: false, error: '참가자 추가에 실패했습니다.' }
      }
    }

    const { count, error: countError } = await supabase
      .from('center_marathon_event_signups')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', id)

    if (countError) {
      console.error('staffAddMarathonEventSignup.count', countError)
    }

    return {
      ok: true,
      signupCount: count ?? 0,
      alreadySignedUp: Boolean(existing),
      signup: {
        member_id: targetMemberId,
        member_name: (memberRow.name as string)?.trim() || '회원',
        signed_at: existing?.created_at ?? new Date().toISOString(),
        distances,
      },
    }
  } catch (error) {
    console.error('staffAddMarathonEventSignup', error)
    return { ok: false, error: '참가자 추가에 실패했습니다.' }
  }
}

/** 관리자·강사 — 대회 참여 명단에서 회원 제거 */
export async function staffRemoveMarathonEventSignup(
  eventId: string,
  memberId: string,
): Promise<{ ok: true; signupCount: number } | { ok: false; error: string }> {
  await requireRole(['admin', 'instructor'])

  const id = eventId.trim()
  const targetMemberId = memberId.trim()
  if (!id) return { ok: false, error: '대회를 찾을 수 없습니다.' }
  if (!targetMemberId) return { ok: false, error: '회원을 선택해 주세요.' }

  try {
    const supabase = await scheduleClient()
    const { error: deleteError } = await supabase
      .from('center_marathon_event_signups')
      .delete()
      .eq('event_id', id)
      .eq('member_id', targetMemberId)

    if (deleteError) {
      if (isMissingTableError(deleteError)) {
        return { ok: false, error: '마라톤 일정 기능이 준비되지 않았습니다.' }
      }
      console.error('staffRemoveMarathonEventSignup.delete', deleteError)
      return { ok: false, error: '참가자 제거에 실패했습니다.' }
    }

    const { count, error: countError } = await supabase
      .from('center_marathon_event_signups')
      .select('id', { count: 'exact', head: true })
      .eq('event_id', id)

    if (countError) {
      console.error('staffRemoveMarathonEventSignup.count', countError)
    }

    return { ok: true, signupCount: count ?? 0 }
  } catch (error) {
    console.error('staffRemoveMarathonEventSignup', error)
    return { ok: false, error: '참가자 제거에 실패했습니다.' }
  }
}

/** 관리자·강사 — 대회 일정 상단 고정 토글 */
export async function toggleMarathonEventPinned(
  eventId: string,
): Promise<
  | { ok: true; pinned: boolean }
  | { ok: false; error: string }
> {
  await requireRole(['admin', 'instructor'])

  const id = eventId.trim()
  if (!id) return { ok: false, error: '대회를 찾을 수 없습니다.' }

  try {
    const supabase = await scheduleClient()
    const { data: eventRow, error: eventError } = await supabase
      .from('center_marathon_events')
      .select('id, is_pinned')
      .eq('id', id)
      .maybeSingle()

    if (isMissingTableError(eventError)) {
      return { ok: false, error: '마라톤 일정 기능이 준비되지 않았습니다.' }
    }
    if (eventError && isMissingColumnError(eventError)) {
      return {
        ok: false,
        error:
          '상단 고정 컬럼이 없습니다. Supabase에서 supabase/add-marathon-event-pinned.sql 을 실행해주세요.',
      }
    }
    if (eventError || !eventRow) {
      return { ok: false, error: '대회를 찾을 수 없습니다.' }
    }

    const nextPinned = !Boolean(eventRow.is_pinned)
    const { error: updateError } = await supabase
      .from('center_marathon_events')
      .update({
        is_pinned: nextPinned,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)

    if (updateError && isMissingColumnError(updateError)) {
      return {
        ok: false,
        error:
          '상단 고정 컬럼이 없습니다. Supabase에서 supabase/add-marathon-event-pinned.sql 을 실행해주세요.',
      }
    }
    if (updateError) {
      console.error('toggleMarathonEventPinned.update', updateError)
      return { ok: false, error: '고정 상태 변경에 실패했습니다.' }
    }

    return { ok: true, pinned: nextPinned }
  } catch (error) {
    console.error('toggleMarathonEventPinned', error)
    return { ok: false, error: '고정 처리에 실패했습니다.' }
  }
}

/** 관리자 — 마라톤 일정 즉시 동기화 */
export async function syncMarathonScheduleNow(): Promise<MarathonSyncResult> {
  await requireRole(['admin'])
  const result = await syncMarathonEvents()
  if (result.ok) revalidateMarathonPaths()
  return result
}
