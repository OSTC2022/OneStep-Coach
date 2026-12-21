import 'server-only'

import { createServiceRoleClient } from '@/lib/supabase/admin'

/**
 * Garmin Health API — 과거 데이터(Backfill) 요청
 *
 *  · 엔드포인트: GET https://apis.garmin.com/wellness-api/rest/backfill/activities
 *      ?summaryStartTimeInSeconds=<기록 시작 UTC 초>&summaryEndTimeInSeconds=<기록 종료 UTC 초>
 *    → 202 Accepted(빈 본문) 후 가민이 웹훅(PUSH)으로 과거 활동을 비동기 전송한다.
 *      (나중에 백필된 활동도 신규 동기화와 똑같이 /api/garmin/webhook 로 들어오므로
 *       garmin_activities · 원스텝 마일리지 · 크루허브 crew_mileage_logs(연동 전 기록은 훈련 분석용)로 자동 적재된다)
 *  · 한 번의 요청 범위는 최대 1개월(약 30일) → 최근 90일은 30일 창 3개로 나눠 요청한다.
 *  · 같은 사용자·같은 기간을 다시 요청하면 409(duplicate).
 *  · 가민 Developer Program 정책상 과거 데이터(Historical Data)는 Enterprise Access 기능이라
 *    Starter Access 앱은 412(required HISTORICAL_DATA_EXPORT)로 거절된다. → permission_denied 로 기록·안내.
 */

export const GARMIN_API_BASE = 'https://apis.garmin.com'
export const GARMIN_BACKFILL_MAX_DAYS = 90
/** 한 번의 백필 요청 최대 기간(가민 스펙: 최대 1개월) */
export const GARMIN_BACKFILL_WINDOW_DAYS = 30
/** 요청 간 간격 — 가민 API 한도(분당 100회) 안쪽으로 여유를 둔다 */
const GARMIN_BACKFILL_DELAY_MS = 1200

export type GarminBackfillWindowStatus =
  | 'accepted'
  | 'duplicate'
  | 'permission_denied'
  | 'unauthorized'
  | 'rate_limited'
  | 'bad_request'
  | 'unsupported'
  | 'error'

export type GarminBackfillWindow = {
  summaryType: 'activities' | 'userMetrics'
  summaryStartTimeInSeconds: number
  summaryEndTimeInSeconds: number
  httpStatus: number | null
  status: GarminBackfillWindowStatus
  message: string | null
}

export type GarminBackfillStatus =
  | 'accepted'
  | 'duplicate'
  | 'permission_denied'
  | 'unauthorized'
  | 'rate_limited'
  | 'error'

export type GarminBackfillResult = {
  ok: boolean
  status: GarminBackfillStatus
  acceptedWindows: number
  duplicateWindows: number
  totalWindows: number
  permissionRequired: string | null
  /** 화면에 그대로 보여줄 수 있는 한글 안내 */
  message: string
  windows: GarminBackfillWindow[]
}

export type GarminBackfillScope = 'onestep' | 'crewhub'

export function backfillStatusMessage(status: GarminBackfillStatus): string {
  switch (status) {
    case 'accepted':
      return '과거 90일 가민 기록을 가민 서버에 요청했습니다. 가민이 백그라운드로 전송하며, 보통 수 분~수 시간 안에 도착해 VDOT·훈련 기록에 자동 반영됩니다.'
    case 'duplicate':
      return '이미 같은 기간의 과거 기록을 요청했습니다. 가민이 전송 중이거나 전송을 마친 기간입니다.'
    case 'permission_denied':
      return "가민 계정 권한에 '과거 기록(Historical Data) 내보내기'가 없어 과거 기록을 요청할 수 없습니다. (가민 앱이 현재 Starter Access라 과거 데이터 백필이 지원되지 않습니다. Enterprise 전환 후 다시 연동하면 동작합니다.)"
    case 'unauthorized':
      return '가민 인증이 만료되었습니다. 가민 자동 연동을 해제한 뒤 다시 연결해 주세요.'
    case 'rate_limited':
      return '가민 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.'
    default:
      return '가민 서버 요청에 실패했습니다. 잠시 후 다시 시도해 주세요.'
  }
}

