export type ParentFeedbackOption = {
  id: string
  label: string
  phrase: string
}

export const PARENT_TRAINING_AREAS: ParentFeedbackOption[] = [
  { id: 'speed', label: '스피드/스타트', phrase: '스피드/스타트' },
  { id: 'agility', label: '민첩성/스텝', phrase: '민첩성/스텝' },
  { id: 'endurance', label: '지구력/유산소', phrase: '지구력/유산소' },
  { id: 'core', label: '코어/밸런스', phrase: '코어/밸런스' },
  { id: 'form', label: '러닝폼 교정', phrase: '러닝폼 교정' },
  { id: 'legs', label: '하체 근력/탄력', phrase: '하체 근력/탄력' },
]

export const PARENT_CONDITIONS: ParentFeedbackOption[] = [
  { id: 'best', label: '최상 🔥', phrase: '컨디션이 최상이었어요' },
  { id: 'good', label: '좋음 👍', phrase: '컨디션이 좋았어요' },
  { id: 'tired', label: '조금 피곤해함 😊', phrase: '조금 피곤해했지만 끝까지 잘 따라와 주었어요' },
]

export const PARENT_COMMENT_PRESETS: ParentFeedbackOption[] = [
  {
    id: 'posture',
    label: '팔치기·자세가 지난주보다 훨씬 안정적이에요',
    phrase: '팔치기·자세가 지난주보다 훨씬 안정적이에요',
  },
  {
    id: 'rebound',
    label: '발 지면 반발력과 반응 속도가 좋아졌어요',
    phrase: '발 지면 반발력과 반응 속도가 좋아졌어요',
  },
  {
    id: 'focus',
    label: '끝까지 집중력을 잃지 않고 잘 따라왔어요',
    phrase: '끝까지 집중력을 잃지 않고 잘 따라왔어요',
  },
  {
    id: 'stretch',
    label: '스트레칭과 기본기 동작이 많이 유연해졌어요',
    phrase: '스트레칭과 기본기 동작이 많이 유연해졌어요',
  },
]

export const PARENT_HOMEWORK: ParentFeedbackOption[] = [
  {
    id: 'calf',
    label: '종아리/발목 탄력 5분',
    phrase: '집에서는 종아리와 발목 탄력을 살리는 운동을 5분만 가볍게 해 주세요.',
  },
  {
    id: 'plank',
    label: '코어 플랭크 3세트',
    phrase: '집에서는 코어 플랭크 3세트만 무리 없이 챙겨 주세요.',
  },
  {
    id: 'foam',
    label: '가벼운 폼롤러/스트레칭',
    phrase: '집에서는 가벼운 폼롤러와 스트레칭으로 몸을 풀어 주세요.',
  },
  {
    id: 'rest',
    label: '숙제 없음 (충분한 휴식)',
    phrase: '오늘은 숙제 없이 충분히 쉬게 해 주세요.',
  },
]

export type ParentFeedbackTitle = '어머님/아버님' | '어머님' | '아버님'

export type ParentFeedbackComposeInput = {
  memberName: string
  parentTitle: ParentFeedbackTitle
  areaIds: string[]
  conditionId: string | null
  commentText: string
  homeworkId: string | null
  nextLessonLabel: string | null
}

function joinLabels(labels: string[]): string {
  if (labels.length === 0) return ''
  if (labels.length === 1) return labels[0]
  if (labels.length === 2) return `${labels[0]}, ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}, ${labels[labels.length - 1]}`
}

function findOption(id: string | null, catalog: ParentFeedbackOption[]) {
  if (!id) return null
  return catalog.find((item) => item.id === id) ?? null
}

export function composeParentFeedbackMessage(input: ParentFeedbackComposeInput): string {
  const name = input.memberName.trim() || '학생'
  const areas = PARENT_TRAINING_AREAS.filter((item) => input.areaIds.includes(item.id)).map(
    (item) => item.phrase,
  )
  const condition = findOption(input.conditionId, PARENT_CONDITIONS)
  const homework = findOption(input.homeworkId, PARENT_HOMEWORK)
  const comment = input.commentText.trim()
  const lines: string[] = []

  lines.push(`안녕하세요 ${input.parentTitle}, 원스텝 트레이닝 센터입니다 😊`)
  lines.push(
    areas.length > 0
      ? `오늘 ${name} 학생 ${joinLabels(areas)} 수업 진행했습니다.`
      : `오늘 ${name} 학생 수업 진행했습니다.`,
  )

  if (condition) {
    lines.push('')
    lines.push(`오늘 ${name} 학생은 ${condition.phrase}.`)
  }

  if (comment) {
    lines.push('')
    lines.push(comment)
  }

  if (homework) {
    lines.push('')
    lines.push(homework.phrase)
  }

  if (input.nextLessonLabel) {
    lines.push('')
    lines.push(`다음 수업은 ${input.nextLessonLabel}입니다. 시간 맞춰 보내 주세요.`)
  }

  lines.push('')
  lines.push('궁금한 점 있으시면 편하게 톡 주세요.')
  lines.push('원스텝 트레이닝 센터 드림')

  return lines.join('\n')
}

export function commentsFromPresetIds(ids: string[]): string {
  return PARENT_COMMENT_PRESETS.filter((item) => ids.includes(item.id))
    .map((item) => item.phrase)
    .join('\n')
}
