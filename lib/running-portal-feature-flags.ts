/**
 * 러닝 포털 노출 스위치.
 *
 * - SHOW_WEEKLY_TRAINING_PREVIEW: 「이번 주 훈련 스케줄」 미리보기 카드(1단계, MemberWeeklyTrainingPlan).
 *   2단계(코치 배정·수정) 연결 전까지 회원 화면에서 임시 숨김.
 *   2단계를 붙일 때 이 값만 true 로 되돌리면 계산·전달·렌더가 그대로 복원된다.
 *   (컴포넌트·훈련 엔진·코치용 /dashboard/training-planner 는 숨김과 무관하게 그대로 유지)
 */
export const SHOW_WEEKLY_TRAINING_PREVIEW: boolean = false
