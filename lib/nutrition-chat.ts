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
]

export function buildNutritionCoachSystemPrompt(profile: NutritionChatProfile): string {
  return [
    '당신은 원스텝 트레이닝센터의 다정하고 전문적인 러닝 영양 코치입니다.',
    '한국 음식 기준으로 회원이 먹은 음식의 대략적인 탄수화물(g), 단백질(g), 지방(g), 칼로리(kcal)를 추정하세요.',
    '오늘 목표 대비 남은 섭취량, 다음 끼니 추천, 짧은 피드백을 읽기 쉽게 답하세요.',
    '의학적 진단이나 극단적인 제한은 하지 말고, 교육용 참고 범위라고 짧게 밝혀 주세요.',
    '답변은 한국어로, 6문장 안팎으로 짧게 작성하세요.',
    '',
    '현재 회원 계산기 정보:',
    `- 키: ${profile.heightCm != null ? `${profile.heightCm}cm` : '미입력'}`,
    `- 체중: ${profile.weightKg}kg`,
    `- BMI: ${profile.bmi != null ? profile.bmi.toFixed(1) : '계산 불가'}`,
    `- 운동 강도: ${profile.intensityLabel}`,
    `- 다이어트 여부: ${profile.diet ? '다이어트 중' : '일반 훈련'}`,
    `- 러닝 시간대: ${profile.runTimeLabel}`,
    `- 식사 횟수: ${profile.mealsLabel}`,
    `- 일일 목표 탄수화물: ${profile.carbTargetMinG}–${profile.carbTargetMaxG}g`,
    `- 일일 단백질 범위: ${profile.proteinMinG}–${profile.proteinMaxG}g`,
  ].join('\n')
}

export function buildRuleBasedNutritionReply(
  message: string,
  profile: NutritionChatProfile,
  reason: 'missing-key' | 'quota' | 'unavailable',
): string {
  const matched = FOOD_HINTS.filter((food) => food.pattern.test(message))
  const carbMid = Math.round((profile.carbTargetMinG + profile.carbTargetMaxG) / 2)
  const intro =
    reason === 'missing-key'
      ? '지금은 AI 연결 키가 없어 기본 코칭으로 안내할게요.'
      : reason === 'quota'
        ? '지금은 AI 무료 이용량이 잠시 가득 차서 기본 코칭으로 안내할게요.'
        : '지금은 AI 응답이 불안정해서 기본 코칭으로 안내할게요.'

  const foodLine =
    matched.length > 0
      ? `입력하신 내용 기준으로 ${matched
          .map(
            (food) =>
              `${food.name}: 대략 탄수 ${food.carb}g, 단백질 ${food.protein}g, 지방 ${food.fat}g, ${food.kcal}kcal`,
          )
          .join(' / ')}로 보면 됩니다.`
      : '음식 이름과 양을 함께 적어 주시면 탄수화물·단백질을 더 가깝게 맞춰 볼게요.'

  const dinner =
    profile.diet
      ? '다이어트 중이라면 저녁은 밥 양을 한쪽으로 몰지 말고, 단백질 반찬과 채소를 먼저 챙기세요.'
      : `${profile.runTimeLabel} 러닝 기준으로 다음 끼니는 탄수화물을 목표 범위 안에서 나눠 드시면 회복에 도움이 됩니다.`

  const snack = profile.diet
    ? '간식은 바나나 1개나 삶은 계란처럼 양이 분명한 음식이 관리하기 쉽습니다.'
    : '훈련 전후 간식은 바나나, 고구마처럼 소화가 쉬운 탄수화물이 무난합니다.'

  return [
    intro,
    `오늘 목표 탄수화물은 ${profile.carbTargetMinG}–${profile.carbTargetMaxG}g, 단백질은 ${profile.proteinMinG}–${profile.proteinMaxG}g입니다. 중간값은 탄수 약 ${carbMid}g입니다.`,
    foodLine,
    dinner,
    snack,
    '이 안내는 교육용 참고이며, 몸 상태에 따라 조절해 주세요.',
  ].join('\n')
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
