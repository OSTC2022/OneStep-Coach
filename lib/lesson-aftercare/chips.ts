export type AftercareTone = 'adult' | 'youth'

export type AftercareChip = {
  id: string
  label: string
  adult: string
  youth: string
}

export const AFTERCARE_STRENGTH_CHIPS: AftercareChip[] = [
  {
    id: 'posture',
    label: '자세·착지 안정',
    adult: '자세와 착지가 한결 안정적이었어요',
    youth: '자세와 착지가 한결 안정적이었어요',
  },
  {
    id: 'breath',
    label: '호흡 리듬 좋음',
    adult: '호흡 리듬이 좋았어요',
    youth: '호흡 리듬이 좋았어요',
  },
  {
    id: 'pace',
    label: '후반 페이스 유지',
    adult: '후반까지 페이스를 잘 지키셨어요',
    youth: '후반까지 페이스를 잘 지켰어요',
  },
  {
    id: 'start',
    label: '스피드·스타트 반응 향상',
    adult: '스피드와 스타트 반응이 좋아졌어요',
    youth: '스피드와 스타트 반응이 좋아졌어요',
  },
  {
    id: 'endurance',
    label: '체력 지구력 상승',
    adult: '체력과 지구력이 올라온 게 느껴졌어요',
    youth: '체력과 지구력이 올라온 게 느껴졌어요',
  },
]

export const AFTERCARE_HOMEWORK_CHIPS: AftercareChip[] = [
  {
    id: 'jog',
    label: '주 2회 가벼운 조깅 30~40분',
    adult: '주 2회 가벼운 조깅 30~40분',
    youth: '주 2회 가벼운 조깅 30~40분',
  },
  {
    id: 'core',
    label: '코어·둔근 보강 루틴 15분',
    adult: '코어·둔근 보강 루틴 15분',
    youth: '코어·둔근 보강 루틴 15분',
  },
  {
    id: 'interval',
    label: '인터벌 1회 + 회복주 1회',
    adult: '인터벌 1회와 회복주 1회',
    youth: '인터벌 1회와 회복주 1회',
  },
  {
    id: 'jump',
    label: '줄넘기·발목 탄력 보강',
    adult: '줄넘기와 발목 탄력 보강',
    youth: '줄넘기와 발목 탄력 보강',
  },
  {
    id: 'rest',
    label: '완전 휴식 1~2일',
    adult: '완전 휴식 1~2일',
    youth: '완전 휴식 1~2일',
  },
]

export const AFTERCARE_RECOVERY_CHIPS: AftercareChip[] = [
  {
    id: 'calf',
    label: '종아리·아킬레스 스트레칭 & 폼롤러',
    adult: '종아리·아킬레스 스트레칭과 폼롤러',
    youth: '종아리·아킬레스 스트레칭과 폼롤러',
  },
  {
    id: 'hamstring',
    label: '햄스트링·고관절 이완',
    adult: '햄스트링·고관절 이완',
    youth: '햄스트링·고관절 이완',
  },
  {
    id: 'ice',
    label: '운동 후 냉찜질/족욕',
    adult: '운동 후 냉찜질이나 족욕',
    youth: '운동 후 냉찜질이나 족욕',
  },
  {
    id: 'sleep',
    label: '충분한 수면(7시간+)',
    adult: '하루 7시간 이상 충분한 수면',
    youth: '하루 7시간 이상 충분한 수면',
  },
]

export const AFTERCARE_NUTRITION_CHIPS: AftercareChip[] = [
  {
    id: 'protein',
    label: '운동 후 30분 내 단백질+탄수화물 보충',
    adult: '운동 후 30분 안에 단백질과 탄수화물',
    youth: '운동 후 30분 안에 단백질과 탄수화물',
  },
  {
    id: 'water',
    label: '전해질·수분 500ml 이상 섭취',
    adult: '전해질과 물 500ml 이상',
    youth: '전해질과 물 500ml 이상',
  },
  {
    id: 'precarb',
    label: '훈련 2시간 전 가벼운 탄수화물',
    adult: '훈련 2시간 전 가벼운 탄수화물',
    youth: '훈련 2시간 전 가벼운 탄수화물',
  },
  {
    id: 'lightdinner',
    label: '야간 과식 피하고 가벼운 회복식',
    adult: '밤 과식은 피하고 가벼운 회복식',
    youth: '밤 과식은 피하고 가벼운 회복식',
  },
]

export function chipPhrase(chip: AftercareChip, tone: AftercareTone): string {
  return tone === 'adult' ? chip.adult : chip.youth
}

export function findChips(ids: string[], catalog: AftercareChip[]): AftercareChip[] {
  const set = new Set(ids)
  return catalog.filter((chip) => set.has(chip.id))
}
