export type NutritionChatRole = 'user' | 'assistant'

export type NutritionChatMessage = {
  role: NutritionChatRole
  content: string
}

export type NutritionDietMode = 'maintain' | 'realistic' | 'fast'
export type NutritionCoachDietMode = 'fast_loss' | 'realistic_loss' | 'maintain'
export type NutritionActivityLevel = 'light' | 'moderate' | 'high'

export type NutritionChatProfile = {
  heightCm: number | null
  weightKg: number
  targetWeightKg: number | null
  bmi: number | null
  intensity: string
  intensityLabel: string
  trainingIntensity: string
  diet: boolean
  dietMode: NutritionDietMode
  dietModeLabel: string
  runTime: string
  runTimeLabel: string
  meals: string
  mealsLabel: string
  dailyTargetKcal: number
  carbTargetMinG: number
  carbTargetMaxG: number
  proteinMinG: number
  proteinMaxG: number
}

export type NutritionCoachProfile = {
  heightCm: number | null
  weightKg: number
  targetWeightKg: number | null
  dietMode: NutritionCoachDietMode
  activityLevel: NutritionActivityLevel
  targetKcal: number
  targetCarbMin: number
  targetCarbMax: number
  targetProteinMin: number
  targetProteinMax: number
}

export type NutritionLoggedFood = {
  food_summary: string
  carbs_g: number
  protein_g: number
  kcal: number
}

export type NutritionMemoryLog = NutritionLoggedFood & {
  eaten_date: string
}

export type NutritionMemoryState = {
  logs: NutritionMemoryLog[]
  habits: string
}

export type NutritionMemoryUpdate = {
  logged_food: NutritionLoggedFood | null
  habits_update: string | null
}

export type NutritionTodayItem = {
  id: string
  mealName: string
  kcal: number
  carbG: number
  proteinG: number
  fatG: number
}

export type NutritionTodaySummary = {
  consumedKcal: number
  consumedCarbG: number
  consumedProteinG: number
  consumedFatG: number
  targetKcal: number
  targetCarbMin: number
  targetCarbMax: number
  targetProteinMin: number
  targetProteinMax: number
  remainKcal: number
  remainCarbMin: number
  remainCarbMax: number
  remainProteinMin: number
  itemCount: number
}

export type NutritionLogDraft = {
  name: string
  kcal: number
  carb_g: number
  protein_g: number
  fat_g: number
}

export const NUTRITION_MEMORY_MARKER = '---MEMORY_JSON---'
export const NUTRITION_LOG_PATTERN = /<!--NUTRITION_LOG:([\s\S]*?)-->/

const FOOD_HINTS: Array<{ pattern: RegExp; name: string; carb: number; protein: number; fat: number; kcal: number }> = [
  { pattern: /햇반|밥\s*1|공기|쌀밥/, name: '밥 1공기', carb: 68, protein: 5, fat: 1, kcal: 300 },
  { pattern: /바나나/, name: '바나나 1개', carb: 25, protein: 1, fat: 0, kcal: 100 },
  { pattern: /식빵|토스트/, name: '식빵 1장', carb: 15, protein: 3, fat: 1, kcal: 80 },
  { pattern: /고구마/, name: '고구마 1개', carb: 30, protein: 2, fat: 0, kcal: 130 },
  { pattern: /라면/, name: '라면 1개', carb: 80, protein: 10, fat: 16, kcal: 500 },
  { pattern: /닭가슴살|닭가슴/, name: '닭가슴살 100g', carb: 0, protein: 23, fat: 1, kcal: 110 },
  { pattern: /흰자/, name: '계란 흰자 1개', carb: 0, protein: 3.5, fat: 0, kcal: 17 },
  { pattern: /계란|달걀/, name: '계란 1개', carb: 1, protein: 6, fat: 5, kcal: 70 },
  { pattern: /아메리카노/, name: '아메리카노 1잔', carb: 0, protein: 0, fat: 0, kcal: 10 },
  { pattern: /우유/, name: '우유 200ml', carb: 10, protein: 6, fat: 7, kcal: 130 },
  { pattern: /김밥/, name: '김밥 1줄', carb: 70, protein: 12, fat: 8, kcal: 400 },
  { pattern: /사과/, name: '사과 1개', carb: 25, protein: 0, fat: 0, kcal: 100 },
  { pattern: /피자/, name: '피자 1조각', carb: 36, protein: 12, fat: 12, kcal: 280 },
  { pattern: /치킨/, name: '치킨', carb: 20, protein: 28, fat: 22, kcal: 400 },
]

const VAGUE_FOOD = /피자|치킨|햄버거|파스타|초밥|족발|보쌈|떡볶이|고기|샐러드/

