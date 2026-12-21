'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/actions/auth'
import { canAddBodyRecordFor } from '@/lib/auth/member-access'
import {
  DEFAULT_MEMBER_PROTEIN_SETTINGS,
  type MemberProteinSettings,
  type ProteinGoalMode,
} from '@/lib/member-body-protein'
import {
  normalizeNutritionInput,
  type BodyNutritionInput,
  type MemberBodyRecordNutrition,
} from '@/lib/member-body-nutrition'
import {
  normalizeWellnessInput,
  parseWellnessField,
  type BodyWellnessInput,
  type MemberBodyRecordWellness,
  CONDITION_CHOICES,
  FATIGUE_CHOICES,
  MEAL_STATUS_CHOICES,
  MUSCLE_SORENESS_CHOICES,
  PAIN_AREA_CHOICES,
  SLEEP_HOUR_CHOICES,
} from '@/lib/member-body-wellness'
import { isBootstrapBodyRecord } from '@/lib/member-body-record-utils'
import {
  calculateWeightDeltaKg,
  calculateHeightDeltaFromRecords,
  type WeightRecordPoint,
} from '@/lib/member-weight-delta'
import { calculateMemberBmi, roundBodyMetric } from '@/lib/member-utils'
import { getKstDateKey } from '@/lib/member-backup/kst-date'
import { createStaffDataClient } from '@/lib/supabase/staff-data-client'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { isMonthlyPlanPackage } from '@/lib/session-package-utils'

export type MemberBodyRecord = {
  id: string
  member_id: string
  recorded_at: string
  weight_kg: number
  height_cm: number | null
  /** 최대 시속(km/h) — 스태프 전용, 포털 비노출 */
  max_speed_kmh: number | null
  note: string | null
  created_at: string
} & MemberBodyRecordWellness &
  MemberBodyRecordNutrition

const BASIC_SELECT_CORE =
  'id, member_id, recorded_at, weight_kg, height_cm, note, created_at'

const BASIC_SELECT = `${BASIC_SELECT_CORE}, max_speed_kmh`

const WELLNESS_SELECT =
  `${BASIC_SELECT}, sleep_hours, condition, fatigue, muscle_soreness, pain_area, meal_status`

const WELLNESS_WITH_PAIN_SELECT =
  `${WELLNESS_SELECT}, pain_level, pain_area_note`

const NUTRITION_SELECT =
  `${WELLNESS_SELECT}, protein_status, protein_target_g, protein_intake_g, protein_goal_multiplier, protein_intake_by_slot, post_workout_meal_status, hydration_status, supplement_status, nutrition_note`

const FULL_SELECT =
  `${WELLNESS_WITH_PAIN_SELECT}, protein_status, protein_target_g, protein_intake_g, protein_goal_multiplier, protein_intake_by_slot, post_workout_meal_status, hydration_status, supplement_status, nutrition_note`

const FULL_SELECT_WITHOUT_PROTEIN_SLOTS =
  `${WELLNESS_WITH_PAIN_SELECT}, protein_status, protein_target_g, protein_intake_g, protein_goal_multiplier, post_workout_meal_status, hydration_status, supplement_status, nutrition_note`

const BODY_RECORD_SELECT = FULL_SELECT

function stripMaxSpeedFromSelect(select: string) {
  return select
    .replace(/,\s*max_speed_kmh/gi, '')
    .replace(/max_speed_kmh\s*,\s*/gi, '')
}

function isMissingMaxSpeedColumn(message: string | undefined) {
  if (!message) return false
  return message.toLowerCase().includes('max_speed_kmh')
}

function isMissingNutritionColumns(message: string | undefined) {
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('protein_status') ||
    lower.includes('protein_target_g') ||
    lower.includes('protein_intake_g') ||
    lower.includes('protein_goal_multiplier') ||
    lower.includes('post_workout_meal_status') ||
    lower.includes('hydration_status') ||
    lower.includes('supplement_status') ||
    lower.includes('nutrition_note')
  )
}

function isMissingProteinIntakeBySlotColumn(message: string | undefined) {
  if (!message) return false
  return message.toLowerCase().includes('protein_intake_by_slot')
}

function isMissingWellnessColumns(message: string | undefined) {
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    lower.includes('sleep_hours') ||
    lower.includes('muscle_soreness') ||
    lower.includes('meal_status') ||
    lower.includes('condition') ||
    lower.includes('fatigue') ||
    lower.includes('pain_area') ||
    (lower.includes('column') && lower.includes('does not exist'))
  )
}

function isMissingPainDetailColumns(message: string | undefined) {
  if (!message) return false
  const lower = message.toLowerCase()
  return lower.includes('pain_level') || lower.includes('pain_area_note')
}

function isMissingExtendedBodyColumns(message: string | undefined) {
  return isMissingNutritionColumns(message) || isMissingWellnessColumns(message)
}

type BodyRecordSaveTier = 'full' | 'wellness' | 'basic'

function selectForTier(tier: BodyRecordSaveTier, options?: { includePainDetail?: boolean }) {
  const includePainDetail = options?.includePainDetail !== false
  switch (tier) {
    case 'full':
      return includePainDetail ? FULL_SELECT : NUTRITION_SELECT
    case 'wellness':
      return includePainDetail ? WELLNESS_WITH_PAIN_SELECT : WELLNESS_SELECT
    default:
      return BASIC_SELECT
  }
}

function wellnessPayload(input?: BodyWellnessInput, options?: { includePainDetail?: boolean }) {
  const normalized = normalizeWellnessInput(input)
  const base = {
    sleep_hours: normalized.sleep_hours,
    condition: normalized.condition,
    fatigue: normalized.fatigue,
    muscle_soreness: normalized.muscle_soreness,
    pain_area: normalized.pain_area,
    meal_status: normalized.meal_status,
  }
  if (options?.includePainDetail === false) return base
  return {
    ...base,
    pain_level: normalized.pain_level,
    pain_area_note: normalized.pain_area_note,
  }
}

