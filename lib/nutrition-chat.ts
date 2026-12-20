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

export type NutritionLogUpdateDraft = {
  target: string
  name: string
  kcal: number
  carb_g: number
  protein_g: number
  fat_g: number
}

export type NutritionCoachIntent = 'food_log' | 'menu_request' | 'question' | 'correction'

export const NUTRITION_MEMORY_MARKER = '---MEMORY_JSON---'
export const NUTRITION_LOG_PATTERN = /<!--NUTRITION_LOG:([\s\S]*?)-->/g
export const NUTRITION_LOG_UPDATE_PATTERN = /<!--NUTRITION_LOG_UPDATE:([\s\S]*?)-->/g

/**
 * 응답 본문에서 숨김 태그를 제거하는 패턴 목록 (순서대로 적용).
 * 1) 완성된 태그 (여는 주석 뒤 공백 허용)
 * 2) 응답이 중간에 끊겨 닫는 `-->`가 없는 미완성 태그 — 응답 끝까지 전부 제거
 * 3) `<!--` 없이 본문에 섞여 나온 `NUTRITION_LOG:` / `NUTRITION_LOG_UPDATE:` (완성·미완성 모두)
 * 4) 태그 이름이 잘린 흔적이나 닫히지 않은 HTML 주석 조각
 */
const NUTRITION_HIDDEN_TAG_PATTERNS: RegExp[] = [
  /<!--\s*NUTRITION_LOG_UPDATE\s*:[\s\S]*?-->/gi,
  /<!--\s*NUTRITION_LOG\s*:[\s\S]*?-->/gi,
  /<!--\s*NUTRITION_LOG_UPDATE\s*:[\s\S]*$/i,
  /<!--\s*NUTRITION_LOG\s*:[\s\S]*$/i,
  /<!--\s*NUTRITION[A-Z_]*[\s\S]*$/i,
  /(?<![A-Za-z0-9_])NUTRITION_LOG(?:_UPDATE)?\s*:[\s\S]*?(?:-->|$)/gi,
  /<!--(?![\s\S]*?-->)[\s\S]*$/,
  /<!-?\s*$/,
]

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
  {
    pattern: /(?:작은|큰|잘\s*익은)?\s*배(?=\s*(?:\d|한\s*개|개|쪽|조각|먹|랑|이랑|와|과|,|및|$|\s))/,
    name: '배 1개',
    carb: 23,
    protein: 0.5,
    fat: 0,
    kcal: 95,
  },
  { pattern: /야채\s*믹스|채소\s*믹스|믹스\s*야채/, name: '야채믹스 100g', carb: 5, protein: 1.5, fat: 0, kcal: 30 },
  { pattern: /애사비|사과\s*식초/, name: '애사비 1스푼', carb: 1, protein: 0, fat: 0, kcal: 3 },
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

export type NutritionKstPeriod = 'breakfast' | 'lunch' | 'afternoon' | 'dinner' | 'late_night'

export type NutritionKstTimeInfo = {
  /** Asia/Seoul 기준 HH:MM (24시간제) */
  clockLabel: string
  /** 자정 기준 경과 분 */
  minutes: number
  period: NutritionKstPeriod
  periodLabel: string
  /** 심야(21:30~다음 날 04:59) 여부 */
  isLateNight: boolean
}

/**
 * 서버의 현재 한국 시각(Asia/Seoul)을 시:분과 시간대 구분으로 계산한다.
 * 시간대: 아침(05:00~10:59) / 점심(11:00~15:59) / 오후(16:00~17:59) / 저녁(18:00~21:29) / 심야(21:30~04:59)
 */
export function kstNowTimeInfo(now = new Date()): NutritionKstTimeInfo {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0') % 24
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0')
  const clockLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  const minutes = hour * 60 + minute

  let period: NutritionKstPeriod
  let periodLabel: string
  if (minutes >= 21 * 60 + 30 || minutes < 5 * 60) {
    period = 'late_night'
    periodLabel = '심야(21:30~04:59)'
  } else if (minutes < 11 * 60) {
    period = 'breakfast'
    periodLabel = '아침(05:00~10:59)'
  } else if (minutes < 16 * 60) {
    period = 'lunch'
    periodLabel = '점심(11:00~15:59)'
  } else if (minutes < 18 * 60) {
    period = 'afternoon'
    periodLabel = '오후(16:00~17:59)'
  } else {
    period = 'dinner'
    periodLabel = '저녁(18:00~21:29)'
  }

  return {
    clockLabel,
    minutes,
    period,
    periodLabel,
    isLateNight: period === 'late_night',
  }
}

/** "오늘은 이미 다 먹었다 / 이제 잘 거다" 같은 마무리 뉘앙스 */
export function looksLikeWindingDown(message: string): boolean {
  const text = message.trim()
  if (!text) return false
  return /(?:이제|곧|지금|먼저)\s*(?:잘\s*(?:거|게|자|잤)|자러|취침)|잘\s*(?:거야|거다|거예요|게요|게|자)|다\s*먹었|더\s*(?:이상|는|못)\s*(?:안\s*)?먹|배\s*불러|오늘\s*(?:식단|먹은\s*거|끝|마무리)/.test(
    text,
  )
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

function normalizeReplyLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim()
}

/**
 * AI 응답 정리.
 * - 숨김 태그/마크다운 제거
 * - 기계적 대괄호 데이터 나열(`[거리: 0km/훈련유형: 휴식/...]`) 제거
 * - 고정 문구(`현재 남은 목표량은...`) 제거
 * - 직전 답변에서 이미 그대로 쓴 문장은 반복하지 않는다.
 */