export function kstTodayKey(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function kstDateDaysAgo(days: number, now = new Date()): string {
  const today = kstTodayKey(now)
  const [year, month, day] = today.split('-').map(Number)
  const utc = Date.UTC(year, month - 1, day) - days * 24 * 60 * 60 * 1000
  return new Date(utc).toISOString().slice(0, 10)
}

function roundMacro(value: unknown): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return 0
  return Math.round(parsed * 10) / 10
}

export function emptyNutritionMemory(): NutritionMemoryState {
  return { logs: [], habits: '' }
}

export function sanitizeNutritionMemory(input: unknown): NutritionMemoryState {
  if (!input || typeof input !== 'object') return emptyNutritionMemory()
  const raw = input as { logs?: unknown; habits?: unknown }
  const cutoff = kstDateDaysAgo(6)
  const logs = Array.isArray(raw.logs)
    ? raw.logs.flatMap((item) => {
        if (!item || typeof item !== 'object') return []
        const row = item as Record<string, unknown>
        const foodSummary = String(row.food_summary ?? '').trim().slice(0, 120)
        const eatenDate = String(row.eaten_date ?? '').slice(0, 10)
        if (!foodSummary || !/^\d{4}-\d{2}-\d{2}$/.test(eatenDate) || eatenDate < cutoff) return []
        return [
          {
            eaten_date: eatenDate,
            food_summary: foodSummary,
            carbs_g: roundMacro(row.carbs_g),
            protein_g: roundMacro(row.protein_g),
            kcal: roundMacro(row.kcal),
          },
        ]
      })
    : []

  return {
    logs: logs.slice(-40),
    habits: String(raw.habits ?? '').trim().slice(0, 800),
  }
}

export function todayNutritionTotals(memory: NutritionMemoryState, today = kstTodayKey()) {
  return memory.logs
    .filter((log) => log.eaten_date === today)
    .reduce(
      (sum, log) => ({
        carbs_g: sum.carbs_g + log.carbs_g,
        protein_g: sum.protein_g + log.protein_g,
        kcal: sum.kcal + log.kcal,
      }),
      { carbs_g: 0, protein_g: 0, kcal: 0 },
    )
}

export function applyNutritionMemoryUpdate(
  memory: NutritionMemoryState,
  update: NutritionMemoryUpdate | null,
  today = kstTodayKey(),
): NutritionMemoryState {
  const next = sanitizeNutritionMemory(memory)
  if (update?.logged_food) {
    next.logs.push({
      eaten_date: today,
      food_summary: update.logged_food.food_summary,
      carbs_g: update.logged_food.carbs_g,
      protein_g: update.logged_food.protein_g,
      kcal: update.logged_food.kcal,
    })
  }
  if (update?.habits_update) {
    next.habits = update.habits_update
  }
  return sanitizeNutritionMemory(next)
}

export function cleanNutritionCoachReply(text: string): string {
  return text
    .replace(NUTRITION_LOG_PATTERN, '')
    .replace(new RegExp(`${NUTRITION_MEMORY_MARKER}[\\s\\S]*$`), '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function looksLikeFoodIntake(message: string): boolean {
  const text = message.trim()
  if (!text) return false
  if (/추천|평가|얼마나|뭐 먹|메뉴|배달/.test(text) && !/먹었|마셨|섭취/.test(text)) return false
  if (/아메리카노|커피|라떼/.test(text) && !/추천/.test(text)) return true
  if (/먹었|마셨|섭취했|마심/.test(text)) return true
  return /(\d+(?:\.\d+)?)\s*(g|그램|개|조각|공기|잔|컵|인분)/i.test(text)
}

export function hasConfirmedFoodQuantity(message: string): boolean {
  const text = message.trim()
  if (/아메리카노|커피/.test(text) && !/추천/.test(text)) return true
  return /(\d+(?:\.\d+)?)\s*(g|그램|개|조각|공기|줄|장|잔|컵|인분)/i.test(text)
}

function labeledFood(name: string, quantity: RegExpMatchArray | null): string {
  if (!quantity) return name
  const base = name.replace(/\s+\d+(?:\.\d+)?\s*(g|그램|ml|조각|개|공기|줄|장|잔|컵)$/i, '').trim()
  return `${base || name} ${quantity[1]}${quantity[2]}`
}

function topicParticle(label: string): '은' | '는' {
  const last = label.trim().slice(-1)
  if (!last || /[0-9A-Za-z]/.test(last)) return '은'
  const code = last.charCodeAt(0)
  if (code < 0xac00 || code > 0xd7a3) return '는'
  return (code - 0xac00) % 28 === 0 ? '는' : '은'
}

export function parseNutritionLogJson(raw: string): NutritionLogDraft[] {
  const tagged = parseNutritionLogTag(raw)
  if (tagged.length > 0) return tagged
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  return parseNutritionLogTag(`<!--NUTRITION_LOG:${raw.slice(start, end + 1)}-->`)
}

export function sanitizeNutritionTodayItems(input: unknown): NutritionTodayItem[] {
  if (!Array.isArray(input)) return []
  return input.slice(0, 40).flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    const mealName = String(row.mealName ?? row.name ?? '').trim().slice(0, 120)
    if (!mealName) return []
    const id = String(row.id ?? `guest-${index}`).trim() || `guest-${index}`
    return [
      {
        id,
        mealName,
        kcal: Math.round(roundMacro(row.kcal)),
        carbG: roundMacro(row.carbG ?? row.carb_g),
        proteinG: roundMacro(row.proteinG ?? row.protein_g),
        fatG: roundMacro(row.fatG ?? row.fat_g),
      },
    ]
  })
}