function nutritionPayload(
  input?: BodyNutritionInput,
  options?: { weightKg?: number; proteinSettings?: Partial<MemberProteinSettings> },
) {
  const nutrition = normalizeNutritionInput(input, options)
  return {
    protein_status: nutrition.protein_status,
    protein_target_g: nutrition.protein_target_g,
    protein_intake_g: nutrition.protein_intake_g,
    protein_intake_by_slot: nutrition.protein_intake_by_slot,
    protein_goal_multiplier: nutrition.protein_goal_multiplier,
    post_workout_meal_status: nutrition.post_workout_meal_status,
    hydration_status: nutrition.hydration_status,
    supplement_status: nutrition.supplement_status,
    nutrition_note: nutrition.nutrition_note,
  }
}

function payloadForTier(
  tier: BodyRecordSaveTier,
  base: { weight_kg: number; height_cm: number | null; max_speed_kmh?: number | null },
  wellness?: BodyWellnessInput,
  nutrition?: BodyNutritionInput,
  proteinSettings?: Partial<MemberProteinSettings>,
  options?: { includePainDetail?: boolean },
) {
  switch (tier) {
    case 'full':
      return {
        ...base,
        ...wellnessPayload(wellness, options),
        ...nutritionPayload(nutrition, {
          weightKg: base.weight_kg,
          proteinSettings,
        }),
      }
    case 'wellness':
      return { ...base, ...wellnessPayload(wellness, options) }
    default:
      return base
  }
}

function migrationHintForTier(tier: BodyRecordSaveTier): string | undefined {
  switch (tier) {
    case 'wellness':
      return 'supabase/add-member-body-nutrition-fields.sql'
    case 'basic':
      return 'supabase/add-member-body-wellness-fields.sql'
    default:
      return undefined
  }
}

function parseNutritionRow(row: Record<string, unknown>): MemberBodyRecordNutrition {
  return normalizeNutritionInput({
    protein_status: row.protein_status as BodyNutritionInput['protein_status'],
    protein_target_g: row.protein_target_g as number | null | undefined,
    protein_intake_g: row.protein_intake_g as number | null | undefined,
    protein_intake_by_slot: row.protein_intake_by_slot as BodyNutritionInput['protein_intake_by_slot'],
    protein_goal_multiplier: row.protein_goal_multiplier as number | null | undefined,
    post_workout_meal_status:
      row.post_workout_meal_status as BodyNutritionInput['post_workout_meal_status'],
    hydration_status: row.hydration_status as BodyNutritionInput['hydration_status'],
    supplement_status: row.supplement_status as BodyNutritionInput['supplement_status'],
    nutrition_note: row.nutrition_note as string | null | undefined,
  })
}

function parseWellnessRow(row: Record<string, unknown>): MemberBodyRecordWellness {
  const painArea = parseWellnessField(row.pain_area, PAIN_AREA_CHOICES)
  const painLevelRaw = row.pain_level
  const painLevel =
    painArea && painArea !== 'none' && painLevelRaw != null
      ? Number(painLevelRaw)
      : null

  return {
    sleep_hours: parseWellnessField(row.sleep_hours, SLEEP_HOUR_CHOICES),
    condition: parseWellnessField(row.condition, CONDITION_CHOICES),
    fatigue: parseWellnessField(row.fatigue, FATIGUE_CHOICES),
    muscle_soreness: parseWellnessField(row.muscle_soreness, MUSCLE_SORENESS_CHOICES),
    pain_area: painArea,
    pain_level:
      painLevel != null && Number.isFinite(painLevel) && painLevel >= 1 && painLevel <= 10
        ? Math.round(painLevel)
        : null,
    pain_area_note:
      painArea === 'other' && typeof row.pain_area_note === 'string'
        ? row.pain_area_note.trim() || null
        : null,
    meal_status: parseWellnessField(row.meal_status, MEAL_STATUS_CHOICES),
  }
}

function parseExtendedBodyRow(
  row: Record<string, unknown>,
): MemberBodyRecordWellness & MemberBodyRecordNutrition {
  return {
    ...parseWellnessRow(row),
    ...parseNutritionRow(row),
  }
}

function isMissingBodyRecordsTable(message: string | undefined, code?: string) {
  if (!message) return false
  const lower = message.toLowerCase()
  return (
    code === 'PGRST205' ||
    lower.includes('member_body_records') ||
    (lower.includes('relation') && lower.includes('does not exist'))
  )
}

function normalizeRecord(row: Record<string, unknown>): MemberBodyRecord {
  return {
    id: String(row.id),
    member_id: String(row.member_id),
    recorded_at: String(row.recorded_at),
    weight_kg: roundBodyMetric(row.weight_kg as number | string) ?? Number(row.weight_kg),
    height_cm:
      row.height_cm != null
        ? roundBodyMetric(row.height_cm as number | string)
        : null,
    max_speed_kmh:
      row.max_speed_kmh != null && Number.isFinite(Number(row.max_speed_kmh))
        ? Number((Number(row.max_speed_kmh)).toFixed(1))
        : null,
    note: (row.note as string | null | undefined) ?? null,
    created_at: String(row.created_at),
    ...parseExtendedBodyRow(row),
  }
}

