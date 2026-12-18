import { isAdultGeneralSport, isAdultRunningSport } from '@/lib/adult-member-programs'
import {
  AFTERCARE_HOMEWORK_CHIPS,
  AFTERCARE_NUTRITION_CHIPS,
  AFTERCARE_RECOVERY_CHIPS,
  AFTERCARE_STRENGTH_CHIPS,
  chipPhrase,
  findChips,
  type AftercareTone,
} from '@/lib/lesson-aftercare/chips'

export type AftercareParentTitle = '어머님/아버님' | '어머님' | '아버님'

export type AftercareComposeInput = {
  memberName: string
  sportLabel: string
  tone: AftercareTone
  parentTitle?: AftercareParentTitle
  strengthIds: string[]
  homeworkIds: string[]
  recoveryIds: string[]
  nutritionIds: string[]
  memo: string
  includeNextLesson: boolean
  includeRace: boolean
  nextLessonLabel: string | null
  raceLabel: string | null
}

export function resolveAftercareSportLabel(
  sport: string | null | undefined,
  lessonType: string | null | undefined,
): string {
  const type = (lessonType ?? '').trim()
  if (type === '러닝레슨' || type === '러닝') return '러닝'
  if (type && type !== '개인레슨') return type.replace(/레슨$/, '').trim() || type

  const raw = (sport ?? '').trim()
  if (!raw) return type ? '개인 레슨' : '레슨'
  if (raw.includes('성인회원')) return type === '개인레슨' ? '개인 레슨' : '러닝'
  return raw
}

export function inferAftercareTone(input: {
  sport?: string | null
  age?: number | null
}): AftercareTone {
  if (isAdultRunningSport(input.sport) || isAdultGeneralSport(input.sport)) return 'adult'
  if ((input.sport ?? '').includes('성인')) return 'adult'
  if (typeof input.age === 'number' && input.age >= 20) return 'adult'
  return 'youth'
}

function joinPhrases(parts: string[]): string {
  if (parts.length === 0) return ''
  if (parts.length === 1) return parts[0]
  if (parts.length === 2) return `${parts[0]}, 그리고 ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, 그리고 ${parts[parts.length - 1]}`
}

function displayName(name: string): string {
  return name.trim() || '회원'
}

export function composeAftercareMessage(input: AftercareComposeInput): string {
  const name = displayName(input.memberName)
  const sport = input.sportLabel.trim() || '레슨'
  const adult = input.tone === 'adult'
  const parentTitle = input.parentTitle ?? '어머님/아버님'
  const lines: string[] = []

  if (adult) {
    lines.push(`안녕하세요, ${name}님.`)
    lines.push(`오늘 ${sport} 수업 정말 수고 많으셨어요.`)
  } else {
    lines.push(`안녕하세요, ${name} ${parentTitle}.`)
    lines.push(`오늘 ${name} 선수 ${sport} 수업 잘 마쳤습니다.`)
  }

  const strengths = findChips(input.strengthIds, AFTERCARE_STRENGTH_CHIPS).map((chip) =>
    chipPhrase(chip, input.tone),
  )
  if (strengths.length > 0) {
    lines.push('')
    lines.push(
      adult
        ? `오늘은 ${joinPhrases(strengths)}.`
        : `오늘 ${name} 선수는 ${joinPhrases(strengths)}.`,
    )
  } else {
    lines.push('')
    lines.push(
      adult
        ? '오늘도 끝까지 집중해서 따라와 주셔서 좋았어요.'
        : `오늘도 ${name} 선수가 끝까지 집중해서 잘 따라와 줬어요.`,
    )
  }

  const homework = findChips(input.homeworkIds, AFTERCARE_HOMEWORK_CHIPS).map((chip) =>
    chipPhrase(chip, input.tone),
  )
  if (homework.length > 0) {
    lines.push('')
    lines.push(
      adult
        ? `이번 주에는 ${joinPhrases(homework)}만 무리 없이 챙겨 주세요.`
        : `이번 주에는 ${joinPhrases(homework)}만 무리 없이 챙겨 주시면 좋겠습니다.`,
    )
  }

  const recovery = findChips(input.recoveryIds, AFTERCARE_RECOVERY_CHIPS).map((chip) =>
    chipPhrase(chip, input.tone),
  )
  if (recovery.length > 0) {
    lines.push('')
    lines.push(
      adult
        ? `회복은 ${joinPhrases(recovery)} 부탁드려요.`
        : `회복은 ${joinPhrases(recovery)} 챙겨 주세요.`,
    )
  }

  const nutrition = findChips(input.nutritionIds, AFTERCARE_NUTRITION_CHIPS).map((chip) =>
    chipPhrase(chip, input.tone),
  )
  if (nutrition.length > 0) {
    lines.push('')
    lines.push(`식사는 ${joinPhrases(nutrition)} 챙겨 주시면 회복이 훨씬 수월합니다.`)
  }

  const memo = input.memo.trim()
  if (memo) {
    lines.push('')
    lines.push(memo)
  }

  if (input.includeNextLesson && input.nextLessonLabel) {
    lines.push('')
    lines.push(
      adult
        ? `다음 수업은 ${input.nextLessonLabel}입니다. 시간 맞춰 편하게 오세요.`
        : `다음 수업은 ${input.nextLessonLabel}입니다. 시간 맞춰 보내 주세요.`,
    )
  }

  if (input.includeRace && input.raceLabel) {
    lines.push('')
    lines.push(
      adult
        ? `${input.raceLabel} 컨디션만 잘 지키면 됩니다.`
        : `${input.raceLabel} 컨디션만 잘 지키면 됩니다.`,
    )
  }

  lines.push('')
  lines.push(adult ? '궁금한 점 있으면 편하게 톡 주세요.' : '궁금한 점 있으시면 편하게 톡 주세요.')
  lines.push('이교직 코치 드림')

  return lines.join('\n')
}
