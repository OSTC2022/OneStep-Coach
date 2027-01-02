/**
 * 원스텝 맞춤 훈련 스케줄 생성기 — 한국어 고정 문구 모음 (한국어 전용 · i18n 없음)
 *
 *  · 크루원(CrewOne)의 KO/EN i18n 문구 중 한국어 원문만 그대로 옮겨 왔다.
 *  · 순수 모듈(React·DOM·서버 의존 0) — 서버·클라이언트·단위 테스트가 함께 쓴다.
 */

export const PLANNER_PLAN_BASIS_LINE = '원스텝 현장 커리큘럼 + VDOT 주기화 기반'

export const PLANNER_SAFETY_COPY = {
  title: '러닝 경력 · 부상 이력',
  experienceLabel: '러닝 경력 (선택)',
  experienceBeginner: '입문 · 6개월 미만',
  experienceIntermediate: '중급 · 6개월~2년',
  experienceExperienced: '경험자 · 2년 이상',
  injuryLabel: '최근 부상 상태 (선택)',
  injuryNone: '없음',
  injuryMinor: '가벼운 통증 · 주의',
  injuryRecovering: '부상 회복 중',
  badgeExperience: '러닝 경력 {label}',
  badgeInjury: '부상 상태 {label}',
  recoveringHighRisk:
    '부상 회복 중에는 강화·집중 강도를 쓸 수 없어요. 고위험 조합이라 주간 볼륨과 포인트 훈련을 보수적 상한(0.85×)으로 낮춰 계산합니다. 통증이 남아 있으면 전문가·병원 확인 후 시작하세요.',
  recoveringVolumeCap:
    '부상 회복 중이에요. 주간 볼륨과 포인트 훈련을 보수적 상한(0.85×)으로 조정해 계산합니다. 통증이 2주 이상 이어지면 병원·전문가 확인을 권해요.',
  minorHighIntensity:
    '가벼운 통증이 있는 상태에서 강화·집중 강도는 부상 위험이 커요. 볼륨 상승 폭을 한 단계 낮추거나 안정·표준 강도를 권장해요.',
  beginnerOverload: '입문자(6개월 미만)에게 집중 강도는 과부하 위험이 커요. 안정 또는 표준 강도를 권장해요.',
  shortPlanNotice:
    '1~2개월 단기 플랜은 이미 러닝 베이스가 있는 분 기준이에요. 처음 시작하거나 부상이 있다면 기간을 늘리거나 보수적으로 설정해 주세요.',
  shortPlanBeginnerWarn:
    '입문(6개월 미만) + 1~2개월 단기 플랜은 과부하 위험이 커요. 기간을 늘리거나 보수적 강도로 설정해 주세요.',
} as const

export const PLANNER_VALIDATE_COPY = {
  errGoalDistance: '목표 종목을 선택해 주세요.',
  goalTimePrefix: '목표 기록: {msg}',
  errCurrentDistance: '현재 기록을 입력하려면 종목도 함께 선택해 주세요.',
  currentTimePrefix: '현재 기록: {msg}',
  errHeight: '키는 120~220cm 사이로 입력해 주세요.',
  errWeight: '체중은 30~200kg 사이로 입력해 주세요.',
  errWeightTier: '체중 기준 수준을 선택해 주세요.',
  errStrengthLevel: '근력 상태를 선택해 주세요.',
  errMuscleCondition: '근육·부상 상태를 선택해 주세요.',
  errDaysPerWeek: '주당 훈련 일수는 3~6일로 선택해 주세요.',
  errDuration: '훈련 기간을 선택해 주세요.',
  errStartDate: '시작일을 확인해 주세요.',
  errWeeksRange: '훈련 주수는 {min}~{max}주 사이로 선택해 주세요.',
  errAge: '나이는 10~90세 사이로 입력해 주세요.',
  errBodyFat: '체지방률은 3~60% 사이로 입력해 주세요.',
  errMaxHr: '최대심박수는 140~210 사이로 입력해 주세요.',
  errWeeklyKm: '현재 주간 마일리지는 5~250km 사이로 입력해 주세요.',
  errIntensityMode: '훈련 강도를 안정 · 표준 · 강화 · 집중 중에서 선택해 주세요.',
  errRunningExperience: '러닝 경력은 입문 · 중급 · 경험자 중에서 선택해 주세요.',
  errInjuryStatus: '최근 부상 상태는 없음 · 가벼운 통증 · 부상 회복 중 중에서 선택해 주세요.',
} as const

export const PLANNER_INTENSITY_COPY = {
  title: '훈련 강도 · 양',
  conservative: '안정',
  balanced: '표준',
  aggressive: '강화',
  veryAggressive: '집중',
  conservativeHint: '주간 볼륨 0.85× · 포인트 훈련 0.85× — 완주와 부상 방지 우선',
  balancedHint: '주간 볼륨 1.00× · 포인트 훈련 1.00× — 기본 균형 프로그램',
  aggressiveHint: '주간 볼륨 1.12× · 포인트 훈련 1.10× — 기록 단축 중심',
  veryAggressiveHint: '주간 볼륨 1.25× · 포인트 훈련 1.20× — 고강도 비중↑',
  veryAggressiveWarning:
    '집중 강도는 주간 볼륨 1.25배 · 포인트 훈련 1.20배로 부상 위험이 높아요. 통증·피로가 쌓이면 한 단계 낮추고 수면·영양·회복을 충분히 챙기세요.',
  volumeLine: '주간 {weekly}× · 포인트 {point}×',
  modeBadge: '강도 {label}',
} as const

/** "{name}" 자리 표시자 치환 — i18n formatMessage 대체 (한국어 전용) */
export function fillPlannerTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => (key in vars ? String(vars[key]) : `{${key}}`))
}