async function queryMemberBodyRecords(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  memberId: string,
) {
  const run = (select: string) =>
    supabase
      .from('member_body_records')
      .select(select)
      .eq('member_id', memberId)
      .order('recorded_at', { ascending: true })
      .order('created_at', { ascending: true })
      .limit(120)

  let selectTier: BodyRecordSaveTier = 'full'
  let { data, error } = await run(FULL_SELECT)
  if (error && isMissingMaxSpeedColumn(error.message)) {
    const retry = await run(stripMaxSpeedFromSelect(FULL_SELECT))
    data = retry.data
    error = retry.error
  }
  if (error && isMissingProteinIntakeBySlotColumn(error.message)) {
    const retry = await run(FULL_SELECT_WITHOUT_PROTEIN_SLOTS)
    data = retry.data
    error = retry.error
    if (error && isMissingMaxSpeedColumn(error.message)) {
      const retry2 = await run(stripMaxSpeedFromSelect(FULL_SELECT_WITHOUT_PROTEIN_SLOTS))
      data = retry2.data
      error = retry2.error
    }
  }
  if (error && isMissingNutritionColumns(error.message)) {
    selectTier = 'wellness'
    const retry = await run(WELLNESS_WITH_PAIN_SELECT)
    data = retry.data
    error = retry.error
    if (error && isMissingMaxSpeedColumn(error.message)) {
      const retry2 = await run(stripMaxSpeedFromSelect(WELLNESS_WITH_PAIN_SELECT))
      data = retry2.data
      error = retry2.error
    }
  }
  if (error && isMissingPainDetailColumns(error.message)) {
    const retry = await run(WELLNESS_SELECT)
    data = retry.data
    error = retry.error
    if (error && isMissingMaxSpeedColumn(error.message)) {
      const retry2 = await run(stripMaxSpeedFromSelect(WELLNESS_SELECT))
      data = retry2.data
      error = retry2.error
    }
  }
  if (error && isMissingWellnessColumns(error.message)) {
    selectTier = 'basic'
    const retry = await run(BASIC_SELECT)
    data = retry.data
    error = retry.error
    if (error && isMissingMaxSpeedColumn(error.message)) {
      const retry2 = await run(BASIC_SELECT_CORE)
      data = retry2.data
      error = retry2.error
    }
  }

  return { data, error, selectTier }
}

async function persistMemberBodyRecord(
  supabase: Awaited<ReturnType<typeof memberBodyWriteClient>>,
  params: {
    memberId: string
    recordedAt: string
    existingId?: string
    basePayload: {
      weight_kg: number
      height_cm: number | null
      max_speed_kmh?: number | null
    }
    wellness?: BodyWellnessInput
    nutrition?: BodyNutritionInput
    proteinSettings?: Partial<MemberProteinSettings>
  },
): Promise<{
  record?: MemberBodyRecord
  error?: string
  migrationHint?: string
}> {
  const tiers: BodyRecordSaveTier[] = ['full', 'wellness', 'basic']
  const painDetailAttempts = [true, false] as const

  for (const tier of tiers) {
    for (const includePainDetail of painDetailAttempts) {
      if (tier === 'basic' && !includePainDetail) continue

      const payload = payloadForTier(
        tier,
        params.basePayload,
        params.wellness,
        params.nutrition,
        params.proteinSettings,
        tier === 'basic' ? undefined : { includePainDetail },
      )
      const select = selectForTier(tier, tier === 'basic' ? undefined : { includePainDetail })

      const runPersist = async (body: Record<string, unknown>, selectClause: string) =>
        params.existingId
          ? await supabase
              .from('member_body_records')
              .update(body)
              .eq('id', params.existingId)
              .select(selectClause)
              .single()
          : await supabase
              .from('member_body_records')
              .insert({
                member_id: params.memberId,
                recorded_at: params.recordedAt,
                ...body,
              })
              .select(selectClause)
              .single()

      let result = await runPersist(payload, select)

      if (result.error && isMissingMaxSpeedColumn(result.error.message)) {
        const { max_speed_kmh: _removed, ...withoutSpeed } = payload
        result = await runPersist(withoutSpeed, stripMaxSpeedFromSelect(select))
        if (!result.error && result.data) {
          const saved = normalizeRecord(result.data as Record<string, unknown>)
          return {
            record: saved,
            migrationHint: 'supabase/add-member-body-max-speed.sql',
          }
        }
      }

      if (
        result.error &&
        isMissingProteinIntakeBySlotColumn(result.error.message) &&
        'protein_intake_by_slot' in payload
      ) {
        const { protein_intake_by_slot: _removed, ...fallbackPayload } = payload
        result = await runPersist(fallbackPayload, select)
        if (!result.error && result.data) {
          const saved = normalizeRecord(result.data as Record<string, unknown>)
          return {
            record: saved,
            migrationHint:
              'supabase/add-member-protein-intake-by-slot.sql (protein-slots)',
          }
        }
      }

      if (!result.error && result.data) {
        const saved = normalizeRecord(result.data as Record<string, unknown>)
        const migrationHint =
          !includePainDetail && tier !== 'basic'
            ? 'supabase/add-member-pain-detail-fields.sql (pain-detail)'
            : migrationHintForTier(tier)
        return migrationHint ? { record: saved, migrationHint } : { record: saved }
      }

      if (
        includePainDetail &&
        tier !== 'basic' &&
        isMissingPainDetailColumns(result.error?.message)
      ) {
        continue
      }

      if (!isMissingExtendedBodyColumns(result.error?.message)) {
        return { error: result.error?.message ?? '기록 저장에 실패했습니다.' }
      }
      break
    }
  }

  return { error: '기록 저장에 실패했습니다.' }
}

function createBootstrapRecord(
  memberId: string,
  fallback: {
    weight_kg: number | null
    height_cm?: number | null
    registered_at: string
    body_baseline_recorded_at?: string | null
  },
): MemberBodyRecord | null {
  if (!fallback.weight_kg || fallback.weight_kg <= 0) return null
  const weight = roundBodyMetric(fallback.weight_kg) ?? Number(fallback.weight_kg)
  const baselineDate = (
    fallback.body_baseline_recorded_at ?? fallback.registered_at
  ).split('T')[0]
  return {
    id: `bootstrap-${memberId}`,
    member_id: memberId,
    recorded_at: baselineDate,
    weight_kg: weight,
    height_cm: fallback.height_cm != null ? roundBodyMetric(fallback.height_cm) : null,
    max_speed_kmh: null,
    note: '신체정보 초기 설정',
    created_at: fallback.registered_at,
    sleep_hours: null,
    condition: null,
    fatigue: null,
    muscle_soreness: null,
    pain_area: null,
    pain_level: null,
    pain_area_note: null,
    meal_status: null,
    protein_status: null,
    protein_target_g: null,
    protein_intake_g: null,
    protein_intake_by_slot: null,
    protein_goal_multiplier: null,
    post_workout_meal_status: null,
    hydration_status: null,
    supplement_status: null,
    nutrition_note: null,
  }
}