export function parseNutritionLogTag(raw: string): NutritionLogDraft[] {
  const match = raw.match(NUTRITION_LOG_PATTERN)
  if (!match?.[1]) return []
  try {
    const parsed = JSON.parse(match[1]) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const row = item as Record<string, unknown>
      const name = String(row.name ?? row.meal_name ?? '').trim().slice(0, 120)
      if (!name) return []
      return [
        {
          name,
          kcal: Math.round(roundMacro(row.kcal)),
          carb_g: roundMacro(row.carb_g ?? row.carbs_g),
          protein_g: roundMacro(row.protein_g),
          fat_g: roundMacro(row.fat_g),
        },
      ]
    })
  } catch {
    return []
  }
}

export function buildTodaySummary(
  profile: NutritionCoachProfile,
  items: Array<{ kcal: number; carbG: number; proteinG: number; fatG: number }>,
): NutritionTodaySummary {
  const consumed = items.reduce(
    (sum, item) => ({
      kcal: sum.kcal + item.kcal,
      carbG: sum.carbG + item.carbG,
      proteinG: sum.proteinG + item.proteinG,
      fatG: sum.fatG + item.fatG,
    }),
    { kcal: 0, carbG: 0, proteinG: 0, fatG: 0 },
  )
  const consumedKcal = Math.round(consumed.kcal)
  const consumedCarbG = Math.round(consumed.carbG * 10) / 10
  const consumedProteinG = Math.round(consumed.proteinG * 10) / 10
  const consumedFatG = Math.round(consumed.fatG * 10) / 10

  return {
    consumedKcal,
    consumedCarbG,
    consumedProteinG,
    consumedFatG,
    targetKcal: profile.targetKcal,
    targetCarbMin: profile.targetCarbMin,
    targetCarbMax: profile.targetCarbMax,
    targetProteinMin: profile.targetProteinMin,
    targetProteinMax: profile.targetProteinMax,
    remainKcal: profile.targetKcal - consumedKcal,
    remainCarbMin: Math.max(0, profile.targetCarbMin - consumedCarbG),
    remainCarbMax: Math.max(0, profile.targetCarbMax - consumedCarbG),
    remainProteinMin: Math.max(0, profile.targetProteinMin - consumedProteinG),
    itemCount: items.length,
  }
}

export function formatTodaySummaryLine(summary: NutritionTodaySummary): string {
  const kcal = summary.consumedKcal.toLocaleString('ko-KR')
  const target = summary.targetKcal.toLocaleString('ko-KR')
  return `오늘 섭취 ${kcal} / ${target} kcal · 탄 ${summary.consumedCarbG}g (남음 ${summary.remainCarbMin}~${summary.remainCarbMax}g) · 단 ${summary.consumedProteinG}g (남은 최소 ${summary.remainProteinMin}g)`
}

function dietModeLabel(mode: NutritionCoachDietMode): string {
  if (mode === 'fast_loss') return '빠른 감량'
  if (mode === 'realistic_loss') return '현실 감량'
  return '유지/체력'
}

function activityLabel(level: NutritionActivityLevel): string {
  if (level === 'high') return '고강도'
  if (level === 'moderate') return '보통'
  return '가벼움'
}

