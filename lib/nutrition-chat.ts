export type NutritionChatRole = 'user' | 'assistant'

export type NutritionChatMessage = {
  role: NutritionChatRole
  content: string
}

export type NutritionChatProfile = {
  heightCm: number | null
  weightKg: number
  bmi: number | null
  intensity: string
  intensityLabel: string
  diet: boolean
  runTime: string
  runTimeLabel: string
  meals: string
  mealsLabel: string
  carbTargetMinG: number
  carbTargetMaxG: number
  proteinMinG: number
  proteinMaxG: number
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

export const NUTRITION_MEMORY_MARKER = '---MEMORY_JSON---'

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
  { pattern: /피자/, name: '피자', carb: 36, protein: 12, fat: 12, kcal: 280 },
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
  return Math.round(parsed)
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

function parseLoggedFood(value: unknown): NutritionLoggedFood | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const foodSummary = String(row.food_summary ?? '').trim().slice(0, 120)
  if (!foodSummary) return null
  return {
    food_summary: foodSummary,
    carbs_g: roundMacro(row.carbs_g),
    protein_g: roundMacro(row.protein_g),
    kcal: roundMacro(row.kcal),
  }
}

export function parseNutritionMemoryUpdate(value: unknown): NutritionMemoryUpdate | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const habits = typeof row.habits_update === 'string' ? row.habits_update.trim().slice(0, 800) : ''
  return {
    logged_food: parseLoggedFood(row.logged_food),
    habits_update: habits || null,
  }
}