const PROTEIN_GOAL_MODES: ProteinGoalMode[] = [
  'basic',
  'training',
  'high_intensity',
  'recovery',
  'weight_loss',
]

function parseProteinGoalMode(value: unknown): ProteinGoalMode {
  return typeof value === 'string' &&
    PROTEIN_GOAL_MODES.includes(value as ProteinGoalMode)
    ? (value as ProteinGoalMode)
    : DEFAULT_MEMBER_PROTEIN_SETTINGS.protein_goal_mode
}

/** 선수별 단백질 목표 설정 (members 테이블, 없으면 기본값) */
export async function getMemberProteinSettings(
  memberId: string,
): Promise<MemberProteinSettings> {
  const supabase = await createStaffDataClient()
  const { data, error } = await supabase
    .from('members')
    .select('protein_goal_multiplier, protein_goal_mode')
    .eq('id', memberId)
    .maybeSingle()

  if (error || !data) {
    return { ...DEFAULT_MEMBER_PROTEIN_SETTINGS }
  }

  const multiplier = Number(data.protein_goal_multiplier)
  return {
    protein_goal_multiplier:
      Number.isFinite(multiplier) && multiplier > 0
        ? multiplier
        : DEFAULT_MEMBER_PROTEIN_SETTINGS.protein_goal_multiplier,
    protein_goal_mode: parseProteinGoalMode(data.protein_goal_mode),
  }
}

/** DB 기록과 합쳐 신체정보 초기 설정(가상) 기록을 항상 유지 */
function mergeWithBootstrapRecord(
  records: MemberBodyRecord[],
  memberId: string,
  fallback?: {
    weight_kg: number | null
    height_cm?: number | null
    registered_at: string
    body_baseline_recorded_at?: string | null
  },
): MemberBodyRecord[] {
  const bootstrap = fallback ? createBootstrapRecord(memberId, fallback) : null
  const withoutBootstrap = records.filter((record) => !record.id.startsWith('bootstrap-'))
  if (!bootstrap) return withoutBootstrap

  return [...withoutBootstrap, bootstrap].sort((a, b) => {
    const dateCmp = a.recorded_at.localeCompare(b.recorded_at)
    if (dateCmp !== 0) return dateCmp
    if (a.id.startsWith('bootstrap-')) return -1
    if (b.id.startsWith('bootstrap-')) return 1
    return a.created_at.localeCompare(b.created_at)
  })
}

async function assertCanViewBodyRecords(memberId: string): Promise<{ error?: string }> {
  const allowed = await canAddBodyRecordFor(memberId)
  if (!allowed) return { error: '권한이 없습니다.' }
  return {}
}

export async function getMemberBodyRecords(
  memberId: string,
  fallback?: {
    weight_kg: number | null
    height_cm?: number | null
    registered_at: string
    body_baseline_recorded_at?: string | null
  },
): Promise<{
  records: MemberBodyRecord[]
  tableReady: boolean
  wellnessColumnsReady: boolean
  nutritionColumnsReady: boolean
}> {
  const access = await assertCanViewBodyRecords(memberId)
  if (access.error) {
    return {
      records: [],
      tableReady: true,
      wellnessColumnsReady: false,
      nutritionColumnsReady: false,
    }
  }

  const supabase = await createStaffDataClient()
  const { data, error, selectTier } = await queryMemberBodyRecords(supabase, memberId)

  if (error && isMissingBodyRecordsTable(error.message, error.code)) {
    return {
      records: mergeWithBootstrapRecord([], memberId, fallback),
      tableReady: false,
      wellnessColumnsReady: false,
      nutritionColumnsReady: false,
    }
  }

  if (error) {
    console.error('getMemberBodyRecords:', error)
    return {
      records: mergeWithBootstrapRecord([], memberId, fallback),
      tableReady: true,
      wellnessColumnsReady: false,
      nutritionColumnsReady: false,
    }
  }

  return {
    records: mergeWithBootstrapRecord(
      (data ?? []).map(normalizeRecord),
      memberId,
      fallback,
    ),
    tableReady: true,
    wellnessColumnsReady: selectTier === 'full' || selectTier === 'wellness',
    nutritionColumnsReady: selectTier === 'full',
  }
}

async function memberBodyWriteClient() {
  try {
    return createServiceRoleClient()
  } catch {
    return await createStaffDataClient()
  }
}

/** 회원 프로필에 적힌 키를 갱신. 탄수화물 계산기에서 회원별로 유지한다. */
export async function saveMemberProfileHeight(
  memberId: string,
  heightCm: number,
): Promise<{ error?: string }> {
  const allowed = await canAddBodyRecordFor(memberId)
  if (!allowed) return { error: '권한이 없습니다.' }

  const height = roundBodyMetric(heightCm)
  if (height == null || height < 120 || height > 220) {
    return { error: '키를 올바르게 입력해주세요.' }
  }

  const supabase = await memberBodyWriteClient()
  const { data: memberRow } = await supabase
    .from('members')
    .select('weight_kg')
    .eq('id', memberId)
    .maybeSingle()

  const { error } = await supabase
    .from('members')
    .update({
      height_cm: height,
      bmi: calculateMemberBmi(height, memberRow?.weight_kg as number | string | null),
    })
    .eq('id', memberId)

  if (error) return { error: error.message }

  revalidatePath('/dashboard/my')
  revalidatePath(`/dashboard/members/${memberId}`)
  return {}
}

