import {
  getLessonCompletionMemberInsight,
  type LessonCompletionMemberInsightResult,
} from '@/lib/actions/member-body-records'
import {
  getMemberSessionPackagesForLessonPicker,
  type LessonSessionPackageOption,
} from '@/lib/actions/sessions'

const CACHE_TTL_MS = 3 * 60 * 1000
// 콜드 스타트·혼잡 시 4초는 너무 짧아 정상 응답도 '수업권 확인 필요'로 바뀌었다.
// 모달은 이미 낙관적으로 열리므로 응답 대기 여유를 둔다.
export const LESSON_MODAL_FETCH_TIMEOUT_MS = 12_000
// 일시적인 네트워크/서버 오류는 사용자가 다시 누르지 않아도 한 번 자동 재시도한다.
const LESSON_MODAL_AUTO_RETRY_DELAY_MS = 800
const LESSON_MODAL_AUTO_RETRY_COUNT = 1

type CacheEntry<T> = { at: number; data: T }

const insightCache = new Map<string, CacheEntry<LessonCompletionMemberInsightResult>>()
const insightInflight = new Map<string, Promise<LessonCompletionMemberInsightResult>>()
const packageCache = new Map<string, CacheEntry<LessonSessionPackageOption[]>>()
const packageInflight = new Map<string, Promise<LessonSessionPackageOption[]>>()

function insightKey(memberId: string, lessonDate: string) {
  return `${memberId}:${lessonDate}`
}

function isFresh<T>(entry: CacheEntry<T> | undefined): entry is CacheEntry<T> {
  return Boolean(entry && Date.now() - entry.at < CACHE_TTL_MS)
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

export function withLessonModalTimeout<T>(
  promise: Promise<T>,
  ms = LESSON_MODAL_FETCH_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('요청 시간이 초과되었습니다.'))
    }, ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function withAutoRetry<T>(task: () => Promise<T>): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= LESSON_MODAL_AUTO_RETRY_COUNT; attempt += 1) {
    try {
      return await withLessonModalTimeout(task())
    } catch (error) {
      lastError = error
      if (attempt < LESSON_MODAL_AUTO_RETRY_COUNT) {
        await wait(LESSON_MODAL_AUTO_RETRY_DELAY_MS)
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('요청 시간이 초과되었습니다.')
}

export function peekLessonCompletionInsight(
  memberId: string,
  lessonDate: string,
): LessonCompletionMemberInsightResult | null {
  const entry = insightCache.get(insightKey(memberId, lessonDate))
  return isFresh(entry) ? entry.data : null
}

export function rememberLessonCompletionInsight(
  memberId: string,
  lessonDate: string,
  data: LessonCompletionMemberInsightResult,
) {
  insightCache.set(insightKey(memberId, lessonDate), { at: Date.now(), data })
}

export function invalidateLessonCompletionInsight(memberId: string, lessonDate: string) {
  insightCache.delete(insightKey(memberId, lessonDate))
}

export function loadLessonCompletionInsight(
  memberId: string,
  lessonDate: string,
  options?: { force?: boolean },
): Promise<LessonCompletionMemberInsightResult> {
  const key = insightKey(memberId, lessonDate)
  if (!options?.force) {
    const cached = peekLessonCompletionInsight(memberId, lessonDate)
    if (cached) return Promise.resolve(cached)
    const inflight = insightInflight.get(key)
    if (inflight) return withLessonModalTimeout(inflight)
  }

  const request = withAutoRetry(async () => {
    const data = await getLessonCompletionMemberInsight(memberId, lessonDate)
    if (!data.error) rememberLessonCompletionInsight(memberId, lessonDate, data)
    return data
  }).finally(() => {
    // 새 요청(force 재시도)이 같은 키를 덮어쓴 경우 이전 요청은 정리하지 않는다.
    if (insightInflight.get(key) === request) insightInflight.delete(key)
  })
  insightInflight.set(key, request)
  return request
}

export function prefetchLessonCompletionInsight(memberId: string, lessonDate: string) {
  if (!memberId || !lessonDate) return
  void loadLessonCompletionInsight(memberId, lessonDate).catch(() => {})
}

export function peekMemberSessionPackages(
  memberId: string,
): LessonSessionPackageOption[] | null {
  const entry = packageCache.get(memberId)
  return isFresh(entry) ? entry.data : null
}

export function loadMemberSessionPackages(
  memberId: string,
  options?: { force?: boolean },
): Promise<LessonSessionPackageOption[]> {
  const id = memberId.trim()
  if (!id) return Promise.resolve([])
  if (!options?.force) {
    const cached = peekMemberSessionPackages(id)
    if (cached) return Promise.resolve(cached)
    const inflight = packageInflight.get(id)
    if (inflight) return withLessonModalTimeout(inflight)
  }

  const request = withAutoRetry(async () => {
    const data = await getMemberSessionPackagesForLessonPicker(id)
    packageCache.set(id, { at: Date.now(), data })
    return data
  }).finally(() => {
    if (packageInflight.get(id) === request) packageInflight.delete(id)
  })
  packageInflight.set(id, request)
  return request
}

export function prefetchMemberSessionPackages(memberId: string) {
  if (!memberId.trim()) return
  void loadMemberSessionPackages(memberId).catch(() => {})
}

export function prefetchLessonModalData(memberId: string, lessonDate?: string) {
  prefetchMemberSessionPackages(memberId)
  if (lessonDate) prefetchLessonCompletionInsight(memberId, lessonDate)
}