export function cleanNutritionCoachReply(text: string): string {
  return text
    .replace(new RegExp(`${NUTRITION_MEMORY_MARKER}[\\s\\S]*$`), '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function splitNutritionCoachReply(raw: string): {
  reply: string
  memory: NutritionMemoryUpdate | null
} {
  const markerIndex = raw.lastIndexOf(NUTRITION_MEMORY_MARKER)
  if (markerIndex < 0) {
    return { reply: cleanNutritionCoachReply(raw), memory: null }
  }

  const reply = cleanNutritionCoachReply(raw.slice(0, markerIndex))
  const jsonText = raw.slice(markerIndex + NUTRITION_MEMORY_MARKER.length).trim()
  try {
    return { reply, memory: parseNutritionMemoryUpdate(JSON.parse(jsonText)) }
  } catch {
    return { reply, memory: null }
  }
}

export function buildNutritionCoachSystemPrompt(
  profile: NutritionChatProfile,
  memory: NutritionMemoryState = emptyNutritionMemory(),
): string {
  const today = kstTodayKey()
  const totals = todayNutritionTotals(memory, today)
  const recentLogs =
    memory.logs.length > 0
      ? memory.logs
          .map(
            (log) =>
              `${log.eaten_date} ${log.food_summary} · 탄수 ${log.carbs_g}g · 단백질 ${log.protein_g}g · ${log.kcal}kcal`,
          )
          .join('\n')
      : '최근 7일 기록이 아직 없습니다.'

  return [
    '당신은 원스텝 트레이닝센터의 전담 러닝 코치입니다. 친한 코치가 카톡으로 톡 보내듯 말하세요.',
    '답은 한국어 해요체로 2~4문장만 쓰고, 필요하면 가벼운 이모지 1개만 쓰세요.',
    '마크다운 불릿(-, *), 제목(##), 번호 목록, 면책 문구, "교육용 참고" 같은 안내 문장은 쓰지 마세요.',
    '종류나 양이 애매하면 설명부터 늘어놓지 말고, 한 가지만 사람처럼 먼저 되물으세요. 예: 오 무슨 피자 드셨어요? 몇 조각 정도 드셨나요?',
    '종류와 양이 나오면 대략 칼로리와 탄단지을 짧게 말하고, 오늘 누적 섭취와 목표 탄수·단백질을 비교하세요.',
    '목표가 넘었으면 "오늘 탄수 목표보다 약 OO g 넘었네요"처럼 짚고, 저녁은 가볍게 단백질 위주로 가자는 식의 실전 코칭을 하세요.',
    '어제나 지난주 기록, 평소 습관이 있으면 자연스럽게 이어서 말하세요.',
    '의학적 진단이나 극단적인 제한은 하지 마세요.',
    '',
    '현재 회원 계산기 정보:',
    `키 ${profile.heightCm != null ? `${profile.heightCm}cm` : '미입력'}, 체중 ${profile.weightKg}kg, BMI ${profile.bmi != null ? profile.bmi.toFixed(1) : '계산 불가'}`,
    `운동 강도 ${profile.intensityLabel}, ${profile.diet ? '다이어트 중' : '일반 훈련'}, 러닝 시간대 ${profile.runTimeLabel}, 식사 ${profile.mealsLabel}`,
    `일일 목표 탄수화물 ${profile.carbTargetMinG}–${profile.carbTargetMaxG}g, 단백질 ${profile.proteinMinG}–${profile.proteinMaxG}g`,
    `오늘 누적 탄수 ${totals.carbs_g}g, 단백질 ${totals.protein_g}g, ${totals.kcal}kcal`,
    '',
    '최근 7일 식단 기록:',
    recentLogs,
    '',
    `식습관 요약: ${memory.habits || '아직 요약된 습관이 없습니다.'}`,
    '',
    '사용자에게 보여줄 대화 문장 바로 다음 줄에 ---MEMORY_JSON--- 를 쓰고, 그 아래에 JSON만 출력하세요.',
    '형식: { "logged_food": { "food_summary": "...", "carbs_g": 0, "protein_g": 0, "kcal": 0 } | null, "habits_update": "..." | null }',
    '종류와 양이 확인되어 이번 턴에 먹은 음식으로 기록할 때만 logged_food를 채우고, 되묻기만 할 때는 null로 두세요.',
    '습관 요약이 바뀌면 habits_update에 자주 먹는 음식, 시간대 습관, 자주 넘는 영양소를 짧게 적고, 변화가 없으면 null로 두세요.',
  ].join('\n')
}

export function buildRuleBasedNutritionReply(
  message: string,
  profile: NutritionChatProfile,
  reason: 'missing-key' | 'quota' | 'unavailable',
  memory: NutritionMemoryState = emptyNutritionMemory(),
): { reply: string; memory: NutritionMemoryUpdate | null } {
  const intro =
    reason === 'missing-key'
      ? '지금은 AI 연결이 없어서 기본 코칭으로 볼게요.'
      : reason === 'quota'
        ? '지금은 AI 이용량이 잠시 많아서 기본 코칭으로 볼게요.'
        : '지금은 AI 응답이 불안정해서 기본 코칭으로 볼게요.'

  if (VAGUE_FOOD.test(message) && !/\d/.test(message)) {
    return {
      reply: `${intro} 오 무슨 메뉴 드셨어요? 양이 어느 정도였는지만 알려 주세요.`,
      memory: null,
    }
  }

  const matched = FOOD_HINTS.filter((food) => food.pattern.test(message))
  if (matched.length === 0) {
    return {
      reply: `${intro} 음식 이름이랑 양을 같이 적어 주시면 오늘 목표에 맞춰 바로 볼게요.`,
      memory: null,
    }
  }

  const totals = todayNutritionTotals(memory)
  const added = matched.reduce(
    (sum, food) => ({
      carbs_g: sum.carbs_g + food.carb,
      protein_g: sum.protein_g + food.protein,
      kcal: sum.kcal + food.kcal,
    }),
    { carbs_g: 0, protein_g: 0, kcal: 0 },
  )
  const nextCarbs = totals.carbs_g + added.carbs_g
  const carbOver = nextCarbs - profile.carbTargetMaxG
  const foodSummary = matched.map((food) => food.name).join(', ')
  const compare =
    carbOver > 0
      ? `오늘 탄수 목표보다 약 ${carbOver}g 넘었네요.`
      : `오늘 탄수는 대략 ${nextCarbs}g이라 목표 ${profile.carbTargetMinG}–${profile.carbTargetMaxG}g 안에서 보면 됩니다.`

  return {
    reply: `${foodSummary}면 탄수 약 ${added.carbs_g}g, 단백질 약 ${added.protein_g}g, ${added.kcal}kcal 정도로 볼게요. ${compare} 다음 끼니는 단백질 위주로 가볍게 가고 물 넉넉히 드세요.`,
    memory: {
      logged_food: {
        food_summary: foodSummary,
        carbs_g: added.carbs_g,
        protein_g: added.protein_g,
        kcal: added.kcal,
      },
      habits_update: null,
    },
  }
}

export function sanitizeNutritionMessages(input: unknown): NutritionChatMessage[] {
  if (!Array.isArray(input)) return []
  return input
    .slice(-16)
    .flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const role = (item as { role?: unknown }).role
      const content = (item as { content?: unknown }).content
      if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return []
      const trimmed = content.trim().slice(0, 1000)
      if (!trimmed) return []
      return [{ role, content: trimmed }]
    })
}

export function sanitizeNutritionProfile(input: unknown): NutritionChatProfile | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const weightKg = Number(raw.weightKg)
  const carbTargetMinG = Number(raw.carbTargetMinG)
  const carbTargetMaxG = Number(raw.carbTargetMaxG)
  const proteinMinG = Number(raw.proteinMinG)
  const proteinMaxG = Number(raw.proteinMaxG)
  if (![weightKg, carbTargetMinG, carbTargetMaxG, proteinMinG, proteinMaxG].every(Number.isFinite)) {
    return null
  }

  const heightCm = raw.heightCm == null || raw.heightCm === '' ? null : Number(raw.heightCm)
  const bmi = raw.bmi == null || raw.bmi === '' ? null : Number(raw.bmi)

  return {
    heightCm: heightCm != null && Number.isFinite(heightCm) ? heightCm : null,
    weightKg,
    bmi: bmi != null && Number.isFinite(bmi) ? bmi : null,
    intensity: String(raw.intensity ?? ''),
    intensityLabel: String(raw.intensityLabel ?? '운동'),
    diet: Boolean(raw.diet),
    runTime: String(raw.runTime ?? ''),
    runTimeLabel: String(raw.runTimeLabel ?? '러닝'),
    meals: String(raw.meals ?? ''),
    mealsLabel: String(raw.mealsLabel ?? '식사'),
    carbTargetMinG,
    carbTargetMaxG,
    proteinMinG,
    proteinMaxG,
  }
}