export async function addMemberBodyRecord(
  memberId: string,
  weightKg: number,
  options?: {
    recordedAt?: string
    heightCm?: number | null
    maxSpeedKmh?: number | null
    wellness?: BodyWellnessInput
    nutrition?: BodyNutritionInput
    proteinSettings?: Partial<MemberProteinSettings>
    /** 수업현황 체중 입력 등 — 클라이언트 상태가 있어 전체 갱신 생략 */
    skipDashboardRevalidate?: boolean
  },
): Promise<{
  record?: MemberBodyRecord
  error?: string
  migrationHint?: string
  weightDeltaKg?: number | null
}> {
  const access = await canAddBodyRecordFor(memberId)
  if (!access) {
    return { error: '권한이 없습니다.' }
  }

  const weight = roundBodyMetric(weightKg)
  if (weight == null || weight >= 500) {
    return { error: '체중을 올바르게 입력해주세요.' }
  }

  const recordedAt = options?.recordedAt ?? getKstDateKey()
  const supabase = await memberBodyWriteClient()

  const existingLookup = await supabase
    .from('member_body_records')
    .select('id, height_cm, max_speed_kmh')
    .eq('member_id', memberId)
    .eq('recorded_at', recordedAt)
    .maybeSingle()

  let existingToday = existingLookup.data as
    | { id: string; height_cm: number | string | null; max_speed_kmh?: number | string | null }
    | null

  if (existingLookup.error && isMissingMaxSpeedColumn(existingLookup.error.message)) {
    const retry = await supabase
      .from('member_body_records')
      .select('id, height_cm')
      .eq('member_id', memberId)
      .eq('recorded_at', recordedAt)
      .maybeSingle()
    existingToday = retry.data
  } else if (existingLookup.error) {
    return { error: existingLookup.error.message }
  }

  let recordHeightCm =
    options?.heightCm != null ? roundBodyMetric(options.heightCm) : null

  if (recordHeightCm == null && existingToday?.height_cm != null) {
    recordHeightCm = roundBodyMetric(existingToday.height_cm as number | string)
  }

  if (recordHeightCm == null) {
    const { data: memberRow } = await supabase
      .from('members')
      .select('height_cm')
      .eq('id', memberId)
      .maybeSingle()
    if (memberRow?.height_cm != null) {
      recordHeightCm = roundBodyMetric(memberRow.height_cm as number | string)
    }
  }

  let recordMaxSpeedKmh: number | null | undefined = undefined
  if (options?.maxSpeedKmh !== undefined) {
    if (options.maxSpeedKmh == null) {
      recordMaxSpeedKmh = null
    } else {
      const parsed = Number(options.maxSpeedKmh)
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 100) {
        return { error: '최대 시속을 올바르게 입력해주세요. (예: 28.5)' }
      }
      recordMaxSpeedKmh = Number(parsed.toFixed(1))
    }
  } else if (existingToday?.max_speed_kmh != null) {
    recordMaxSpeedKmh = Number(existingToday.max_speed_kmh)
  }

  const { data: priorWeightRows } = await supabase
    .from('member_body_records')
    .select('recorded_at, weight_kg')
    .eq('member_id', memberId)
    .order('recorded_at', { ascending: true })

  const weightDeltaKg = calculateWeightDeltaKg(
    (priorWeightRows ?? []).map((row) => ({
      recorded_at: String(row.recorded_at),
      weight_kg: Number(row.weight_kg),
    })),
    recordedAt,
    weight,
  )

  const basePayload: {
    weight_kg: number
    height_cm: number | null
    max_speed_kmh?: number | null
  } = {
    weight_kg: weight,
    height_cm: recordHeightCm,
  }
  if (recordMaxSpeedKmh !== undefined) {
    basePayload.max_speed_kmh = recordMaxSpeedKmh
  }

  const proteinSettings =
    options?.proteinSettings ?? (await getMemberProteinSettings(memberId))

  const persistResult = await persistMemberBodyRecord(supabase, {
    memberId,
    recordedAt,
    existingId: existingToday?.id,
    basePayload,
    wellness: options?.wellness,
    nutrition: options?.nutrition,
    proteinSettings,
  })

  if (persistResult.error) {
    if (isMissingBodyRecordsTable(persistResult.error)) {
      return {
        error: '신체 기록 테이블이 없습니다.',
        migrationHint: 'supabase/add-member-body-records.sql',
      }
    }
    return { error: persistResult.error }
  }

  const saved = persistResult.record

  if (recordHeightCm != null && options?.heightCm != null) {
    const bmi = calculateMemberBmi(recordHeightCm, weight)
    await supabase
      .from('members')
      .update({
        height_cm: recordHeightCm,
        weight_kg: weight,
        ...(bmi != null ? { bmi } : {}),
      })
      .eq('id', memberId)
  } else {
    await supabase
      .from('members')
      .update({ weight_kg: weight })
      .eq('id', memberId)
  }

  if (!options?.skipDashboardRevalidate) {
    revalidatePath(`/dashboard/members/${memberId}`)
    revalidatePath(`/dashboard/members/${memberId}/body`)
    revalidatePath(`/dashboard/members/${memberId}/weight`)
    revalidatePath('/dashboard/members')
    revalidatePath('/dashboard/my')
    revalidatePath('/dashboard/running-portal')
    revalidatePath('/dashboard/lesson-status')
  }

  return {
    record: saved,
    migrationHint: persistResult.migrationHint,
    weightDeltaKg,
  }
}

/** 수업현황 선수 타일 — 해당 수업일 기준 체중 기록 */
export async function recordLessonStatusWeight(
  memberId: string,
  lessonDate: string,
  weightKg: number,
  heightCm?: number | null,
  maxSpeedKmh?: number | null,
): Promise<{
  error?: string
  migrationHint?: string
  weightDeltaKg?: number | null
  savedWeightKg?: number
  savedHeightCm?: number | null
  savedMaxSpeedKmh?: number | null
}> {
  const result = await addMemberBodyRecord(memberId, weightKg, {
    recordedAt: lessonDate,
    heightCm: heightCm ?? undefined,
    maxSpeedKmh,
    skipDashboardRevalidate: true,
  })
  if (result.error) {
    return { error: result.error, migrationHint: result.migrationHint }
  }
  return {
    weightDeltaKg: result.weightDeltaKg ?? null,
    savedWeightKg: roundBodyMetric(weightKg) ?? weightKg,
    savedHeightCm: result.record?.height_cm ?? heightCm ?? null,
    savedMaxSpeedKmh: result.record?.max_speed_kmh ?? maxSpeedKmh ?? null,
  }
}

