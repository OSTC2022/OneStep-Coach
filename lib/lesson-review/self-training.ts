/**
 * 자율 훈련 자동 구성 (규칙 기반, 외부 AI 없음)
 *
 * 고려 요소: 회원 수준 · 최근 훈련량 · 당일 레슨 강도 · 다음 레슨 예약일 · 통증/피로 등록
 * 안전 원칙:
 *  - 통증/피로 등록 → 훈련 대신 휴식 + 지도자 상담 안내
 *  - 수준을 모르면 걷기·휴식·가벼운 조깅만
 *  - 고강도 레슨 직후에는 추가 고강도 훈련 없음 (다음 날은 회복 위주)
 */
import type {
  FocusKey,
  FocusPointContent,
  LessonIntensity,
  MemberLevel,
  RecoveryGuide,
  SelfTrainingItem,
  SelfTrainingPlan,
} from './types'

export type SelfTrainingInput = {
  level: MemberLevel | null
  lessonIntensity: LessonIntensity
  focusKeys: FocusKey[]
  focusCatalog: Record<FocusKey, FocusPointContent>
  /** 오늘 레슨 → 다음 레슨까지 남은 일수 (예약 없으면 null) */
  daysToNextLesson: number | null
  /** 최근 2주 평균 주간 거리(km). 기록 없으면 null */
  recentWeeklyKm: number | null
  /** 최근 6일 안에 끝난 '높음' 강도 레슨 수 (오늘 제외) */
  recentHighIntensityCount: number
  /** 최근 등록된 통증/피로 */
  restSignal: 'pain' | 'tired' | null
  /** 회원 정보에 부상 이력이 있는지 */
  hasInjuryHistory: boolean
}

const MAX_SESSIONS_BY_LEVEL: Record<MemberLevel, number> = { 1: 1, 2: 2, 3: 2, 4: 3, 5: 3 }

const EASY_RUN_MIN: Record<MemberLevel, number> = { 1: 20, 2: 25, 3: 35, 4: 45, 5: 60 }

const UNKNOWN_NEXT_LESSON_ASSUMED_DAYS = 4

function item(
  id: string,
  label: string,
  detail: string,
  intensity: SelfTrainingItem['intensity'],
  durationMin?: number,
  optional?: boolean,
): SelfTrainingItem {
  return { id, label, detail, intensity, ...(durationMin ? { durationMin } : {}), ...(optional ? { optional: true } : {}) }
}

/** 통증/피로 등록 시 — 훈련 대신 휴식과 상담 */
export function buildRestPlan(signal: 'pain' | 'tired'): SelfTrainingPlan {
  const pain = signal === 'pain'
  return {
    mode: 'rest',
    notes: [
      pain
        ? '통증이 있다고 등록하셔서 오늘은 훈련 대신 휴식을 안내드립니다.'
        : '피로가 많다고 등록하셔서 오늘은 훈련 대신 휴식을 안내드립니다.',
      '통증이 이어지거나 심해지면 무리하지 말고 지도자와 먼저 상담해 주세요.',
    ],
    items: [
      item('rest-1', '완전 휴식', '달리기·근력 운동은 쉬고 몸을 충분히 쉬게 해 주세요.', 'rest'),
      item('rest-2', '지도자 상담', '통증 부위와 느낌(언제부터, 어떤 동작에서)을 정리해 다음 레슨 전에 지도자에게 알려 주세요.', 'rest'),
      item('rest-3', '가벼운 걷기 (통증 없을 때만)', '통증이 없는 범위에서 15~20분 천천히 걸어도 좋습니다.', 'low', 20, true),
    ],
  }
}

