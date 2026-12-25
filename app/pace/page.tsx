import type { Metadata } from 'next'
import { TrainingLabView } from '@/components/pace/training-lab-view'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { EMPTY_VDOT_DETAIL_DATA, loadVdotDetailData, type VdotDetailData } from '@/lib/vdot-detail-data'

const TITLE = '트레이닝 랩 | 역치 · 심박 · 페이스 실전 훈련 설계'
const DESCRIPTION =
  '원스텝 트레이닝 랩 — LT1·LT2 구분, Sub-Threshold 빌드업, 트레드밀 심박 드리프트 체크와 심박 7구간·VDOT 참고 페이스·E·M·T·I·R 훈련 세션 처방.'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: {
    absolute: `${TITLE} · 원스텝 트레이닝 센터`,
  },
  description: DESCRIPTION,
  alternates: {
    canonical: '/pace',
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: '/pace',
    type: 'website',
    locale: 'ko_KR',
    siteName: '원스텝',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
}

/**
 * 원스텝 트레이닝 랩 (/pace)
 *  · 로그인한 회원은 본인(auth 사용자 ↔ 연결된 members 행)의 가민 러닝 기록·PB·VDOT 만 조회한다.
 *  · 비로그인 방문자는 DB 조회 없이 「직접 입력」 모드로 계산기·심박 구간·LT1/LT2 곡선·세션 처방만 체험한다.
 *  · 가민 기록이 없는 회원은 「직접 입력」 탭이 기본으로 열리고 가민 연동 버튼을 보여 준다.
 *  · 읽기 전용 — 어떤 테이블도 수정하지 않는다.
 */
export default async function PacePage() {
  const profile = await getDashboardProfile()
  const isGuest = !profile

  let data: VdotDetailData = EMPTY_VDOT_DETAIL_DATA
  let memberId: string | null = null

  if (profile) {
    try {
      const member = await getMemberForCurrentUser()
      memberId = member?.id ?? null
      if (member) {
        data = await loadVdotDetailData(member)
      }
    } catch (error) {
      console.error('[pace] loadVdotDetailData failed', error instanceof Error ? error.message : error)
    }
  }

  const viewerId = memberId ?? profile?.id ?? 'guest'

  return (
    <main className="min-h-dvh bg-[#0A0F14] px-3 py-6 text-white sm:px-4 sm:py-10">
      <TrainingLabView
        viewerId={viewerId}
        isGuest={isGuest}
        runs={data.runs}
        vdot={data.vdot}
        vdotHint={data.vdotHint}
        checklist={data.checklist}
        defaultRunId={data.defaultRunId}
        defaultHrMax={data.defaultHrMax}
        defaultHrRest={data.garminRestingHr}
        garminMaxHr={data.garminMaxHr}
        isGarminConnected={data.isGarminConnected}
      />
    </main>
  )
}