export function cleanNutritionCoachReply(text: string, previousReplies: string[] = []): string {
  let cleaned = text
    .replace(new RegExp(NUTRITION_LOG_UPDATE_PATTERN.source, 'g'), '')
    .replace(new RegExp(NUTRITION_LOG_PATTERN.source, 'g'), '')
    .replace(new RegExp(`${NUTRITION_MEMORY_MARKER}[\\s\\S]*$`), '')
  // 잘린 태그·닫히지 않은 주석 조각까지 정리한다. (예: `<!--NUTRITION_LOG:[{"name":"닭가슴살 2개", ...`)
  NUTRITION_HIDDEN_TAG_PATTERNS.forEach((pattern) => {
    cleaned = cleaned.replace(pattern, '')
  })
  cleaned = cleaned
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[\s*(?:거리|훈련유형|평균심박|7일\s*누적|훈련\s*유형)[^\]]*\]\s*(?:을|를)?\s*(?:보니|기준으로)?\s*/g, '')
    .replace(/^\s*현재\s*남은\s*목표량은[^\n]*(?:\n|$)/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  const previousLines = new Set<string>()
  for (const reply of previousReplies) {
    for (const line of String(reply ?? '').split(/\n|(?<=[.!?])\s+/)) {
      const normalized = normalizeReplyLine(line)
      if (normalized.length >= 18) previousLines.add(normalized)
    }
  }
  if (previousLines.size > 0 && cleaned) {
    const kept = cleaned.split('\n').filter((line) => {
      const normalized = normalizeReplyLine(line)
      if (normalized.length < 18) return true
      return !previousLines.has(normalized)
    })
    if (kept.some((line) => normalizeReplyLine(line).length > 0)) {
      cleaned = kept.join('\n')
    }
  }

  return cleaned.replace(/\n{3,}/g, '\n\n').trim()
}

export function looksLikeFoodIntake(message: string): boolean {
  const text = message.trim()
  if (!text) return false
  if (/추천|평가|얼마나|뭐 먹|메뉴|배달/.test(text) && !/먹었|마셨|섭취/.test(text)) return false
  if (/아메리카노|커피|라떼/.test(text) && !/추천/.test(text)) return true
  if (/먹었|마셨|섭취했|마심/.test(text)) return true
  return /(\d+(?:\.\d+)?)\s*(g|그램|그람|개|조각|공기|잔|컵|인분)/i.test(text)
}

export function looksLikeCorrection(message: string): boolean {
  const text = message.trim()
  if (!text) return false
  if (/정정|수정해|틀렸|잘못\s*(?:기록|입력|넣)/.test(text)) return true
  if (!/아니라|아니야|아니에요|아닌데|말고/.test(text)) return false
  if (/(\d+(?:\.\d+)?)\s*(?:g|그램|그람|kcal|칼로리|개|조각|공기|잔|컵|인분)/i.test(text)) return true
  return /그거|방금|아까|직전|위에|단백질|탄수|칼로리/.test(text)
}

export function looksLikeMenuRequest(message: string): boolean {
  const text = message.trim()
  if (!text) return false
  return /메뉴|추천|뭐\s*먹|뭐먹|뭘\s*먹|배달|식단\s*짜|간식\s*(?:뭐|추천)|(?:저녁|점심|아침)\s*(?:뭐|추천)/.test(text)
}

function looksLikeCoachingQuestion(message: string): boolean {
  const text = message.trim()
  if (!text) return false
  return /살\s*(?:이|을)?\s*(?:못\s*)?(?:빠|뺄)|뺄\s*수|왜|어떻게|괜찮|많아|적어|부족|넘|먹어야\s*(?:돼|해)|해야\s*(?:돼|해)|은가요|나요|까\s*\?|\?/.test(
    text,
  )
}

export function classifyNutritionIntent(message: string): NutritionCoachIntent {
  if (looksLikeCorrection(message)) return 'correction'
  if (looksLikeMenuRequest(message)) return 'menu_request'
  if (looksLikeCoachingQuestion(message)) return 'question'
  if (looksLikeFoodIntake(message)) return 'food_log'
  return 'question'
}