export type LessonCompletionMemberInsightResult = {
  records: Array<{
    date: string
    weightKg: number
    heightCm: number | null
    bmi: number | null
    maxSpeedKmh: number | null
  }>
  remainingSessions: number | null
  /** 월정액 등 횟수 무제한 수업권 보유 여부 */
  remainingUnlimited?: boolean
  remainingExpiresAt?: string | null
  todayWeightKg: number | null
  todayHeightCm: number | null
  todayMaxSpeedKmh: number | null
  baselineHeightCm: number | null
  error?: string
}

const LESSON_INSIGHT_BODY_SELECT = 'recorded_at, weight_kg, height_cm, max_speed_kmh'
const LESSON_INSIGHT_BODY_SELECT_NO_SPEED = 'recorded_at, weight_kg, height_cm'
const LESSON_INSIGHT_BODY_LIMIT = 20

type InsightBodyRow = {
  recorded_at: string
  weight_kg: number | string
  height_cm: number | string | null
  max_speed_kmh?: number | string | null
}

async function queryLessonInsightBodyRecords(
  supabase: Awaited<ReturnType<typeof createStaffDataClient>>,
  memberId: string,
  lessonDate: string,
): Promise<{ rows: InsightBodyRow[]; error?: string }> {
  const runRecent = (select: string) =>
    supabase
      .from('member_body_records')
      .select(select)
      .eq('member_id', memberId)
      .order('recorded_at', { ascending: false })
      .limit(LESSON_INSIGHT_BODY_LIMIT)

  const runToday = (select: string) =>
    supabase
      .from('member_body_records')
      .select(select)
      .eq('member_id', memberId)
      .eq('recorded_at', lessonDate)
      .maybeSingle()

  const [recentFirst, todayFirst] = await Promise.all([
    runRecent(LESSON_INSIGHT_BODY_SELECT),
    runToday(LESSON_INSIGHT_BODY_SELECT),
  ])

  let recent = recentFirst
  let today = todayFirst
  if (
    (recent.error && isMissingMaxSpeedColumn(recent.error.message)) ||
    (today.error && isMissingMaxSpeedColumn(today.error.message))
  ) {
    const [recentRetry, todayRetry] = await Promise.all([
      runRecent(LESSON_INSIGHT_BODY_SELECT_NO_SPEED),
      runToday(LESSON_INSIGHT_BODY_SELECT_NO_SPEED),
    ])
    recent = recentRetry
    today = todayRetry
  }

  if (recent.error && isMissingBodyRecordsTable(recent.error.message, recent.error.code)) {
    return { rows: [] }
  }
  if (recent.error) {
    return { rows: [], error: recent.error.message }
  }

  const rows = ((recent.data ?? []) as unknown as InsightBodyRow[]).slice().reverse()
  const todayRow = (today.data as unknown as InsightBodyRow | null) ?? null
  if (
    todayRow &&
    !rows.some((row) => String(row.recorded_at).slice(0, 10) === lessonDate)
  ) {
    rows.push(todayRow)
    rows.sort((a, b) => String(a.recorded_at).localeCompare(String(b.recorded_at)))
  }
  return { rows }
}

/** 수업 종료 서명 창 — 최근 신체기록 + 잔여 횟수 (스태프 전용) */
export async function getLessonCompletionMemberInsight(
  memberId: string,
  lessonDate: string,
): Promise<LessonCompletionMemberInsightResult> {
  await requireRole(['admin', 'instructor'])

  const supabase = await createStaffDataClient()
  const [bodyResult, memberResult, packagesResult] = await Promise.all([
    queryLessonInsightBodyRecords(supabase, memberId, lessonDate),
    supabase
      .from('members')
      .select('remaining_sessions, height_cm')
      .eq('id', memberId)
      .maybeSingle(),
    supabase
      .from('session_packages')
      .select('remaining_sessions, note, expires_at')
      .eq('member_id', memberId)
      .eq('is_active', true)
      .is('deleted_at', null),
  ])

  const chartRecords = bodyResult.rows.map((row) => {
    const heightCm =
      row.height_cm != null ? roundBodyMetric(row.height_cm) : null
    const weightKg = roundBodyMetric(row.weight_kg) ?? Number(row.weight_kg)
    const speed =
      row.max_speed_kmh != null && Number.isFinite(Number(row.max_speed_kmh))
        ? Number(Number(row.max_speed_kmh).toFixed(1))
        : null
    return {
      date: String(row.recorded_at).slice(0, 10),
      weightKg,
      heightCm,
      bmi: calculateMemberBmi(heightCm, weightKg),
      maxSpeedKmh: speed,
    }
  })

  const today = chartRecords.find((row) => row.date === lessonDate) ?? null
  const latest = chartRecords[chartRecords.length - 1] ?? null

  let remainingSessions: number | null = null
  let remainingUnlimited = false
  let remainingExpiresAt: string | null = null

  type InsightPackageRow = {
    remaining_sessions: number | null
    note?: string | null
    expires_at?: string | null
  }

  const applyPackages = (rows: InsightPackageRow[] | null | undefined) => {
    if (!rows || rows.length === 0) return false
    const monthly = rows.filter((pkg) => isMonthlyPlanPackage(pkg.note))
    remainingUnlimited = monthly.length > 0
    remainingExpiresAt =
      monthly
        .map((pkg) => pkg.expires_at ?? null)
        .filter((value): value is string => Boolean(value))
        .sort()[0] ?? null
    // 월정액(무제한)이어도 일반 횟수권 잔여는 함께 계산해 둔다.
    remainingSessions = rows.reduce(
      (sum, pkg) =>
        sum + (isMonthlyPlanPackage(pkg.note) ? 0 : Number(pkg.remaining_sessions) || 0),
      0,
    )
    return true
  }

  if (packagesResult.error) {
    const retry = await supabase
      .from('session_packages')
      .select('remaining_sessions, note, expires_at')
      .eq('member_id', memberId)
      .eq('is_active', true)
    if (!retry.error) {
      applyPackages(retry.data as InsightPackageRow[] | null)
    } else {
      console.error(
        'getLessonCompletionMemberInsight session_packages:',
        packagesResult.error.message,
        retry.error.message,
      )
    }
  } else {
    applyPackages(packagesResult.data as InsightPackageRow[] | null)
  }

  if (remainingSessions == null && memberResult.data?.remaining_sessions != null) {
    remainingSessions = Number(memberResult.data.remaining_sessions)
  }

  return {
    records: chartRecords,
    remainingSessions,
    remainingUnlimited,
    remainingExpiresAt,
    todayWeightKg: today?.weightKg ?? null,
    todayHeightCm: today?.heightCm ?? latest?.heightCm ?? null,
    todayMaxSpeedKmh: today?.maxSpeedKmh ?? null,
    baselineHeightCm:
      memberResult.data?.height_cm != null
        ? roundBodyMetric(memberResult.data.height_cm as number | string)
        : null,
    error: bodyResult.error,
  }
}