/** 수준 정보가 없을 때 — 보수적 기본 가이드 */
export function buildConservativePlan(reason: string): SelfTrainingPlan {
  return {
    mode: 'conservative',
    notes: [
      reason,
      '무리한 훈련은 안내하지 않고 걷기·휴식·가벼운 조깅 위주로 구성했습니다.',
    ],
    items: [
      item('base-walk', '가볍게 걷기', '편한 속도로 20~30분 걸으며 몸을 풀어 주세요.', 'low', 25),
      item('base-jog', '가벼운 조깅 (선택)', '숨이 차지 않는 속도로 5~10분 달리고, 힘들면 걷기로 바꿉니다.', 'low', 10, true),
      item('base-mobility', '스트레칭·가동성', '종아리·허벅지·엉덩이를 10분 정도 천천히 풀어 주세요.', 'low', 10),
    ],
  }
}

export function buildSelfTraining(input: SelfTrainingInput): SelfTrainingPlan {
  if (input.restSignal) return buildRestPlan(input.restSignal)

  if (input.level == null) {
    return buildConservativePlan('훈련 수준 정보가 아직 없어 기본 가이드로 안내합니다.')
  }

  const level = input.level
  const notes: string[] = []
  const items: SelfTrainingItem[] = []

  const days =
    input.daysToNextLesson == null ? UNKNOWN_NEXT_LESSON_ASSUMED_DAYS : Math.max(0, input.daysToNextLesson)
  if (input.daysToNextLesson == null) {
    notes.push('다음 레슨 예약이 확인되지 않아 4일 뒤를 기준으로 구성했습니다.')
  } else if (days <= 1) {
    notes.push('다음 레슨이 가까워 회복 위주로 구성했습니다.')
  }

  const lessonIsHigh = input.lessonIntensity === 'high'
  if (lessonIsHigh) {
    notes.push('오늘 레슨 강도가 높아 추가 고강도 훈련은 제외하고 회복을 우선했습니다.')
  }
  const tooManyHigh = input.recentHighIntensityCount >= 2
  if (tooManyHigh) {
    notes.push('최근 고강도 레슨이 많아 자율 훈련 횟수를 줄였습니다.')
  }
  if (input.hasInjuryHistory) {
    notes.push('부상 이력이 있어 통증이 느껴지면 즉시 중단하고 지도자와 상담해 주세요.')
  }

  // 1) 가능한 자율 훈련 횟수
  let sessions = Math.min(MAX_SESSIONS_BY_LEVEL[level], Math.floor(days / 2))
  if (days <= 1) sessions = 0
  if (lessonIsHigh) sessions = Math.min(sessions, Math.max(0, Math.floor((days - 1) / 2)))
  if (tooManyHigh) sessions = Math.min(sessions, 1)

  // 최근 훈련량이 매우 적은 입문/초급은 시간을 줄인다.
  const lowVolume =
    input.recentWeeklyKm != null && level <= 2 && input.recentWeeklyKm < 5
  const scale = lowVolume ? 0.75 : 1
  if (lowVolume) notes.push('최근 훈련량이 적어 시간을 줄여 안내합니다.')
  const minutes = (value: number) => Math.max(10, Math.round((value * scale) / 5) * 5)

  // 2) 회복 우선 (자율 훈련 0회)
  if (sessions === 0) {
    items.push(
      item('rec-1', '가벼운 걷기 또는 휴식', '피로가 남지 않도록 20분 정도 천천히 걷거나 쉬어 주세요.', 'low', 20),
      item('rec-2', '스트레칭·폼롤링', '종아리·허벅지·엉덩이를 10분 정도 풀어 주세요.', 'low', 10),
    )
    return { mode: 'normal', notes, items }
  }

  // 3) 기본 유산소(Easy)
  const easyMin = minutes(EASY_RUN_MIN[level])
  items.push(
    level === 1
      ? item('aer-1', '걷기-조깅 반복', `1분 조깅 + 2분 걷기를 반복해 총 ${easyMin}분 움직이세요.`, 'low', easyMin)
      : item('aer-1', 'Easy Run', `대화가 가능한 속도로 ${easyMin}분 달리세요.`, 'low', easyMin),
  )

  // 4) 오늘 지도 포인트 드릴 (최대 2개)
  const drillKeys = input.focusKeys.slice(0, 2)
  drillKeys.forEach((key, index) => {
    const focus = input.focusCatalog[key]
    if (!focus) return
    items.push(
      item(
        `drill-${key}`,
        `${focus.label} 드릴 — ${focus.drill.label}`,
        focus.drill.detail,
        'low',
        focus.drill.durationMin,
        index > 0,
      ),
    )
  })

  // 5) 근력/가동성
  if (sessions >= 2) {
    items.push(
      level <= 2
        ? item('str-1', '가동성 · 기본 근력', '스쿼트 10회, 브릿지 10회, 플랭크 20초를 2세트 하세요.', 'low', 10)
        : item('str-1', '코어·하체 보강', '스쿼트 12회, 런지 좌우 8회, 플랭크 30초, 힙 브릿지 12회를 2~3세트 하세요.', 'medium', 15),
    )
  }

  // 6) 선택적 품질 훈련 (중급 이상, 여유 있을 때만)
  const allowQuality =
    !lessonIsHigh && !tooManyHigh && sessions >= 2 && days >= 4 && level >= 3
  if (allowQuality) {
    if (level === 3) {
      items.push(
        item('qual-1', '편한 러닝 중 가벼운 속도 변화', 'Easy Run 중 중간에 1분씩 조금 빠르게 3회, 사이는 충분히 편하게 달리세요.', 'medium', 10, true),
      )
    } else {
      items.push(
        item('qual-1', '스트라이드(짧은 가속)', '평지에서 100m를 80% 정도로 가볍게 가속하고 충분히 걸어 회복하는 동작을 6회 하세요.', 'medium', 10, true),
      )
    }
  }

  // 7) 고강도는 상급·선수 + 아주 안전한 조건에서만, 선택 항목으로
  const allowHigh =
    level >= 4 &&
    !lessonIsHigh &&
    !tooManyHigh &&
    input.lessonIntensity === 'low' &&
    days >= 5 &&
    input.recentWeeklyKm != null &&
    input.recentWeeklyKm >= (level === 5 ? 50 : 30)
  if (allowHigh) {
    items.push(
      item('high-1', '짧은 반복 달리기 (선택)', '400m를 편하지 않은 속도로 4~5회, 사이 2분 걷기/조깅으로 회복하세요. 컨디션이 좋을 때만 하세요.', 'high', 25, true),
    )
  }

  return { mode: 'normal', notes, items: items.slice(0, 6) }
}

