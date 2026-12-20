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
  { pattern: /계란|달걀/, name: '계란 1개', carb: 1, protein: 6, fat: 5, kcal: 70 },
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
    todayRunKm: number
    todayRunDuration: string | null
    todayRunPace: string | null
  },
): string {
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
  const runDetail = [
    context.todayRunDuration ? `시간 ${context.todayRunDuration}` : null,
    context.todayRunPace ? `페이스 ${context.todayRunPace}` : null,
  ]
    .filter(Boolean)
    .join(', ')

  return [
    '너는 원스텝 트레이닝 센터의 전담 육상·영양 코치다. 교과서 같은 뻔한 위로·추상적 조언("닭가슴살이나 채소 위주로 챙기세요", "물 많이 드세요")은 절대 쓰지 마라.',
    '',
    `현재 회원 실시간 상태: 키 ${profile.heightCm != null ? `${profile.heightCm}cm` : '미입력'}, 현재 체중 ${profile.weightKg}kg, 목표 체중 ${profile.targetWeightKg != null ? `${profile.targetWeightKg}kg` : '미입력'}, 감량 모드 ${dietModeLabel(profile.dietMode)}, 활동량 ${activityLabel(profile.activityLevel)}, 오늘 러닝 ${context.todayRunKm}km${runDetail ? ` (${runDetail})` : ''}.`,
    `오늘 목표: ${profile.targetKcal}kcal / 탄수 ${profile.targetCarbMin}~${profile.targetCarbMax}g / 단백질 ${profile.targetProteinMin}~${profile.targetProteinMax}g.`,
    `오늘 이미 기록된 섭취량(서버 합산): ${context.summary.consumedKcal}kcal, 탄수 ${context.summary.consumedCarbG}g, 단백질 ${context.summary.consumedProteinG}g (항목: ${todayItems}).`,
    `남은 목표량(서버 계산): 남은 칼로리 ${context.summary.remainKcal}kcal, 남은 최소 탄수 ${context.summary.remainCarbMin}g, 남은 최소 단백질 ${context.summary.remainProteinMin}g.`,
    '',
    '핵심 응답 규칙:',
    '1. 반드시 위 서버 제공 수치만 사용하라. 대화 중 이전에 언급한 음식을 다시 말할 때 중복 합산하지 마라.',
    `2. 오늘 러닝 기록(${context.todayRunKm}km)이 있으면 훈련량과 연결해 탄수화물 허용치를 판단하고, 0km이면 비운동일 기준으로 조언하라.`,
    '3. 사용자가 먹은 음식을 말했는데 종류·양이 모호하면("피자 먹었어"), 1줄로 핵심만 되묻고(종류·도우·조각 수) 일반적인 1조각 기준 범위만 알려준 뒤 사용자가 답하면 기록하라.',
    '4. 사용자가 "얼마나/뭐 먹어"라고 물으면, 남은 g 수치를 먼저 1줄로 짚고 바로 사 먹거나 차려 먹을 수 있는 구체적 조합 2가지(① 편의점/외식 기준, ② 집밥 기준)를 정확한 제품/식품명·개수·그램(g)·단백질/탄수 수치와 함께 제시하라.',
    '5. 목표 대비 아직 여유가 있는데 "탄수를 거의 다 썼다"고 과장하지 말고, 남은 g에 맞춰 현실적으로 말하라.',
    '6. 말투는 10년 차 코치가 카톡으로 1:1 코칭하듯 담백·명확하게(3~5줄 이내, 이모지 1개 이하).',
    '',
    '자동 기록 태그 규칙:',
    '사용자가 실제로 먹은 음식의 종류와 양이 파악되어 오늘 식단에 새로 추가해야 할 때만, 응답 맨 마지막 줄에 아래 형식의 숨김 태그를 정확히 1개 붙여라. 이미 todayItems에 기록된 음식이나 단순 질문일 때는 절대 붙이지 마라.',
    '<!--NUTRITION_LOG:[{"name":"음식명 수량","kcal":540,"carb_g":60,"protein_g":20,"fat_g":22}]-->',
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
): { reply: string; logs: NutritionLogDraft[] } {
  const intro =
    reason === 'missing-key'
      ? '지금은 AI 연결이 없어서 기본 계산으로 볼게요.'
      : reason === 'quota'
        ? '지금은 AI 이용량이 잠시 많아서 기본 계산으로 볼게요.'
        : '지금은 AI 응답이 불안정해서 기본 계산으로 볼게요.'

  if (VAGUE_FOOD.test(message) && !/\d/.test(message)) {
    return {
      reply: `${intro} 무슨 종류였고 몇 조각 또는 몇 g이었는지만 알려 주세요. 피자 1조각은 보통 탄수 30~40g, 단백질 10~14g 정도입니다.`,
      logs: [],
    }
  }

  const asksMenu = /얼마나|뭐 먹|메뉴|저녁|간식|추천/.test(message)
  if (asksMenu) {
    return {
      reply: `${intro} 남은 탄수는 최소 ${summary.remainCarbMin}g, 단백질은 최소 ${summary.remainProteinMin}g입니다. ① 편의점: 닭가슴살 1팩(100g, 단백질 23g·탄수 1g)과 바나나 1개. ② 집밥: 밥 반 공기(105g, 탄수 34g)와 계란 2개(단백질 12g).`,
      logs: [],
    }
  }

  const matched = FOOD_HINTS.filter((food) => food.pattern.test(message))
  if (matched.length === 0) {
    return {
      reply: `${intro} 현재 체중 ${profile.weightKg}kg 기준으로 남은 탄수 ${summary.remainCarbMin}~${summary.remainCarbMax}g, 단백질 최소 ${summary.remainProteinMin}g입니다. 음식 이름과 양을 같이 적어 주세요.`,
      logs: [],
    }
  }

  const quantity = message.match(/(\d+(?:\.\d+)?)\s*(조각|개|공기|줄|장|g)/)
  const multiplier = quantity ? Number(quantity[1]) : 1
  const added = matched.reduce(
    (sum, food) => ({
      carbs_g: sum.carbs_g + food.carb * multiplier,
      protein_g: sum.protein_g + food.protein * multiplier,
      fat_g: sum.fat_g + food.fat * multiplier,
      kcal: sum.kcal + food.kcal * multiplier,
    }),
    { carbs_g: 0, protein_g: 0, fat_g: 0, kcal: 0 },
  )
  const foodSummary = matched
    .map((food) => `${food.name}${quantity ? ` ${quantity[1]}${quantity[2]}` : ''}`)
    .join(', ')
  const nextCarb = Math.round((summary.consumedCarbG + added.carbs_g) * 10) / 10
  const remainCarb = Math.max(0, profile.targetCarbMin - nextCarb)

  return {
    reply: `${foodSummary}는 탄수 약 ${added.carbs_g}g, 단백질 약 ${added.protein_g}g, ${Math.round(added.kcal)}kcal로 기록합니다. 기록 후 오늘 탄수는 ${nextCarb}g이고, 남은 최소 탄수는 ${remainCarb}g입니다.`,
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