function classifyHttpStatus(status: number, body: string): { status: GarminBackfillWindowStatus; message: string | null } {
  if (status === 202 || status === 200) return { status: 'accepted', message: null }
  if (status === 409) return { status: 'duplicate', message: '이미 요청한 기간입니다.' }
  if (status === 412 || status === 403) {
    let message = body.slice(0, 300)
    try {
      const json = JSON.parse(body) as { errorMessage?: string }
      if (json.errorMessage) message = json.errorMessage
    } catch {
      /* ignore */
    }
    return { status: 'permission_denied', message: message || 'HISTORICAL_DATA_EXPORT permission required' }
  }
  if (status === 401) return { status: 'unauthorized', message: body.slice(0, 200) || null }
  if (status === 429) return { status: 'rate_limited', message: body.slice(0, 200) || null }
  if (status === 404) return { status: 'unsupported', message: body.slice(0, 200) || null }
  if (status === 400) return { status: 'bad_request', message: body.slice(0, 200) || null }
  return { status: 'error', message: `HTTP ${status}: ${body.slice(0, 200)}` }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function requestWindow(input: {
  accessToken: string
  summaryType: 'activities' | 'userMetrics'
  startSeconds: number
  endSeconds: number
}): Promise<GarminBackfillWindow> {
  const url = `${GARMIN_API_BASE}/wellness-api/rest/backfill/${input.summaryType}?summaryStartTimeInSeconds=${input.startSeconds}&summaryEndTimeInSeconds=${input.endSeconds}`
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${input.accessToken}` },
      cache: 'no-store',
    })
    const text = await response.text().catch(() => '')
    const classified = classifyHttpStatus(response.status, text)
    return {
      summaryType: input.summaryType,
      summaryStartTimeInSeconds: input.startSeconds,
      summaryEndTimeInSeconds: input.endSeconds,
      httpStatus: response.status,
      status: classified.status,
      message: classified.message,
    }
  } catch (error) {
    return {
      summaryType: input.summaryType,
      summaryStartTimeInSeconds: input.startSeconds,
      summaryEndTimeInSeconds: input.endSeconds,
      httpStatus: null,
      status: 'error',
      message: error instanceof Error ? error.message : 'network error',
    }
  }
}

/** 최근 days 일을 최대 30일 창으로 나눈다 (최신 창 → 과거 창) */
export function buildBackfillWindows(now: Date = new Date(), days = GARMIN_BACKFILL_MAX_DAYS): Array<{ start: number; end: number }> {
  const endSeconds = Math.floor(now.getTime() / 1000)
  const totalDays = Math.max(1, Math.min(days, GARMIN_BACKFILL_MAX_DAYS))
  const floorSeconds = endSeconds - totalDays * 86400
  const windows: Array<{ start: number; end: number }> = []
  for (let cursor = endSeconds; cursor > floorSeconds; cursor -= GARMIN_BACKFILL_WINDOW_DAYS * 86400) {
    const start = Math.max(floorSeconds, cursor - GARMIN_BACKFILL_WINDOW_DAYS * 86400)
    windows.push({ start, end: cursor })
  }
  return windows
}

/**
 * 과거 활동(activities) 백필을 요청한다 — 최근 90일을 30일 창으로 나눠 순차 요청.
 * 창 하나가 권한 거절(412/403)·인증 만료(401)면 나머지 창은 중단한다(같은 이유로 실패하므로).
 */
export async function requestGarminActivityBackfill(input: {
  accessToken: string
  days?: number
  now?: Date
  /** 가능하면 userMetrics(VO2 Max 등)도 백필 시도 (기본 true, 실패해도 결과에 영향 없음) */
  includeUserMetrics?: boolean
}): Promise<GarminBackfillResult> {
  const days = input.days ?? GARMIN_BACKFILL_MAX_DAYS
  const windows = buildBackfillWindows(input.now ?? new Date(), days)
  const results: GarminBackfillWindow[] = []
  let accepted = 0
  let duplicate = 0
  let stop: GarminBackfillStatus | null = null
  let permissionRequired: string | null = null

  for (let i = 0; i < windows.length; i += 1) {
    const w = windows[i]
    if (i > 0) await sleep(GARMIN_BACKFILL_DELAY_MS)
    const r = await requestWindow({
      accessToken: input.accessToken,
      summaryType: 'activities',
      startSeconds: w.start,
      endSeconds: w.end,
    })
    results.push(r)
    if (r.status === 'accepted') accepted += 1
    else if (r.status === 'duplicate') duplicate += 1
    if (r.status === 'permission_denied' || r.status === 'unauthorized') {
      stop = r.status
      if (r.status === 'permission_denied') permissionRequired = 'HISTORICAL_DATA_EXPORT'
      break
    }
  }

  // userMetrics 백필은 가능할 때만 시도(스펙상 백필 목록에 없어 404/400 이면 unsupported 로 남고 무시)
  if (input.includeUserMetrics !== false && !stop && windows.length > 0) {
    await sleep(GARMIN_BACKFILL_DELAY_MS)
    const w = windows[0]
    results.push(
      await requestWindow({
        accessToken: input.accessToken,
        summaryType: 'userMetrics',
        startSeconds: w.start,
        endSeconds: w.end,
      }),
    )
  }

  let status: GarminBackfillStatus
  if (accepted > 0) status = 'accepted'
  else if (duplicate > 0) status = 'duplicate'
  else if (stop) status = stop
  else {
    const last = results.find((r) => r.summaryType === 'activities') ?? results[results.length - 1]
    if (last?.status === 'rate_limited') status = 'rate_limited'
    else status = 'error'
  }

  return {
    ok: status === 'accepted' || status === 'duplicate',
    status,
    acceptedWindows: accepted,
    duplicateWindows: duplicate,
    totalWindows: windows.length,
    permissionRequired,
    message: backfillStatusMessage(status),
    windows: results,
  }
}

/** 요청 결과를 garmin_backfill_log 에 남긴다 (테이블이 없으면 조용히 무시) */
export async function logGarminBackfill(input: {
  scope: GarminBackfillScope
  memberId: string | null
  garminUserId: string | null
  result: GarminBackfillResult
}): Promise<void> {
  if (input.result.windows.length === 0) return
  try {
    const db = createServiceRoleClient()
    // userMetrics 는 스펙상 백필 목록에 없어 404/400(unsupported/bad_request)이 정상 → 로그에 남기지 않는다
    const windows = input.result.windows.filter(
      (w) =>
        w.summaryType === 'activities' || w.status === 'accepted' || w.status === 'duplicate',
    )
    if (windows.length === 0) return
    const rows = windows.map((w) => ({
      scope: input.scope,
      member_id: input.memberId,
      garmin_user_id: input.garminUserId,
      summary_type: w.summaryType,
      window_start: new Date(w.summaryStartTimeInSeconds * 1000).toISOString(),
      window_end: new Date(w.summaryEndTimeInSeconds * 1000).toISOString(),
      http_status: w.httpStatus,
      status: w.status,
      message: w.message,
    }))
    const { error } = await db.from('garmin_backfill_log').insert(rows)
    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[garmin] backfill log insert failed', error.message)
    }
  } catch (error) {
    console.error('[garmin] backfill log insert failed', error)
  }
}

/** 토큰으로 백필 요청 + 로그 기록까지 한 번에 */
export async function runGarminBackfill(input: {
  accessToken: string
  scope: GarminBackfillScope
  memberId: string | null
  garminUserId: string | null
  days?: number
}): Promise<GarminBackfillResult> {
  const result = await requestGarminActivityBackfill({
    accessToken: input.accessToken,
    days: input.days,
  })
  await logGarminBackfill({
    scope: input.scope,
    memberId: input.memberId,
    garminUserId: input.garminUserId,
    result,
  })
  return result
}