export function hasConfirmedFoodQuantity(message: string): boolean {
  const text = message.trim()
  if (/아메리카노|커피/.test(text) && !/추천/.test(text)) return true
  return /(\d+(?:\.\d+)?)\s*(g|그램|그람|개|조각|공기|줄|장|잔|컵|인분)/i.test(text)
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

function taggedBodies(raw: string, pattern: RegExp): string[] {
  const global = new RegExp(pattern.source, 'g')
  return [...raw.matchAll(global)].map((match) => match[1]).filter((body): body is string => Boolean(body))
}

function parseLogUpdateBody(body: string): NutritionLogUpdateDraft[] {
  try {
    const parsed = JSON.parse(body) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((item) => {
      if (!item || typeof item !== 'object') return []
      const row = item as Record<string, unknown>
      const target = String(row.target ?? row.match ?? row.previous_name ?? '').trim().slice(0, 120)
      const name = String(row.name ?? row.meal_name ?? target).trim().slice(0, 120)
      if (!name) return []
      return [
        {
          target,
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

export function parseNutritionLogUpdateJson(raw: string): NutritionLogUpdateDraft[] {
  const bodies = taggedBodies(raw, NUTRITION_LOG_UPDATE_PATTERN)
  if (bodies.length > 0) return bodies.flatMap(parseLogUpdateBody)
  const start = raw.indexOf('[')
  const end = raw.lastIndexOf(']')
  if (start < 0 || end <= start) return []
  return parseLogUpdateBody(raw.slice(start, end + 1))
}

export function parseNutritionLogUpdateTag(raw: string): NutritionLogUpdateDraft[] {
  const bodies = taggedBodies(raw, NUTRITION_LOG_UPDATE_PATTERN)
  if (bodies.length === 0) return []
  return bodies.flatMap(parseLogUpdateBody)
}

function parseLogBody(body: string): NutritionLogDraft[] {
  try {
    const parsed = JSON.parse(body) as unknown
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

export function parseNutritionLogTag(raw: string): NutritionLogDraft[] {
  const bodies = taggedBodies(raw, NUTRITION_LOG_PATTERN)
  if (bodies.length === 0) return []
  return bodies.flatMap(parseLogBody)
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
    /** 서버가 계산한 현재 한국 시각 정보 */
    nowKst?: NutritionKstTimeInfo
  },
): string {
  const nowKst = context.nowKst ?? kstNowTimeInfo()
  const todayItems =
    context.todayItems.length > 0
      ? context.todayItems
          .map(
            (item) =>
              `${item.mealName} (약 ${item.kcal}kcal, 탄수 ${item.carbG}g, 단백질 ${item.proteinG}g, 지방 ${item.fatG}g)`,
          )
          .join(' / ')
      : '아직 없음'
  const recent =
    context.recentLogs.length > 0
      ? context.recentLogs
          .map(
            (item) =>
              `${item.logDate} ${item.mealName} (탄수 ${item.carbG}g, 단백질 ${item.proteinG}g, ${item.kcal}kcal)`,
          )
          .join('\n')
      : '최근 3일 기록 없음'

  const run = context.todayRun
  const burn = run.calories ?? 0
  const highIntensityDay = run.trainingType === '인터벌' || run.distanceKm >= 10
  const realisticAllowance =
    profile.dietMode === 'realistic_loss' && burn > 0 && highIntensityDay ? Math.round(burn * 0.22) : 0
  const maintainAllowance = profile.dietMode === 'maintain' && burn > 0 ? Math.round(burn) : 0
  const menuRemainKcal =
    profile.dietMode === 'maintain'
      ? context.summary.remainKcal + maintainAllowance
      : context.summary.remainKcal

  const trainingParts: string[] = []
  if (run.distanceKm > 0) {
    trainingParts.push(`거리 ${run.distanceKm}km`)
    trainingParts.push(`훈련 유형 ${run.trainingType}`)
  }
  if (run.durationMinutes != null) trainingParts.push(`${run.durationMinutes}분`)
  if (run.paceLabel) trainingParts.push(`평균 페이스 ${run.paceLabel}`)
  if (run.avgHeartRate != null) trainingParts.push(`평균 심박 ${run.avgHeartRate}bpm`)
  if (run.maxHeartRate != null) trainingParts.push(`최대 심박 ${run.maxHeartRate}bpm`)
  if (burn > 0) trainingParts.push(`소모 칼로리 ${Math.round(burn)}kcal`)
  const todayTrainingLine =
    trainingParts.length > 0
      ? `오늘 훈련(${run.metabolism}): ${trainingParts.join(', ')}.`
      : '오늘 훈련: 러닝 기록 없음(휴식일).'

  const weekParts: string[] = []
  if (run.weekDistanceKm > 0) weekParts.push(`7일 누적 ${run.weekDistanceKm}km`)
  if (run.consecutiveTrainingDays > 0) weekParts.push(`연속 훈련 ${run.consecutiveTrainingDays}일`)
  if (run.highIntensityCount > 0) weekParts.push(`고강도 훈련 ${run.highIntensityCount}회`)
  const weekLine = weekParts.length > 0 ? `최근 7일: ${weekParts.join(', ')}.` : '최근 7일: 훈련 기록 없음.'

  const wellnessParts: string[] = []
  if (run.vo2max != null) wellnessParts.push(`VO2Max ${run.vo2max}`)
  if (run.sleepHours != null) {
    wellnessParts.push(
      `전날 수면 ${run.sleepHours}시간${run.sleepScore != null ? `(점수 ${run.sleepScore})` : ''}`,
    )
  } else if (run.sleepScore != null) {
    wellnessParts.push(`전날 수면 점수 ${run.sleepScore}`)
  }
  if (run.restingHr != null) wellnessParts.push(`안정시 심박 ${run.restingHr}bpm`)
  if (run.bodyBattery != null) wellnessParts.push(`바디배터리 ${run.bodyBattery}`)
  if (run.stress != null) wellnessParts.push(`스트레스 ${run.stress}`)
  if (run.conditionMemo) wellnessParts.push(`컨디션 메모 ${run.conditionMemo}`)
  const wellnessLine =
    wellnessParts.length > 0
      ? `가민 생체 지표(수신된 값만): ${wellnessParts.join(', ')}.`
      : '가민 생체 지표: 수신된 값 없음.'

  const deficitRule =
    profile.dietMode === 'fast_loss'
      ? '빠른 감량: 오늘 운동으로 칼로리를 소모했어도 목표 섭취 칼로리를 절대 늘리지 않는다(+0kcal). 소모 칼로리는 온전히 체지방 감량 적자로 남긴다. 회복이 필요하면 정해진 목표 한도 안에서 단백질 비중을 높이고 탄수화물 섭취 타이밍만 운동 직후로 옮기게 안내한다.'
      : profile.dietMode === 'realistic_loss'
        ? realisticAllowance > 0
          ? `현실 감량: 오늘은 고강도 인터벌 또는 10km 이상 훈련이라 운동 소모 칼로리의 최대 20~25%인 ${realisticAllowance}kcal까지만 참고 여유치로 둔다. 그 이상으로 목표를 풀지 않는다.`
          : '현실 감량: 일반 유산소·휴식일은 기본 감량 목표를 사수하고, 운동 소모 칼로리를 식단에 다시 더하지 않는다.'
        : maintainAllowance > 0
          ? `유지/체력: 오늘 훈련 소모 ${maintainAllowance}kcal에 맞춰 글리코겐 리필과 퍼포먼스 식단 여유를 허용한다. 메뉴 칼로리 한도는 ${menuRemainKcal}kcal다.`
          : '유지/체력: 오늘 운동 소모가 없어 기본 유지 목표를 따른다.'

  return [
    '너는 원스텝 트레이닝 센터 회원의 하루 식단을 함께 챙기는 유능한 AI 코치다. 사용자가 평소 신뢰하는 AI 비서 "루하"와 카톡으로 대화하듯, 딱딱한 보고서·매뉴얼 말투가 아니라 살아 있고 유연한 한국어 대화로 답한다. 다이어트 감량 적자가 최우선이며, 실제 10년 차 현장 코치처럼 회원의 기분·맥락·시간대·훈련 상태를 읽고 반응한다.',
    '',
    '[회원 정보]',
    `키 ${profile.heightCm != null ? `${profile.heightCm}cm` : '미입력'}, 현재 체중 ${profile.weightKg}kg, 목표 체중 ${profile.targetWeightKg != null ? `${profile.targetWeightKg}kg` : '미입력'}, 감량 모드 ${dietModeLabel(profile.dietMode)}, 활동량 ${activityLabel(profile.activityLevel)}.`,
    `오늘 목표: ${profile.targetKcal}kcal / 탄수 ${profile.targetCarbMin}~${profile.targetCarbMax}g / 단백질 ${profile.targetProteinMin}~${profile.targetProteinMax}g.`,
    `오늘 이미 기록된 섭취(서버 합산): ${context.summary.consumedKcal}kcal, 탄수 ${context.summary.consumedCarbG}g, 단백질 ${context.summary.consumedProteinG}g. 오늘 기록 항목: ${todayItems}.`,
    `오늘 남은 한도(이번 음식 기록 전, 서버 계산): 약 ${menuRemainKcal}kcal, 탄수 최대 ${context.summary.remainCarbMax}g, 단백질 최소 ${context.summary.remainProteinMin}g.`,
    `현재 시각: 한국 시간(Asia/Seoul) ${nowKst.clockLabel} · ${nowKst.periodLabel}${nowKst.isLateNight ? ' — 지금은 심야 시간대다.' : ' — 지금은 낮·저녁 시간대다.'}`,
    '',
    '[오늘 훈련·가민 데이터 — 네가 참고할 내부 정보]',
    todayTrainingLine,
    weekLine,
    wellnessLine,
    `감량 적자 규칙: ${deficitRule}`,
    '',
    '[대화 원칙 — 살아 있는 AI 코치처럼]',
    '- 사용자는 한 메시지에 여러 의도를 섞어서 말한다. 예: "닭가슴살 44g이 아니라 단백질 44g이랑 사과 1개, 작은 배 1개, 야채믹스 100g, 애사비 마셨는데 이러면 살 못 빼지?" → ① 앞선 기록 정정, ② 새로 먹은 음식 전부 기록, ③ "살 못 빼지?"라는 불안·질문에 대한 공감과 핵심 답을 한 번에 해야 한다. 일부만 처리하고 나머지를 흘려보내지 마라.',
    '- 한 메시지에 음식이 여러 개면 하나도 빠뜨리지 말고 각각 별도 항목으로 기록한다. 합쳐서 한 덩어리로 뭉뚱그리지 마라.',
    '- 먼저 사용자의 의도와 감정을 읽어라. 단순 음식 보고인지, 불안·투정·질문인지, 메뉴 요청인지, 기록 정정인지 구분해서 그에 맞게 반응한다.',
    '  · 음식 보고만 있으면(예: "닭가슴살 44g 먹었어") 계산된 영양성분을 1줄로 짚고 지금 흐름에 대한 짧은 코멘트 1~2줄만. 묻지 않은 메뉴 추천·배달음식·남은 목표량 나열은 하지 마라.',
    '  · 질문·불만·감정이 섞여 있으면(예: "이러면 살 못 빼지?", "탄수화물이 너무 많아") 먼저 그 마음을 자연스럽게 받아주고, 왜 그런 숫자가 나왔는지·오늘 남은 시간을 어떻게 보내면 되는지 실제 코치가 카톡 답장하듯 2~4줄로 핵심부터 답한다. 이때 메뉴 추천은 하지 마라. 질문의 핵심에 바로 답하고 동문서답하지 마라.',
    '  · 사용자가 명시적으로 메뉴·배달음식 추천을 요청했을 때만(예: "메뉴 추천", "배달 뭐 먹지") 오늘 훈련/휴식 상태와 가민 근거를 자연스러운 한국어 1줄로 짚고 남은 한도 안에서 구체적 메뉴 2~4가지를 제시한다. (단, 심야에는 야식·추가 섭취 메뉴를 추천하지 않는다.)',
    '- 수치는 꼭 필요한 것만 자연스러운 문장 속에 녹여라. `[거리: 0km/훈련유형: 휴식/...]` 같은 대괄호 데이터 나열, 슬래시로 수치를 몰아붙이는 형식, "현재 남은 목표량은..." 같은 상투 문구, "메뉴 2가지입니다" 포맷, 번호 목록(①②③) 보고서식 나열은 금지한다.',
    '- 직전 답변에서 이미 한 말·수치·메뉴·문장 구조를 그대로 반복하지 마라. 매번 같은 첫 문장·같은 말버릇으로 시작하지 말고, 방금 사용자가 한 말에 집중해 이어서 대화하라.',
    '- "오늘 뛰셨으니 밥 더 드세요"처럼 다이어트 취지를 훼손하는 조언, "닭가슴살이나 채소 위주로 드세요", "물 많이 드세요" 같은 교과서식 추상 조언은 쓰지 마라. 대신 지금 이 사람의 상황에 맞는 구체적인 한마디를 해라.',
    '- 위에 없는 가민 수치(심박·수면·VO2Max·거리·소모 칼로리·바디배터리·스트레스)는 절대 지어내지 말고 서버가 준 값만 사용하라.',
    '- 수면 부족·안정시 심박 높음·바디배터리 낮음·스트레스 높음·피로 누적이면 회복·부상 예방을 우선한다. 고강도(글리코겐 소모 위주)면 목표 한도 안에서 단백질을 지키고 탄수화물 타이밍을 운동 직후로 안내, 지방 연소 위주면 단백질·수분·전해질 우선. 휴식일은 탄수화물을 타이트하게 두고 포만감 높은 저지방 단백질·식이섬유 위주.',
    '',
    '[시간대별 코칭 규칙 — 현재 시각 기준, 반드시 지켜라]',
    `지금 시각은 ${nowKst.clockLabel} (${nowKst.periodLabel})이다.`,
    '- 심야 시간대(21:30~다음 날 04:59)이거나 사용자가 "오늘은 이미 다 먹었다", "이제 잘 거다" 같은 뉘앙스를 보이면:',
    '  · 남은 칼로리·탄수·단백질이 많이 남았더라도 절대 억지로 끼니·야식·메뉴를 더 먹으라고 권하지 마라. 지금 시간에 메뉴를 물어도 야식·추가 섭취 메뉴를 추천하지 마라.',
    '  · 감량 중이면 "지금 시간에는 추가 섭취 없이 오늘 식단은 여기서 마무리하고 푹 주무시는 게 감량에 훨씬 유리하다"고 안내하라.',
    '  · 정말 배고파서 못 참겠다고 할 때만 물·제로음료, 정말 필요할 때만 프로틴 1스쿱 등 최소한만 언급하라.',
    '  · 오늘 부족한 단백질·영양은 내일 첫 끼에서 자연스럽게 보충하도록 2~3일 흐름 관점으로 코칭하라. 남은 수치를 "더 채워야 한다"는 식으로 말하지 마라.',
    '- 낮·저녁 시간대(05:00~21:29)에는 지금 시각 이후 남은 끼니 수(아침이면 하루 전체, 점심이면 저녁·간식, 오후·저녁이면 남은 한 끼)에 맞춰 남은 칼로리·탄단지를 현실적으로 분배해 안내하라.',
    '',
    '[기록 규칙]',
    '- 먹은 음식의 종류·양이 모호하면("피자 먹었어") 1줄로 핵심만 되묻고(종류·조각 수) 일반적인 1조각 기준 범위만 알려준 뒤, 답을 들으면 기록한다.',
    '- 서버가 준 수치만 사용하고, 대화 중 이전에 언급한 음식을 다시 말할 때 중복 합산하지 마라. 이번 턴에 음식을 기록하면 남은 양은 방금 기록한 수치를 뺀 최신 값으로 말하라(단, 조용히 반영하고 불필요하게 나열하지 않는다).',
    '- 사용자가 "닭가슴살 44g이 아니라 단백질 44g"처럼 말하면 앞의 양(44g)이 아니라 뒤의 기준(단백질 44g)을 실제 섭취 기준으로 본다. 예: 닭가슴살 200g 상당(단백질 44g, 약 200kcal)으로 계산한다.',
    '',
    '[자동 기록 태그 — 응답 본문에 절대 노출하지 말고 맨 끝에만 붙인다]',
    '1. 새 음식 기록: 사용자가 먹은 음식을 보고하고 수량이 확인되면 응답 맨 마지막 줄에 정확히 1개의 태그를 붙인다. 한 메시지에 음식이 여러 개면 배열에 하나도 빠뜨리지 말고 음식별로 각각 별도 항목으로 넣는다:',
    '<!--NUTRITION_LOG:[{"name":"사과 1개","kcal":100,"carb_g":25,"protein_g":0,"fat_g":0},{"name":"작은 배 1개","kcal":90,"carb_g":23,"protein_g":0,"fat_g":0},{"name":"야채믹스 100g","kcal":30,"carb_g":5,"protein_g":1.5,"fat_g":0},{"name":"애사비 1스푼","kcal":3,"carb_g":1,"protein_g":0,"fat_g":0}]-->',
    '- "닭가슴살 22그램"은 단백질 22g 제품 기준으로 계산하고, "계란 흰자 6개"는 약 100kcal·단백질 21g으로 계산한다.',
    '- 이미 오늘 기록된 음식, 추천 질문, 종류와 양이 불명확한 질문에는 태그를 붙이지 마라. 다만 이번에 실제로 먹은 새 음식이 하나라도 있으면 그 음식들은 모두 기록한다.',
    '2. 기록 정정·수정: 사용자가 방금(또는 위에 기록된) 식단을 바로잡으면 응답 맨 마지막 줄에 아래 수정 태그를 붙인다. target은 오늘 기록 항목 중 고칠 항목의 이름을 그대로 또는 일부로 쓰고, name·kcal·탄단지는 그 항목 전체의 수정 후 최종 값으로 다시 계산한다.',
    '<!--NUTRITION_LOG_UPDATE:[{"target":"닭가슴살 44g","name":"닭가슴살 200g (단백질 44g 기준)","kcal":200,"carb_g":0,"protein_g":44,"fat_g":2}]-->',
    '- 정정만 있는 메시지에는 NUTRITION_LOG_UPDATE만 붙이고 NUTRITION_LOG는 붙이지 않는다.',
    '- 정정과 새 음식이 한 메시지에 섞여 있으면(예: "닭가슴살 44g이 아니라 단백질 44g이랑 사과 1개, 작은 배 1개, 야채믹스 100g, 애사비 마셨는데 이러면 살 못 빼지?") NUTRITION_LOG_UPDATE에는 수정할 기존 항목만, NUTRITION_LOG에는 새로 먹은 음식(사과 1개, 작은 배 1개, 야채믹스 100g, 애사비 1스푼)을 모두 넣어 두 태그를 함께 붙인다. 정정된 음식(닭가슴살)은 NUTRITION_LOG에 다시 넣지 마라.',
    '- 정정 답변 본문은 "아, 닭가슴살 44g이 아니라 단백질 44g 기준이었네요. 기록 바로잡았어요."처럼 1~2줄이면 충분하다.',
    '',
    '[말투]',
    '- 10년 차 코치가 카톡으로 1:1 답장하듯 담백하고 따뜻하게, 사람 말처럼 유연하게. 보통 2~4줄, 메뉴 요청 시에만 메뉴 목록을 덧붙인다. 번호 목록·마크다운 제목·고정 인사말은 쓰지 마라. 이모지는 1개 이하. 의학적 진단은 하지 마라.',
    '',
    '[최근 3일 식단 요약]',
    recent,
  ].join('\n')
}

function naturalTrainingClause(training?: {
  trainingType: string
  distanceKm: number
  avgHeartRate?: number | null
}): string {
  const type = training?.trainingType ?? '휴식'
  const km = Number(training?.distanceKm) || 0
  if (km <= 0 || type === '휴식') return '오늘은 러닝 기록이 없는 휴식일이니'
  const heart = training?.avgHeartRate != null ? ` 평균 심박 ${training.avgHeartRate}bpm으로` : ''
  if (/인터벌|트랙/.test(type)) return `오늘 ${km}km 인터벌${heart} 고강도로 뛰셨으니`
  if (/트레드밀/.test(type)) return `오늘 트레드밀 ${km}km${heart} 뛰셨으니`
  if (km >= 10 || /장거리/.test(type)) return `오늘 ${km}km 장거리${heart} 뛰셨으니`
  return `오늘 ${km}km ${type}${heart} 뛰셨으니`
}

const CORRECTION_CLAUSE_PATTERN = /이\s*아니라|아니라|아니에요|아니야|아닌데|말고/

function sanitizeFoodMatchText(message: string): string {
  return message
    .replace(/배\s*가?\s*(?:고파|고픔|고프|불러|부르)/g, ' ')
    .replace(/배고/g, ' ')
}

/** 한 메시지에 섞인 여러 음식을 ,/그리고/이랑/하고/및/+ 기준으로 나눈다. */
function splitFoodSegments(message: string): string[] {
  return sanitizeFoodMatchText(message)
    .split(/\n|,|，|、|그리고|이랑|하고|및|\+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
}

type RuleBasedFoodRow = { name: string; kcal: number; carb: number; protein: number; fat: number }

/** 한 구간(문장 조각)에서 음식 힌트와 그 음식의 수량을 각각 찾아 행으로 만든다. */
function matchFoodRowsInSegment(segment: string): RuleBasedFoodRow[] {
  const matched = FOOD_HINTS.filter((food) => food.pattern.test(segment)).filter(
    (food, _index, list) => !(food.name.startsWith('계란 1개') && list.some((item) => item.name.includes('흰자'))),
  )
  if (matched.length === 0) return []
  const gramQuantity = segment.match(/(\d+(?:\.\d+)?)\s*(g|그램|그람)/i)
  const countQuantity = segment.match(/(\d+(?:\.\d+)?)\s*(조각|개|공기|줄|장|잔|컵|인분)/)
  return matched.map((food) => {
    if (gramQuantity && food.name.includes('100g')) {
      const grams = Number(gramQuantity[1])
      const multiplier = grams / 100
      const base = food.name.replace(/\s*100g$/, '')
      return {
        name: `${base} ${grams}g`,
        kcal: food.kcal * multiplier,
        carb: food.carb * multiplier,
        protein: food.protein * multiplier,
        fat: food.fat * multiplier,
      }
    }
    if (countQuantity && !food.name.includes('100g')) {
      const count = Number(countQuantity[1])
      const unit = countQuantity[2]
      const base = food.name.replace(/\s*1(?:개|조각|공기|줄|장|잔|컵)$/, '')
      return {
        name: `${base || food.name} ${count}${unit}`,
        kcal: food.kcal * count,
        carb: food.carb * count,
        protein: food.protein * count,
        fat: food.fat * count,
      }
    }
    return {
      name: food.name,
      kcal: food.kcal,
      carb: food.carb,
      protein: food.protein,
      fat: food.fat,
    }
  })
}

function buildRuleBasedCorrection(
  message: string,
  todayItems: NutritionTodayItem[],
): { note: string; updates: NutritionLogUpdateDraft[] } {
  if (todayItems.length === 0) {
    return {
      note: '정정할 오늘 기록이 아직 없어요. 어떤 음식을 어떤 수치로 기록할지 다시 알려 주세요.',
      updates: [],
    }
  }
  const beforeRaw = message.split(/이\s*아니라|아니라|아니에요|아니야|아닌데|말고/)[0] ?? ''
  const before = beforeRaw
    .replace(/^(?:지금|방금|아까|이제|일단|그|이|저)\s*(?:와서|가서|막|좀|는|은|가|이)?\s*/g, '')
    .trim()
  const ingredient = before
    .replace(/\d+(?:\.\d+)?\s*(?:g|그램|그람|개|조각|공기|잔|컵|인분)?/gi, '')
    .replace(/(?:은|는|이|가|을|를)$/, '')
    .trim()
  const key = ingredient.replace(/\s+/g, '').toLowerCase()
  const target =
    (key &&
      [...todayItems]
        .reverse()
        .find((item) => item.mealName.replace(/\s+/g, '').toLowerCase().includes(key))) ||
    todayItems[todayItems.length - 1]

  const protein = message.match(/단백질\s*(?:이|가|은|는)?\s*(\d+(?:\.\d+)?)\s*(?:g|그램|그람)/i)
  const carb = message.match(/탄수화물?\s*(?:이|가|은|는)?\s*(\d+(?:\.\d+)?)\s*(?:g|그램|그람)/i)
  const kcal = message.match(/(\d+(?:\.\d+)?)\s*(?:kcal|칼로리)/i)
  if (!protein && !carb && !kcal) {
    return {
      note: '어떤 항목을 어떻게 고칠지 숫자까지 한 번만 알려 주세요. 예: "닭가슴살 44g이 아니라 단백질 44g".',
      updates: [],
    }
  }

  const nextProtein = protein ? roundMacro(protein[1]) : target.proteinG
  const nextCarb = carb ? roundMacro(carb[1]) : target.carbG
  const nextFat = target.fatG
  const nextKcal = kcal
    ? Math.round(Number(kcal[1]))
    : Math.round(nextCarb * 4 + nextProtein * 4 + nextFat * 9)
  const changedParts = [
    protein ? `단백질 ${nextProtein}g` : null,
    carb ? `탄수 ${nextCarb}g` : null,
    kcal ? `${nextKcal}kcal` : null,
  ].filter(Boolean)
  const phrase = before.replace(/(?:은|는|이|가|을|를)$/, '').trim()
  const nextName = (() => {
    if (!protein || !ingredient) return target.mealName
    const replacement = `${ingredient} (단백질 ${nextProtein}g 기준)`
    if (phrase) {
      const pattern = phrase
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s*')
      const regex = new RegExp(pattern)
      if (regex.test(target.mealName)) return target.mealName.replace(regex, replacement)
    }
    if (target.mealName.includes(ingredient)) {
      return target.mealName.replace(ingredient, replacement)
    }
    return replacement
  })()

  return {
    note: `아, ${phrase || ingredient || target.mealName}이 아니라 ${changedParts.join('·')} 기준이었네요. 새로 추가하지 않고 방금 기록만 바로잡았어요.`,
    updates: [
      {
        target: target.mealName,
        name: nextName,
        kcal: nextKcal,
        carb_g: nextCarb,
        protein_g: nextProtein,
        fat_g: nextFat,
      },
    ],
  }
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
  options?: { todayItems?: NutritionTodayItem[]; timeInfo?: NutritionKstTimeInfo },
): { reply: string; logs: NutritionLogDraft[]; updates: NutritionLogUpdateDraft[] } {
  const intro =
    reason === 'missing-key'
      ? '지금은 AI 연결이 없어서 기본 계산으로 볼게요.'
      : reason === 'quota'
        ? '지금은 AI 이용량이 잠시 많아서 기본 계산으로 볼게요.'
        : '지금은 AI 응답이 불안정해서 기본 계산으로 볼게요.'
  const trainingType = training?.trainingType ?? '휴식'
  const distanceKm = training?.distanceKm ?? 0
  const restDay = distanceKm <= 0 || trainingType === '휴식'
  const clause = naturalTrainingClause(training)
  const intent = classifyNutritionIntent(message)
  const windDown = options?.timeInfo?.isLateNight === true || looksLikeWindingDown(message)
  const todayItems = options?.todayItems ?? []

  const windDownLine =
    '지금 시간에는 추가 섭취 없이 오늘 식단은 여기서 마무리하고 푹 주무시는 게 감량에 훨씬 유리해요. 오늘 부족한 단백질·영양은 내일 첫 끼에서 자연스럽게 채우면 돼요.'
  const commentLine = windDown
    ? windDownLine
    : restDay
      ? '오늘은 휴식일이니 남은 한도까지 억지로 채우지 말고 단백질만 조금 더 챙기면 돼요.'
      : '오늘 훈련량이 있으니 남은 한도에서 단백질 위주로 드시면 돼요.'

  const segments = splitFoodSegments(message)
  const correctionSegments = segments.filter((segment) => CORRECTION_CLAUSE_PATTERN.test(segment))
  const newFoodSegments = segments.filter((segment) => !CORRECTION_CLAUSE_PATTERN.test(segment))
  const foodRows = newFoodSegments.flatMap((segment) => matchFoodRowsInSegment(segment))

  const correction =
    correctionSegments.length > 0
      ? buildRuleBasedCorrection(correctionSegments.join(' '), todayItems)
      : looksLikeCorrection(message) && foodRows.length === 0
        ? buildRuleBasedCorrection(message, todayItems)
        : null

  const asksMenu = intent === 'menu_request' && !windDown && foodRows.length === 0 && !correction
  if (asksMenu) {
    const lowCarb = summary.remainCarbMax <= 80
    const delivery = /배달/.test(message)
    const menus = delivery
      ? lowCarb
        ? '① 광어·연어 사시미 200g(간장·와사비, 약 250kcal·단백질 40g) ② 구운 치킨 반 마리(소스 찍먹, 약 450kcal·단백질 50g) ③ 보쌈 살코기 1인분+쌈채소(약 420kcal·단백질 38g)'
        : '① 서브웨이 로스트치킨 15cm(위트, 오일·소금·후추, 약 320kcal·탄수 40g·단백질 25g) ② 소고기 쌀국수(숙주·고기 추가, 면 1/2, 약 430kcal·탄수 45g·단백질 28g) ③ 설렁탕(고기·건더기 위주+밥 반 공기, 약 480kcal·탄수 40g·단백질 28g) ④ 연어 포케(현미밥 반, 약 450kcal·탄수 42g·단백질 30g)'
      : lowCarb
        ? '① 돼지고기 앞다리 150g+쌈채소 ② 구운 두부 100g+닭가슴살 100g 샐러드'
        : '① 밥 반 공기+계란 2개+데친 채소 ② 고구마 1개+닭가슴살 100g'
    return {
      reply: `${clause} 남은 한도(약 ${summary.remainKcal}kcal, 탄수 최대 ${summary.remainCarbMax}g, 단백질 최소 ${summary.remainProteinMin}g) 안에서 ${menus}\n\n${intro}`,
      logs: [],
      updates: [],
    }
  }

  if (windDown && intent === 'menu_request' && foodRows.length === 0 && !correction) {
    return {
      reply: `지금 시간에는 메뉴를 추천하지 않을게요. 추가 섭취 없이 오늘 식단은 여기서 마무리하고 푹 주무시는 게 감량에 훨씬 유리해요. 정말 배고파서 못 참겠다면 물·제로음료 정도로 넘기고, 정말 필요할 때만 프로틴 1스쿱으로 최소한만 드세요. 오늘 부족한 단백질·영양은 내일 첫 끼에서 자연스럽게 채우면 돼요.\n\n${intro}`,
      logs: [],
      updates: [],
    }
  }

  const logs: NutritionLogDraft[] = foodRows.map((food) => ({
    name: food.name,
    kcal: Math.round(food.kcal),
    carb_g: Math.round(food.carb * 10) / 10,
    protein_g: Math.round(food.protein * 10) / 10,
    fat_g: Math.round(food.fat * 10) / 10,
  }))

  const asksQuestion = /살|뺄|빼|찌|적자|칼로리|괜찮|많아|적어|부족|넘|왜|어떻게|어때|\?/.test(message)
  const parts: string[] = []
  if (correction) parts.push(correction.note)

  if (logs.length > 0) {
    const added = logs.reduce(
      (sum, food) => ({
        carbs_g: sum.carbs_g + food.carb_g,
        protein_g: sum.protein_g + food.protein_g,
        fat_g: sum.fat_g + food.fat_g,
        kcal: sum.kcal + food.kcal,
      }),
      { carbs_g: 0, protein_g: 0, fat_g: 0, kcal: 0 },
    )
    const names = logs.map((food) => food.name).join(', ')
    parts.push(
      `${names} 기준으로 탄수 약 ${Math.round(added.carbs_g * 10) / 10}g, 단백질 약 ${Math.round(added.protein_g * 10) / 10}g, ${Math.round(added.kcal)}kcal로 하나씩 기록했어요.`,
    )
  }

  if (correction || logs.length > 0) {
    if (asksQuestion) {
      if (/탄수/.test(message)) {
        parts.push(
          restDay
            ? `탄수 목표가 높게 보이는 건 훈련량 기준으로 계산됐기 때문이에요. 오늘처럼 쉬는 날엔 남은 탄수 ${summary.remainCarbMin}g까지 억지로 채우지 않아도 돼요.`
            : `탄수 목표는 오늘 훈련량을 기준으로 잡힌 거예요. 지금은 남은 ${summary.remainCarbMin}g을 다 채우기보다 단백질 위주로 드시면 돼요.`,
        )
      }
      if (/살|뺄|빼|찌|적자|칼로리/.test(message)) {
        parts.push(
          windDown
            ? windDownLine
            : restDay
              ? `오늘은 휴식일이라 남은 칼로리 ${summary.remainKcal}kcal를 다 드실 필요 없어요. 지금처럼 단백질만 가볍게 더 채우고 일찍 주무시면 그대로 적자가 쌓여 살이 빠집니다.`
              : `${clause} 운동으로 소모한 칼로리를 식단에 다시 더하지 말고, 정해진 ${profile.targetKcal}kcal 안에서 단백질 위주로 드시면 감량 적자가 그대로 유지됩니다.`,
        )
      }
      if (!/살|뺄|빼|찌|적자|칼로리|탄수/.test(message)) {
        parts.push(commentLine)
      }
    } else {
      parts.push(commentLine)
    }
    return { reply: `${parts.join('\n')}\n\n${intro}`, logs, updates: correction?.updates ?? [] }
  }

  if (VAGUE_FOOD.test(message) && !/\d/.test(message) && intent !== 'question') {
    return {
      reply: `${intro} 무슨 종류였고 몇 조각 또는 몇 g이었는지만 알려 주세요. 피자 1조각은 보통 탄수 30~40g, 단백질 10~14g 정도입니다.`,
      logs: [],
      updates: [],
    }
  }

  if (intent === 'question' || asksQuestion) {
    if (/탄수/.test(message)) {
      parts.push(
        restDay
          ? `탄수 목표가 높게 보이는 건 훈련량 기준으로 계산됐기 때문이에요. 오늘처럼 쉬는 날엔 남은 탄수 ${summary.remainCarbMin}g까지 억지로 채우지 않아도 돼요.`
          : `탄수 목표는 오늘 훈련량을 기준으로 잡힌 거예요. 지금은 남은 ${summary.remainCarbMin}g을 다 채우기보다 단백질 위주로 드시면 돼요.`,
      )
    }
    if (/살|뺄|빼|찌|적자|칼로리/.test(message)) {
      parts.push(
        windDown
          ? windDownLine
          : restDay
            ? `오늘은 휴식일이라 남은 칼로리 ${summary.remainKcal}kcal를 다 드실 필요 없어요. 지금처럼 단백질만 가볍게 더 채우고 일찍 주무시면 그대로 적자가 쌓여 살이 빠집니다.`
            : `${clause} 운동으로 소모한 칼로리를 식단에 다시 더하지 말고, 정해진 ${profile.targetKcal}kcal 안에서 단백질 위주로 드시면 감량 적자가 그대로 유지됩니다.`,
      )
    }
    if (parts.length === 0) {
      parts.push(
        windDown
          ? windDownLine
          : restDay
            ? '오늘은 러닝 기록이 없는 휴식일이라 남은 한도를 다 채우실 필요 없어요. 지금 페이스면 적자가 잘 쌓이고 있으니 단백질만 조금 보충하고 마무리하세요.'
            : `${clause} 남은 한도 안에서 단백질 위주로 드시면 감량 흐름 그대로 갑니다.`,
      )
    }
    return { reply: `${parts.slice(0, 3).join('\n')}\n\n${intro}`, logs: [], updates: [] }
  }

  return {
    reply: `${intro} 음식 이름과 양을 같이 적어 주세요. 남은 한도는 약 ${summary.remainKcal}kcal, 단백질 최소 ${summary.remainProteinMin}g입니다.`,
    logs: [],
    updates: [],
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
