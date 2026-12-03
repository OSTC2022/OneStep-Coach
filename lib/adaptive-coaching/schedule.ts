import { analyzeCondition } from './condition'
import { classifyMember } from './classification'
import type { AdminSettings } from './config'
import { addDays } from './format'
import { prescribeWorkout, summarizeWorkout } from './engine'
import type {
  DayIndex,
  DayPlan,
  MemberProfile,
  MemberWeeklySchedule,
  TrainingLog,
  TrainingPhase,
  WorkoutTemplate,
} from './types'
import { DAY_LABELS } from './types'
import { isHardType, workoutPriority } from './workout-meta'

export type WeeklyTemplateDay = {
  day: DayIndex
  templateId: string | null
  /** 연속 고강도 등을 피해야 할 때 쓰는 대체 템플릿 */
  altTemplateId?: string | null
}

export type WeeklyTemplate = {
  id: string
  name: string
  days: WeeklyTemplateDay[]
}

export const ALL_DAYS: DayIndex[] = [0, 1, 2, 3, 4, 5, 6]

export function emptyWeeklyTemplate(id = 'tpl-new', name = '새 주간 템플릿'): WeeklyTemplate {
  return { id, name, days: ALL_DAYS.map((day) => ({ day, templateId: null })) }
}

type Slot = { day: DayIndex; template: WorkoutTemplate; alt?: WorkoutTemplate }

/**
 * 공통 주간 템플릿 → 회원 개인 주간 스케줄(초안).
 * 운동 가능 요일·주간 횟수·연속 고강도·컨디션을 반영하고, 위반 시 경고한다.
 */
export function generateMemberSchedule(input: {
  weekTemplate: WeeklyTemplate
  member: MemberProfile
  templates: WorkoutTemplate[]
  logs: TrainingLog[]
  settings: AdminSettings
  today: string
  weekStart: string
  phase?: TrainingPhase | null
}): MemberWeeklySchedule {
  const { weekTemplate, member, templates, logs, settings, today, weekStart, phase } = input
  const byId = new Map(templates.map((t) => [t.id, t]))
  const warnings: string[] = []

  const available = new Set<DayIndex>(member.availableDays ?? ALL_DAYS)
  if (!member.availableDays?.length) {
    warnings.push('운동 가능 요일이 입력되지 않아 모든 요일을 가능으로 가정했습니다.')
  }
  const maxSessions = Math.min(member.sessionsPerWeek ?? available.size, available.size)

  const slots: Slot[] = []
  for (const d of weekTemplate.days) {
    if (!d.templateId) continue
    const template = byId.get(d.templateId)
    if (!template || !template.active || template.type === 'REST') continue
    slots.push({
      day: d.day,
      template,
      alt: d.altTemplateId ? byId.get(d.altTemplateId) : undefined,
    })
  }

  // 1) 주간 횟수 초과 시 우선순위가 낮은 훈련부터 제외
  const keep = [...slots]
    .sort((a, b) => workoutPriority(b.template.type) - workoutPriority(a.template.type))
    .slice(0, maxSessions)
  const dropped = slots.filter((s) => !keep.includes(s))
  for (const s of dropped) {
    warnings.push(
      `주 ${maxSessions}회 운동 가능 → ${DAY_LABELS[s.day]}요일 ${s.template.name} 제외`,
    )
  }

  // 2) 요일 배치 (불가 요일이면 가까운 가능 요일로 이동)
  const placed = new Map<DayIndex, Slot & { moved?: boolean }>()
  const ordered = [...keep].sort(
    (a, b) => workoutPriority(b.template.type) - workoutPriority(a.template.type),
  )
  for (const slot of ordered) {
    let target: DayIndex | null = null
    if (available.has(slot.day) && !placed.has(slot.day)) target = slot.day
    else {
      const candidates = ALL_DAYS.filter((d) => available.has(d) && !placed.has(d)).sort(
        (a, b) => Math.abs(a - slot.day) - Math.abs(b - slot.day),
      )
      target = candidates[0] ?? null
    }
    if (target == null) {
      warnings.push(`${slot.template.name} 배정 가능한 요일이 없어 제외했습니다.`)
      continue
    }
    const moved = target !== slot.day
    if (moved) {
      warnings.push(
        `${DAY_LABELS[slot.day]}요일 ${slot.template.name} → 운동 가능 요일(${DAY_LABELS[target]})로 이동`,
      )
    }
    placed.set(target, { ...slot, moved })
  }

  // 3) 연속 고강도 방지
  const hardAdjacent = () => {
    for (let i = 0; i < 6; i += 1) {
      const a = placed.get(i as DayIndex)
      const b = placed.get((i + 1) as DayIndex)
      if (a && b && isHardType(a.template.type) && isHardType(b.template.type)) {
        return [i as DayIndex, (i + 1) as DayIndex] as const
      }
    }
    return null
  }
  const easy = templates.find((t) => t.type === 'EASY RUN' && t.active)
  let guard = 0
  while (guard < 10) {
    guard += 1
    const pair = hardAdjacent()
    if (!pair) break
    const second = placed.get(pair[1])!
    const free = ALL_DAYS.filter(
      (d) =>
        available.has(d) &&
        !placed.has(d) &&
        !(placed.get((d - 1) as DayIndex) && isHardType(placed.get((d - 1) as DayIndex)!.template.type)) &&
        !(placed.get((d + 1) as DayIndex) && isHardType(placed.get((d + 1) as DayIndex)!.template.type)),
    )
    if (free.length > 0) {
      const to = free[0]
      placed.delete(pair[1])
      placed.set(to, { ...second, moved: true })
      warnings.push(`연속 고강도 방지: ${DAY_LABELS[pair[1]]}요일 ${second.template.name} → ${DAY_LABELS[to]}요일 이동`)
    } else {
      const replacement = second.alt ?? easy
      if (!replacement) {
        warnings.push('연속 고강도가 있지만 대체 훈련이 없어 코치 확인이 필요합니다.')
        break
      }
      placed.set(pair[1], { ...second, template: replacement, moved: true })
      warnings.push(
        `연속 고강도 방지: ${DAY_LABELS[pair[1]]}요일 ${second.template.name} → ${replacement.name} 로 대체`,
      )
    }
  }

  // 4) 개인 처방
  const classification = classifyMember(member, logs, settings, today)
  const analysis = analyzeCondition({ member, logs, today, settings })
  const days: DayPlan[] = ALL_DAYS.map((day) => {
    const slot = placed.get(day)
    if (!slot) {
      return {
        day,
        templateId: null,
        note: available.has(day) ? '휴식/자유' : '운동 불가 요일',
      }
    }
    const workout = prescribeWorkout(slot.template, {
      member,
      logs,
      settings,
      today,
      phase,
      classification,
      analysis,
    })
    return {
      day,
      templateId: slot.template.id,
      workout,
      moved: slot.moved,
      note: slot.moved ? '요일 이동/대체됨' : undefined,
    }
  })

  const hardCount = days.filter((d) => d.workout && isHardType(d.workout.type)).length
  if (hardCount > settings.safety.hardPerWeekLimit) {
    warnings.push(`주간 고강도 ${hardCount}회 — 한도 ${settings.safety.hardPerWeekLimit}회 초과`)
  }
  for (const d of days) {
    if (!d.workout) continue
    for (const f of d.workout.flags) {
      if (f.includes('초과') || f.includes('보류')) {
        warnings.push(`${DAY_LABELS[d.day]}요일 ${d.workout.name}: ${f}`)
      }
    }
    if (d.workout.status === 'blocked') {
      warnings.push(`${DAY_LABELS[d.day]}요일 ${d.workout.name}: 데이터 부족으로 처방 보류`)
    }
  }

  return { memberId: member.id, weekStart, status: 'draft', days, warnings: [...new Set(warnings)] }
}