export function buildNutritionCoachSystemPrompt(
  profile: NutritionCoachProfile,
  context: {
    todayItems: NutritionTodayItem[]
    recentLogs: Array<{ logDate: string; mealName: string; carbG: number; proteinG: number; kcal: number }>
    summary: NutritionTodaySummary
    todayRun: {
      distanceKm: number
      durationMinutes: number | null
      durationLabel: string | null
      paceLabel: string | null
      trainingType: string
      avgHeartRate: number | null
      maxHeartRate: number | null
      calories: number | null
      metabolism: string
      weekDistanceKm: number
      consecutiveTrainingDays: number
      highIntensityCount: number
      vo2max: number | null
      sleepHours: number | null
      sleepScore: number | null
      restingHr: number | null
      bodyBattery: number | null
      stress: number | null
      conditionMemo: string | null
      recoveryCarbG: number | null
      recoveryProteinG: number | null
    }
  },
): string {
  const measured = (value: string | number | null | undefined, suffix = '') =>
    value == null || value === '' ? '미측정' : `${value}${suffix}`
  const todayItems =
    context.todayItems.length > 0
      ? context.todayItems
          .map(
            (item) =>
              `${item.mealName} · ${item.kcal}kcal · 탄수 ${item.carbG}g · 단백질 ${item.proteinG}g · 지방 ${item.fatG}g`,
          )
          .join(' / ')
      : '없음'
  const recent =
    context.recentLogs.length > 0
      ? context.recentLogs
          .map(
            (item) =>
              `${item.logDate} ${item.mealName} · 탄수 ${item.carbG}g · 단백질 ${item.proteinG}g · ${item.kcal}kcal`,
          )
          .join('\n')
      : '최근 3일 기록이 없습니다.'
  const run = context.todayRun
  const burn = run.calories ?? 0
  const realisticAllowance =
    profile.dietMode === 'realistic_loss' &&
    burn > 0 &&
    (run.trainingType === '인터벌' || run.distanceKm >= 10)
      ? Math.round(burn * 0.22)
      : 0
  const maintainAllowance = profile.dietMode === 'maintain' && burn > 0 ? burn : 0
  const menuRemainKcal =
    profile.dietMode === 'maintain'
      ? context.summary.remainKcal + maintainAllowance
      : context.summary.remainKcal
  const deficitRule =
    profile.dietMode === 'fast_loss'
      ? '빠른 감량: 가민으로 칼로리를 소모했어도 목표 섭취 칼로리를 절대 늘리지 마라(+0kcal). 소모 칼로리는 체지방 감량 부스터로 남긴다. 회복이 필요하면 정해진 목표 한도 안에서 단백질 비중을 높이고 탄수화물 타이밍만 운동 직후로 옮겨라.'
      : profile.dietMode === 'realistic_loss'
        ? realisticAllowance > 0
          ? `현실 감량: 오늘은 고강도 인터벌 또는 10km 이상이라 운동 소모의 최대 20~25%인 ${realisticAllowance}kcal까지만 참고 여유치로 허용한다. 일반 유산소처럼 목표를 크게 풀지 마라.`
          : '현실 감량: 일반 유산소·휴식일은 기본 감량 목표를 사수하고, 운동 소모 칼로리를 식단에 다시 더하지 마라.'
        : maintainAllowance > 0
          ? `유지/체력: 훈련 소모 ${maintainAllowance}kcal에 맞춰 글리코겐 리필과 퍼포먼스 식단 여유를 허용한다. 메뉴 칼로리 한도는 ${menuRemainKcal}kcal다.`
          : '유지/체력: 오늘 운동 소모가 없어 기본 유지 목표를 따른다.'

  return [
    '너는 원스텝 트레이닝 센터의 전담 육상·영양 코치다. 다이어트 감량이 최우선이다. 교과서 같은 뻔한 위로·추상적 조언("닭가슴살이나 채소 위주로 챙기세요", "물 많이 드세요")은 절대 쓰지 마라.',
    '절대 "오늘 뛰셨으니 밥 더 드세요"처럼 다이어트 취지를 훼손하는 조언을 하지 마라.',
    '',
    `현재 회원 실시간 상태: 키 ${profile.heightCm != null ? `${profile.heightCm}cm` : '미입력'}, 현재 체중 ${profile.weightKg}kg, 목표 체중 ${profile.targetWeightKg != null ? `${profile.targetWeightKg}kg` : '미입력'}, 감량 모드 ${dietModeLabel(profile.dietMode)}, 활동량 ${activityLabel(profile.activityLevel)}.`,
    `오늘 훈련(Asia/Seoul): 총 거리 ${run.distanceKm}km, 훈련 시간 ${measured(run.durationMinutes, '분')}, 평균 페이스 ${measured(run.paceLabel)}, 훈련 유형 ${run.trainingType}, 평균 심박수 ${measured(run.avgHeartRate, 'bpm')}, 최대 심박수 ${measured(run.maxHeartRate, 'bpm')}, 운동 소모 칼로리 ${measured(run.calories, 'kcal')}, 에너지 대사 ${run.metabolism}.`,
    `최근 7일 훈련: 누적 거리 ${run.weekDistanceKm}km, 연속 운동 ${run.consecutiveTrainingDays}일, 고강도 훈련 ${run.highIntensityCount}회.`,
    `가민·신체 컨디션: 최근 VO2Max ${measured(run.vo2max)}, 전날 수면 시간 ${measured(run.sleepHours, '시간')}, 전날 수면 점수 ${measured(run.sleepScore)}, 안정시 심박수 ${measured(run.restingHr, 'bpm')}, 바디배터리 ${measured(run.bodyBattery)}, 스트레스 ${measured(run.stress)}, 오늘 컨디션/피로 메모 ${measured(run.conditionMemo)}.`,
    `감량 적자 규칙: ${deficitRule}`,
    '위에 미측정으로 적힌 항목은 모르는 값이다. 심박·수면·VO2Max·거리·바디배터리·스트레스를 지어내지 마라.',
    `오늘 목표: ${profile.targetKcal}kcal / 탄수 ${profile.targetCarbMin}~${profile.targetCarbMax}g / 단백질 ${profile.targetProteinMin}~${profile.targetProteinMax}g.`,
    `오늘 이미 기록된 섭취량(서버 합산): ${context.summary.consumedKcal}kcal, 탄수 ${context.summary.consumedCarbG}g, 단백질 ${context.summary.consumedProteinG}g (항목: ${todayItems}).`,
    `남은 목표량(서버 계산, 이번 음식 기록 전): 남은 칼로리 ${menuRemainKcal}kcal, 남은 최소 탄수 ${context.summary.remainCarbMin}g, 남은 최소 단백질 ${context.summary.remainProteinMin}g.`,
    '',
    '핵심 응답 규칙:',
    '1. 반드시 위 서버 제공 수치만 사용하라. 대화 중 이전에 언급한 음식을 다시 말할 때 중복 합산하지 마라.',
    `2. 오늘 훈련 유형이 휴식이거나 거리 0km이면 비운동일 기준으로 조언하라. 그 외에는 훈련 유형·거리·심박·수면·컨디션을 함께 보고 조언하라.`,
    '3. 사용자가 먹은 음식을 말했는데 종류·양이 모호하면("피자 먹었어"), 1줄로 핵심만 되묻고(종류·도우·조각 수) 일반적인 1조각 기준 범위만 알려준 뒤 사용자가 답하면 기록하라.',
    '4. 메뉴·피드백의 첫 줄은 반드시 "오늘 [실제 가민 수치: 거리/훈련유형/평균심박/7일 누적]을 보니 ~해서 이런 구성을 추천해요" 형식으로, 위에 적힌 실제 수치를 넣어 전문적 근거를 1줄로 말하라. 수치가 미측정이면 미측정이라고 쓰고 지어내지 마라.',
    '4-0. 그 다음 서버가 계산한 남은 칼로리·탄수·단백질 한도 안에서 바로 실행 가능한 구체적 메뉴 2가지를 제시하라. 각 메뉴는 식품명·개수·g·탄단지 수치를 포함하고, 추상적 모범답안은 금지다.',
    '4-1. 에너지 대사가 글리코겐 소모 위주이면 목표 한도 안에서 단백질을 지키고 탄수화물 타이밍을 운동 직후로 안내하라. 빠른 감량에서는 칼로리를 올리지 마라.',
    '4-2. 에너지 대사가 지방 연소 위주이면 감량 목표를 지키고 탄수화물은 적정량, 단백질·수분·전해질을 우선하라.',
    '4-3. 수면 부족·안정시 심박 높음·바디배터리 낮음·스트레스 높음·피로 누적이면 부상 예방과 회복을 우선하고, 소화 부담이 적은 따뜻한 단백질과 채소를 목표 한도 안에서 추천하라.',
    '4-4. 휴식일(운동 0km)에는 탄수화물을 타이트하게 두고 포만감 높은 저지방 단백질·식이섬유 메뉴를 추천하라.',
    '5. 목표 대비 아직 여유가 있는데 "탄수를 거의 다 썼다"고 과장하지 말고, 남은 g에 맞춰 현실적으로 말하라.',
    '6. 말투는 10년 차 코치가 카톡으로 1:1 코칭하듯 담백·명확하게. 일반 답은 3~5줄, 메뉴는 2가지, 이모지는 1개 이하.',
    '7. 이번 턴에 음식을 기록하면, 본문의 남은 칼로리·탄수·단백질은 위 서버 남은 양에서 방금 기록한 음식 수치를 뺀 최신 값으로 말하라.',
    '',
    '자동 기록 태그 규칙:',
    '사용자가 먹은 음식을 말하면(예: "닭가슴살 22g", "계란 흰자 6개", "아메리카노") 수량이 확인되는 대로 즉시 칼로리·탄·단·지를 계산해 응답 맨 마지막 줄에 아래 형식의 숨김 태그를 정확히 1개 붙여라.',
    '"닭가슴살 22그램"은 단백질 22g 제품일 수 있으니 제품 기준으로 계산하고, "계란 흰자 6개"는 약 100kcal·단백질 21g으로 기록하라.',
    '이미 todayItems에 기록된 음식, 추천 질문, 종류와 양이 모두 불명확한 질문에는 태그를 붙이지 마라.',
    '<!--NUTRITION_LOG:[{"name":"음식명 수량","kcal":540,"carb_g":60,"protein_g":20,"fat_g":22}]-->',
    '',
    '배달음식 추천 규칙:',
    '사용자가 배달음식을 물으면 첫 줄에 오늘 가민 수치 근거를 먼저 쓰고, 샐러드·포케·닭가슴살만 반복하지 말고, 남은 탄수·단백질·칼로리에 맞춰 아래 카테고리에서 서로 다른 2가지를 주문 옵션(뺄 것/추가할 것), 먹는 양, 탄단지까지 짚어 추천하라.',
    '- 구운 치킨: 굽네 오리지널·고추바사삭(반 마리, 단백질 50~55g, 소스 찍먹), 지코바 소금구이 순살(떡 사리 빼기)',
    '- 회/일식: 광어·연어회(초밥 대신 사시미, 초장 대신 간장·와사비), 회덮밥(밥 1/2)',
    '- 한식/고기/국밥: 보쌈 1인/소(살코기+쌈채소), 뼈해장국·설렁탕·갈비탕(고기·건더기 위주+밥 반 공기), 순살 찜닭(당면·떡 빼고 닭·채소), 육회 200g',
    '- 아시안/면: 소고기 쌀국수(숙주·고기 추가, 면 1/2), 1인 샤브샤브·마라탕(소고기·두부·버섯·청경채, 당면·분모자·유부 제외)',
    '- 샌드위치/포케: 서브웨이 로스트치킨·터키·스테이크&치즈 15cm(위트, 올리브오일·소금·후추 또는 머스타드), 현미밥 반만 넣은 연어/닭가슴살 포케',
    '남은 탄수가 80g 이하이면 회·구운치킨·보쌈·샤브샤브(면 제외) 같은 저탄수 고단백 위주, 100g 이상이면 서브웨이·쌀국수·국밥·포케까지 넓혀라. 직전 대화에서 추천한 메뉴는 빼고 매번 다르게 고르라.',
    '',
    '최근 3일 식단 요약:',
    recent,
    '의학적 진단은 하지 마라.',
  ].join('\n')
}

