import { requireRole } from '@/lib/actions/auth'
import { acLoadAll } from '@/lib/actions/adaptive-coaching'
import {
  AdaptiveCoachingApp,
  type AcInitial,
} from '@/components/adaptive-coaching/adaptive-coaching-app'

export const metadata = { title: 'ONE STEP ADAPTIVE COACHING' }
export const dynamic = 'force-dynamic'

/** 한국 시간 기준 오늘 (YYYY-MM-DD) */
function todayKst() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date())
}

/**
 * 관리자 전용. 코칭 DB 테이블(ac_*)이 있으면 실제 회원과 연결된 DB 모드로,
 * 없으면 가상 회원 연습 모드로 동작한다. 카카오톡 등 실제 발송은 어느 모드에서도 하지 않는다.
 */
export default async function AdaptiveCoachingPage() {
  await requireRole(['admin'])
  const res = await acLoadAll()
  const initial: AcInitial = res.ok
    ? { mode: 'db', data: res.data }
    : { mode: 'local', reason: res.reason, message: res.message }
  return <AdaptiveCoachingApp today={todayKst()} initial={initial} />
}