export type ScheduleDiff = {
  day: DayIndex
  before: string
  after: string
}

/** 이전/이후 스케줄 비교 (훈련 변경 사항 비교) */
export function diffSchedules(
  before: MemberWeeklySchedule | undefined,
  after: MemberWeeklySchedule,
): ScheduleDiff[] {
  const label = (d: DayPlan | undefined) =>
    d?.workout ? `${d.workout.name} (${summarizeWorkout(d.workout)})` : '휴식'
  const out: ScheduleDiff[] = []
  for (const day of ALL_DAYS) {
    const a = before?.days.find((d) => d.day === day)
    const b = after.days.find((d) => d.day === day)
    const la = label(a)
    const lb = label(b)
    if (la !== lb) out.push({ day, before: la, after: lb })
  }
  return out
}

/** 이전 주 복사: 날짜만 다음 주로 옮기고 초안 상태로 되돌린다. */
export function copyScheduleToNextWeek(schedule: MemberWeeklySchedule): MemberWeeklySchedule {
  return {
    ...schedule,
    weekStart: addDays(schedule.weekStart, 7),
    status: 'draft',
    days: schedule.days.map((d) => ({ ...d })),
    warnings: [...schedule.warnings],
  }
}

/** 두 요일의 훈련을 맞바꾼다(드래그 앤 드롭). 처방 결과는 유지한다. */
export function swapScheduleDays(
  schedule: MemberWeeklySchedule,
  from: DayIndex,
  to: DayIndex,
): MemberWeeklySchedule {
  if (from === to) return schedule
  const days = schedule.days.map((d) => ({ ...d }))
  const a = days.find((d) => d.day === from)
  const b = days.find((d) => d.day === to)
  if (!a || !b) return schedule
  const { templateId, workout, note, moved } = a
  a.templateId = b.templateId
  a.workout = b.workout
  a.note = b.note
  a.moved = true
  b.templateId = templateId
  b.workout = workout
  b.note = note
  b.moved = true
  return { ...schedule, days, status: 'draft' }
}

/** 수동 변경 후 연속 고강도 경고를 다시 계산 */
export function revalidateSchedule(
  schedule: MemberWeeklySchedule,
  settings: AdminSettings,
  member?: MemberProfile,
): string[] {
  const warnings: string[] = []
  const days = [...schedule.days].sort((a, b) => a.day - b.day)
  for (let i = 0; i < days.length - 1; i += 1) {
    const a = days[i].workout
    const b = days[i + 1].workout
    if (a && b && isHardType(a.type) && isHardType(b.type)) {
      warnings.push(`${DAY_LABELS[days[i].day]}·${DAY_LABELS[days[i + 1].day]} 연속 고강도 배정`)
    }
  }
  const hardCount = days.filter((d) => d.workout && isHardType(d.workout.type)).length
  if (hardCount > settings.safety.hardPerWeekLimit) {
    warnings.push(`주간 고강도 ${hardCount}회 — 한도 ${settings.safety.hardPerWeekLimit}회 초과`)
  }
  if (member?.availableDays?.length) {
    for (const d of days) {
      if (d.workout && !member.availableDays.includes(d.day)) {
        warnings.push(`${DAY_LABELS[d.day]}요일은 운동 불가 요일입니다.`)
      }
      if (
        d.workout?.totalMinutes &&
        member.minutesPerDay &&
        d.workout.totalMinutes > member.minutesPerDay
      ) {
        warnings.push(
          `${DAY_LABELS[d.day]}요일 ${d.workout.totalMinutes}분 > 가능 ${member.minutesPerDay}분`,
        )
      }
    }
  }
  return warnings
}