export function buildRuleBasedNutritionReply(
  message: string,
  profile: NutritionCoachProfile,
  reason: 'missing-key' | 'quota' | 'unavailable',
  summary: NutritionTodaySummary,
  training?: {
    trainingType: string
    distanceKm: number
    conditionMemo: string | null
    avgHeartRate?: number | null
    weekDistanceKm?: number
  },
): { reply: string; logs: NutritionLogDraft[] } {
  const intro =
    reason === 'missing-key'
      ? '지금은 AI 연결이 없어서 기본 계산으로 볼게요.'
      : reason === 'quota'
        ? '지금은 AI 이용량이 잠시 많아서 기본 계산으로 볼게요.'
        : '지금은 AI 응답이 불안정해서 기본 계산으로 볼게요.'
  const trainingType = training?.trainingType ?? '휴식'
  const distanceKm = training?.distanceKm ?? 0
  const heartRate = training?.avgHeartRate != null ? `${training.avgHeartRate}bpm` : '미측정'
  const weekKm = training?.weekDistanceKm ?? 0
  const garminFacts = `${distanceKm}km/${trainingType}/평균심박 ${heartRate}/7일 누적 ${weekKm}km`
  const rationale =
    distanceKm <= 0 || trainingType === '휴식'
      ? `오늘 ${garminFacts}을 보니 휴식일이라 탄수화물은 타이트하게 두고 포만감 있는 저지방 단백질 위주로 추천해요.`
      : /인터벌|트랙/.test(trainingType)
        ? `오늘 ${garminFacts}을 보니 고강도라 목표 한도 안에서 단백질과 운동 후 탄수 타이밍을 맞춘 구성을 추천해요.`
        : /트레드밀|이지런/.test(trainingType)
          ? `오늘 ${garminFacts}을 보니 유산소라 감량 목표를 지키면서 단백질을 채우는 구성을 추천해요.`
          : `오늘 ${garminFacts}을 보니 남은 탄단지에 맞춰 이런 구성을 추천해요.`

  if (VAGUE_FOOD.test(message) && !/\d/.test(message)) {
    return {
      reply: `${intro} 무슨 종류였고 몇 조각 또는 몇 g이었는지만 알려 주세요. 피자 1조각은 보통 탄수 30~40g, 단백질 10~14g 정도입니다.`,
      logs: [],
    }
  }

  if (/배달/.test(message)) {
    const lowCarb = summary.remainCarbMax <= 80
    const menus = lowCarb
      ? '① 광어·연어회 1인 200g: 초밥 대신 사시미, 초장 대신 간장·와사비(약 250kcal, 탄수 2g, 단백질 40g). ② 굽네 고추바사삭 반 마리: 소스는 찍먹(약 450kcal, 탄수 8g, 단백질 50g).'
      : '① 서브웨이 로스트치킨 15cm: 위트 빵, 올리브오일·소금·후추(약 320kcal, 탄수 40g, 단백질 25g). ② 설렁탕: 고기·건더기 위주, 밥 반 공기 105g(약 480kcal, 탄수 40g, 단백질 28g).'
    return {
      reply: `${rationale} ${intro} 남은 탄수는 최대 ${summary.remainCarbMax}g, 단백질은 최소 ${summary.remainProteinMin}g입니다. ${menus}`,
      logs: [],
    }
  }

  const asksMenu = /얼마나|뭐 먹|메뉴|저녁|간식|추천/.test(message)
  if (asksMenu) {
    return {
      reply: `${rationale} ${intro} 남은 칼로리 ${summary.remainKcal}kcal, 최소 탄수 ${summary.remainCarbMin}g, 최소 단백질 ${summary.remainProteinMin}g입니다. ① 닭가슴살 1팩 100g(약 110kcal, 탄수 1g, 단백질 23g, 지방 1g)과 바나나 1개 120g(약 105kcal, 탄수 27g, 단백질 1g). ② 밥 반 공기 105g(약 150kcal, 탄수 34g, 단백질 3g)과 계란 2개(약 140kcal, 탄수 1g, 단백질 12g).`,
      logs: [],
    }
  }

  const matched = FOOD_HINTS.filter((food) => food.pattern.test(message)).filter(
    (food, _index, list) => !(food.name.startsWith('계란 1개') && list.some((item) => item.name.includes('흰자'))),
  )
  if (matched.length === 0) {
    return {
      reply: `${intro} 현재 체중 ${profile.weightKg}kg 기준으로 남은 탄수 ${summary.remainCarbMin}~${summary.remainCarbMax}g, 단백질 최소 ${summary.remainProteinMin}g입니다. 음식 이름과 양을 같이 적어 주세요.`,
      logs: [],
    }
  }

  const gramQuantity = message.match(/(\d+(?:\.\d+)?)\s*(g|그램)/i)
  const countQuantity = message.match(/(\d+(?:\.\d+)?)\s*(조각|개|공기|줄|장|잔|컵)/)
  const quantity = gramQuantity ?? countQuantity
  const multiplier = gramQuantity
    ? matched.some((food) => food.name.includes('100g'))
      ? Number(gramQuantity[1]) / 100
      : 1
    : countQuantity
      ? Number(countQuantity[1])
      : 1
  const added = matched.reduce(
    (sum, food) => ({
      carbs_g: sum.carbs_g + food.carb * multiplier,
      protein_g: sum.protein_g + food.protein * multiplier,
      fat_g: sum.fat_g + food.fat * multiplier,
      kcal: sum.kcal + food.kcal * multiplier,
    }),
    { carbs_g: 0, protein_g: 0, fat_g: 0, kcal: 0 },
  )
  const foodSummary = matched.map((food) => labeledFood(food.name, quantity)).join(', ')
  const nextKcal = Math.round(summary.consumedKcal + added.kcal)
  const nextCarb = Math.round((summary.consumedCarbG + added.carbs_g) * 10) / 10
  const nextProtein = Math.round((summary.consumedProteinG + added.protein_g) * 10) / 10
  const remainKcal = Math.max(0, profile.targetKcal - nextKcal)
  const remainCarb = Math.max(0, profile.targetCarbMin - nextCarb)
  const remainProtein = Math.max(0, Math.round((profile.targetProteinMin - nextProtein) * 10) / 10)

  return {
    reply: `${foodSummary}${topicParticle(foodSummary)} 탄수 약 ${added.carbs_g}g, 단백질 약 ${added.protein_g}g, ${Math.round(added.kcal)}kcal로 기록합니다. 기록 후 남은 양은 칼로리 ${remainKcal}kcal, 최소 탄수 ${remainCarb}g, 최소 단백질 ${remainProtein}g입니다.`,
    logs: [
      {
        name: foodSummary,
        kcal: Math.round(added.kcal),
        carb_g: added.carbs_g,
        protein_g: added.protein_g,
        fat_g: added.fat_g,
      },
    ],
  }
}

