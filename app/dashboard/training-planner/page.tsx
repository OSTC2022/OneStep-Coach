import type { Metadata } from 'next'
import { requireRole } from '@/lib/actions/auth'
import { TrainingPlannerApp } from '@/components/training-planner/training-planner-app'

export const metadata: Metadata = { title: '맞춤 훈련 생성기 · 원스텝' }
export const dynamic = 'force-dynamic'

/** 한국 시간 기준 오늘 (YYYY-MM-DD) */
function todayKst() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
}

/**
 * 원스텝 관리자(원장) 전용 맞춤 훈련 스케줄 생성기.
 *  · 비로그인 → /auth/login, 관리자 외 역할(강사·회원·학부모·성인회원) → /unauthorized 로 차단.
 *  · 서버 DB 읽기·쓰기 없음 — 모든 계산은 브라우저에서 순수 함수로 수행하고 프리셋만 localStorage 에 저장한다.
 */
export default async function TrainingPlannerPage() {
  await requireRole(['admin'])
  return <TrainingPlannerApp todayKst={todayKst()} />
}