/** 수업현황 — 체중 비우기/0 입력 시 해당 수업일 기록 삭제 */
export async function clearLessonStatusWeight(
  memberId: string,
  lessonDate: string,
): Promise<{ deleted?: boolean; error?: string; migrationHint?: string }> {
  await requireRole(['admin', 'instructor'])

  const supabase = await memberBodyWriteClient()
  const { data: existing, error: lookupError } = await supabase
    .from('member_body_records')
    .select('id')
    .eq('member_id', memberId)
    .eq('recorded_at', lessonDate)
    .maybeSingle()

  if (lookupError) {
    if (isMissingBodyRecordsTable(lookupError.message, lookupError.code)) {
      return {
        error: '신체 기록 테이블이 없습니다.',
        migrationHint: 'supabase/add-member-body-records.sql',
      }
    }
    return { error: lookupError.message }
  }

  if (!existing?.id) {
    return { deleted: false }
  }

  const { error } = await supabase
    .from('member_body_records')
    .delete()
    .eq('id', existing.id)
    .eq('member_id', memberId)

  if (error) {
    if (isMissingBodyRecordsTable(error.message, error.code)) {
      return {
        error: '신체 기록 테이블이 없습니다.',
        migrationHint: 'supabase/add-member-body-records.sql',
      }
    }
    return { error: error.message }
  }

  return { deleted: true }
}

function bodyWeightKey(memberId: string, date: string) {
  return `${memberId}:${date}`
}

export type LessonStatusBodyWeightSnapshot = {
  weightKg: number
  deltaKg: number | null
  heightCm: number | null
  heightDeltaCm: number | null
  maxSpeedKmh: number | null
}

export async function getMemberBodyWeightsForLessons(
  entries: { memberId: string; date: string }[],
): Promise<Record<string, LessonStatusBodyWeightSnapshot>> {
  await requireRole(['admin', 'instructor'])
  const uniqueMemberIds = [...new Set(entries.map((entry) => entry.memberId))]
  if (uniqueMemberIds.length === 0) return {}

  const supabase = await createStaffDataClient()
  const selectWithSpeed = 'member_id, recorded_at, weight_kg, height_cm, max_speed_kmh'
  const first = await supabase
    .from('member_body_records')
    .select(selectWithSpeed)
    .in('member_id', uniqueMemberIds)
    .order('recorded_at', { ascending: true })

  let rows: Array<Record<string, unknown>> = []
  let error = first.error

  if (error && isMissingMaxSpeedColumn(error.message)) {
    const retry = await supabase
      .from('member_body_records')
      .select('member_id, recorded_at, weight_kg, height_cm')
      .in('member_id', uniqueMemberIds)
      .order('recorded_at', { ascending: true })
    rows = (retry.data ?? []) as Array<Record<string, unknown>>
    error = retry.error
  } else if (!error) {
    rows = (first.data ?? []) as Array<Record<string, unknown>>
  }

  if (error) {
    if (!isMissingBodyRecordsTable(error.message, error.code)) {
      console.error('getMemberBodyWeightsForLessons:', error)
    }
    return {}
  }

  const recordsByMember = new Map<
    string,
    Array<WeightRecordPoint & { height_cm: number | null; max_speed_kmh: number | null }>
  >()
  for (const row of rows) {
    const memberId = String(row.member_id)
    const list = recordsByMember.get(memberId) ?? []
    const speedRaw = row.max_speed_kmh
    list.push({
      recorded_at: String(row.recorded_at),
      weight_kg: Number(row.weight_kg),
      height_cm:
        row.height_cm != null ? Number(row.height_cm) : null,
      max_speed_kmh:
        speedRaw != null && Number.isFinite(Number(speedRaw))
          ? Number(Number(speedRaw).toFixed(1))
          : null,
    })
    recordsByMember.set(memberId, list)
  }

  const map: Record<string, LessonStatusBodyWeightSnapshot> = {}
  for (const entry of entries) {
    const memberRecords = recordsByMember.get(entry.memberId) ?? []
    const weightRow = memberRecords.find((row) => row.recorded_at === entry.date)
    if (!weightRow) continue

    const weightKg = Number(weightRow.weight_kg)
    const heightCm = weightRow.height_cm
    // 당일 시속이 없으면 그 날짜 이전 최근 시속을 표시 (키 baseline과 같은 UX)
    let maxSpeedKmh = weightRow.max_speed_kmh
    if (maxSpeedKmh == null) {
      for (const row of memberRecords) {
        if (row.recorded_at > entry.date) break
        if (row.max_speed_kmh != null && row.max_speed_kmh > 0) {
          maxSpeedKmh = row.max_speed_kmh
        }
      }
    }
    map[bodyWeightKey(entry.memberId, entry.date)] = {
      weightKg,
      deltaKg: calculateWeightDeltaKg(memberRecords, entry.date, weightKg),
      heightCm,
      heightDeltaCm: calculateHeightDeltaFromRecords(
        memberRecords,
        entry.date,
        heightCm,
      ),
      maxSpeedKmh,
    }
  }

  return map
}