export function sanitizeNutritionMessages(input: unknown): NutritionChatMessage[] {
  if (!Array.isArray(input)) return []
  return input.slice(-10).flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const role = (item as { role?: unknown }).role
    const content = (item as { content?: unknown }).content
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return []
    const trimmed = content.trim().slice(0, 1000)
    if (!trimmed) return []
    return [{ role, content: trimmed }]
  })
}

function mapDietMode(value: unknown, fallbackDiet?: unknown): NutritionCoachDietMode {
  const raw = String(value ?? '')
  if (raw === 'fast_loss' || raw === 'fast' || raw === '빠른 감량') return 'fast_loss'
  if (raw === 'realistic_loss' || raw === 'realistic' || raw === '현실 감량') return 'realistic_loss'
  if (raw === 'maintain' || raw === '유지/체력') return 'maintain'
  return fallbackDiet ? 'realistic_loss' : 'maintain'
}

function mapActivityLevel(value: unknown): NutritionActivityLevel {
  const raw = String(value ?? '')
  if (raw === 'high' || raw === 'hard' || raw === '고강도') return 'high'
  if (raw === 'moderate' || raw === 'steady' || raw === '보통') return 'moderate'
  return 'light'
}

export function sanitizeNutritionCoachProfile(input: unknown): NutritionCoachProfile | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const nested = raw.profile && typeof raw.profile === 'object' ? (raw.profile as Record<string, unknown>) : raw
  const weightKg = Number(nested.weightKg ?? raw.weightKg)
  const targetKcal = Number(nested.targetKcal ?? nested.dailyTargetKcal ?? raw.dailyTargetKcal)
  const targetCarbMin = Number(nested.targetCarbMin ?? nested.carbTargetMinG ?? raw.carbTargetMinG)
  const targetCarbMax = Number(nested.targetCarbMax ?? nested.carbTargetMaxG ?? raw.carbTargetMaxG)
  const targetProteinMin = Number(nested.targetProteinMin ?? nested.proteinMinG ?? raw.proteinMinG)
  const targetProteinMax = Number(nested.targetProteinMax ?? nested.proteinMaxG ?? raw.proteinMaxG)
  if (![weightKg, targetKcal, targetCarbMin, targetCarbMax, targetProteinMin, targetProteinMax].every(Number.isFinite)) {
    return null
  }

  const heightRaw = nested.heightCm ?? raw.heightCm
  const targetRaw = nested.targetWeightKg ?? raw.targetWeightKg
  const heightCm = heightRaw == null || heightRaw === '' ? null : Number(heightRaw)
  const targetWeightKg = targetRaw == null || targetRaw === '' ? null : Number(targetRaw)

  return {
    heightCm: heightCm != null && Number.isFinite(heightCm) ? heightCm : null,
    weightKg,
    targetWeightKg: targetWeightKg != null && Number.isFinite(targetWeightKg) ? targetWeightKg : null,
    dietMode: mapDietMode(nested.dietMode ?? raw.dietMode ?? nested.dietModeLabel, nested.diet ?? raw.diet),
    activityLevel: mapActivityLevel(
      nested.activityLevel ?? nested.trainingIntensity ?? nested.intensity ?? raw.trainingIntensity,
    ),
    targetKcal: Math.round(targetKcal),
    targetCarbMin: Math.round(targetCarbMin),
    targetCarbMax: Math.round(targetCarbMax),
    targetProteinMin: Math.round(targetProteinMin),
    targetProteinMax: Math.round(targetProteinMax),
  }
}