/** 회복·휴식 가이드 */
export function buildRecoveryGuide(input: {
  lessonIntensity: LessonIntensity
  daysToNextLesson: number | null
  restSignal: 'pain' | 'tired' | null
}): RecoveryGuide {
  const items: string[] = []
  if (input.restSignal) {
    items.push('오늘은 충분히 쉬고 물을 자주 마셔 주세요.')
    items.push('통증이나 피로가 계속되면 지도자와 상담한 뒤 훈련을 이어가세요.')
  }
  items.push('운동 후 종아리·허벅지·엉덩이를 천천히 스트레칭하세요.')
  items.push('수분과 탄수화물·단백질을 함께 섭취하세요.')
  items.push('오늘 밤은 7시간 이상 충분히 주무세요.')
  if (input.lessonIntensity === 'high') {
    items.unshift('오늘 강도가 높았으니 다음 날은 가벼운 걷기나 휴식으로 몸을 회복해 주세요.')
  }
  if (input.daysToNextLesson != null && input.daysToNextLesson <= 1) {
    items.push('다음 레슨이 가까우니 새로운 운동은 하지 말고 컨디션을 관리하세요.')
  }
  return {
    title: input.lessonIntensity === 'high' ? '회복 우선 가이드' : '회복 및 휴식 가이드',
    items,
  }
}