export async function getMemberBodyWeightsForDate(
  memberIds: string[],
  date: string,
): Promise<Record<string, number>> {
  await requireRole(['admin', 'instructor'])
  if (memberIds.length === 0) return {}

  const supabase = await createStaffDataClient()
  const { data, error } = await supabase
    .from('member_body_records')
    .select('member_id, weight_kg')
    .in('member_id', memberIds)
    .eq('recorded_at', date)

  if (error) {
    if (!isMissingBodyRecordsTable(error.message, error.code)) {
      console.error('getMemberBodyWeightsForDate:', error)
    }
    return {}
  }

  const map: Record<string, number> = {}
  for (const row of data ?? []) {
    map[row.member_id] = Number(row.weight_kg)
  }
  return map
}

export async function deleteMemberBodyRecord(
  recordId: string,
  memberId: string,
): Promise<{ error?: string }> {
  if (isBootstrapBodyRecord(recordId)) {
    return { error: '신체정보 초기 설정은 삭제할 수 없습니다.' }
  }

  const access = await canAddBodyRecordFor(memberId)
  if (!access) {
    return { error: '권한이 없습니다.' }
  }

  const supabase = await memberBodyWriteClient()
  const { error } = await supabase
    .from('member_body_records')
    .delete()
    .eq('id', recordId)
    .eq('member_id', memberId)

  if (error) {
    if (isMissingBodyRecordsTable(error.message, error.code)) {
      return { error: '신체 기록 테이블이 없습니다.' }
    }
    return { error: error.message }
  }

  revalidatePath(`/dashboard/members/${memberId}`)
  revalidatePath(`/dashboard/members/${memberId}/body`)
  revalidatePath(`/dashboard/members/${memberId}/weight`)
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/lesson-status')

  return {}
}

export type RunningPortalWeightPoint = {
  date: string
  weightKg: number
}

export type RunningPortalWeightBoard = {
  recordsReady: boolean
  targetReady: boolean
  latestWeightKg: number | null
  todayWeightKg: number | null
  targetWeightKg: number | null
  points: RunningPortalWeightPoint[]
}

function isMissingTargetWeightColumn(message: string | undefined) {
  if (!message) return false
  return message.toLowerCase().includes('target_weight_kg')
}

/** 러닝 포털 체중관리 — 최근 체중과 목표 체중 */
export async function getRunningPortalWeightBoard(
  memberId: string,
): Promise<RunningPortalWeightBoard | null> {
  const allowed = await canAddBodyRecordFor(memberId)
  if (!allowed) return null

  const supabase = await memberBodyWriteClient()
  const [{ data: rows, error: recordError }, memberResult] = await Promise.all([
    supabase
      .from('member_body_records')
      .select('recorded_at, weight_kg')
      .eq('member_id', memberId)
      .order('recorded_at', { ascending: false })
      .limit(14),
    supabase.from('members').select('target_weight_kg, weight_kg').eq('id', memberId).maybeSingle(),
  ])

  let profileWeightRaw: unknown = memberResult.data?.weight_kg
  let targetRaw: unknown = memberResult.data?.target_weight_kg
  let targetError = memberResult.error
  let targetReady = !(targetError && isMissingTargetWeightColumn(targetError.message))

  if (targetError && !targetReady) {
    const fallback = await supabase
      .from('members')
      .select('weight_kg')
      .eq('id', memberId)
      .maybeSingle()
    profileWeightRaw = fallback.data?.weight_kg
    targetRaw = null
    if (fallback.error) {
      console.error('getRunningPortalWeightBoard profile:', fallback.error)
    }
  } else if (targetError) {
    console.error('getRunningPortalWeightBoard target:', targetError)
    targetReady = true
    targetRaw = null
  }

  const recordsReady = !(
    recordError &&
    isMissingBodyRecordsTable(recordError.message, recordError.code)
  )
  if (recordError && recordsReady) {
    console.error('getRunningPortalWeightBoard records:', recordError)
  }

  const points = recordsReady
    ? [...(rows ?? [])]
        .map((row) => ({
          date: String(row.recorded_at).slice(0, 10),
          weightKg: Number(row.weight_kg),
        }))
        .filter((point) => point.date && Number.isFinite(point.weightKg) && point.weightKg > 0)
        .reverse()
    : []

  const profileWeight = roundBodyMetric(profileWeightRaw as number | string | null)
  const latestWeightKg = points.at(-1)?.weightKg ?? profileWeight
  const today = getKstDateKey()
  const todayPoint = points.find((point) => point.date === today)
  const targetWeightKg = targetReady ? roundBodyMetric(targetRaw as number | string | null) : null

  return {
    recordsReady,
    targetReady,
    latestWeightKg,
    todayWeightKg: todayPoint?.weightKg ?? null,
    targetWeightKg,
    points,
  }
}

export async function saveMemberTargetWeight(
  memberId: string,
  targetKg: number | null,
): Promise<{ error?: string; migrationHint?: string; targetWeightKg?: number | null }> {
  const allowed = await canAddBodyRecordFor(memberId)
  if (!allowed) return { error: '권한이 없습니다.' }

  let targetWeightKg: number | null = null
  if (targetKg != null) {
    const rounded = roundBodyMetric(targetKg)
    if (rounded == null || rounded < 35 || rounded > 150) {
      return { error: '목표 체중은 35–150kg로 입력해 주세요.' }
    }
    targetWeightKg = rounded
  }

  const supabase = await memberBodyWriteClient()
  const { error } = await supabase
    .from('members')
    .update({ target_weight_kg: targetWeightKg })
    .eq('id', memberId)

  if (error) {
    if (isMissingTargetWeightColumn(error.message)) {
      return {
        error: '목표 체중 설정이 아직 준비되지 않았습니다.',
        migrationHint: 'supabase/add-member-target-weight.sql',
      }
    }
    return { error: '목표 체중을 저장하지 못했습니다.' }
  }

  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/running-portal')
  revalidatePath(`/dashboard/members/${memberId}`)
  return { targetWeightKg }
}