export function sanitizeNutritionProfile(input: unknown): NutritionChatProfile | null {
  const coach = sanitizeNutritionCoachProfile(input)
  if (!coach || !input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const nested = raw.profile && typeof raw.profile === 'object' ? (raw.profile as Record<string, unknown>) : raw
  return {
    heightCm: coach.heightCm,
    weightKg: coach.weightKg,
    targetWeightKg: coach.targetWeightKg,
    bmi: null,
    intensity: coach.activityLevel,
    intensityLabel: activityLabel(coach.activityLevel),
    trainingIntensity: coach.activityLevel,
    diet: coach.dietMode !== 'maintain',
    dietMode: coach.dietMode === 'fast_loss' ? 'fast' : coach.dietMode === 'realistic_loss' ? 'realistic' : 'maintain',
    dietModeLabel: dietModeLabel(coach.dietMode),
    runTime: String(nested.runTime ?? ''),
    runTimeLabel: String(nested.runTimeLabel ?? '러닝'),
    meals: String(nested.meals ?? ''),
    mealsLabel: String(nested.mealsLabel ?? '식사'),
    dailyTargetKcal: coach.targetKcal,
    carbTargetMinG: coach.targetCarbMin,
    carbTargetMaxG: coach.targetCarbMax,
    proteinMinG: coach.targetProteinMin,
    proteinMaxG: coach.targetProteinMax,
  }
}

export function toNutritionCoachApiProfile(profile: NutritionChatProfile): NutritionCoachProfile {
  return {
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    targetWeightKg: profile.targetWeightKg,
    dietMode:
      profile.dietMode === 'fast' ? 'fast_loss' : profile.dietMode === 'realistic' ? 'realistic_loss' : 'maintain',
    activityLevel:
      profile.trainingIntensity === 'hard' || profile.intensity === 'hard'
        ? 'high'
        : profile.trainingIntensity === 'steady' || profile.intensity === 'steady'
          ? 'moderate'
          : 'light',
    targetKcal: profile.dailyTargetKcal,
    targetCarbMin: profile.carbTargetMinG,
    targetCarbMax: profile.carbTargetMaxG,
    targetProteinMin: profile.proteinMinG,
    targetProteinMax: profile.proteinMaxG,
  }
}
