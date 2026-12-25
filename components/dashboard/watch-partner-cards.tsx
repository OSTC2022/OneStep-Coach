'use client'

import { useEffect, useState } from 'react'
import { Watch } from 'lucide-react'
import { getWatchPartnerAvailabilityAction } from '@/lib/actions/watch-partners'
import { WATCH_PARTNER_PENDING, type WatchPartnerAvailability } from '@/lib/watch-partners'
import { cn } from '@/lib/utils'

type WatchPartnerDef = {
  id: keyof WatchPartnerAvailability
  name: string
  /** 브랜드 구분용 작은 점 색 (다크 + 라임 톤 위에 포인트 한 점만) */
  dot: string
}

const WATCH_PARTNERS: readonly WatchPartnerDef[] = [
  { id: 'coros', name: '코로스 (COROS)', dot: '#F97316' },
  { id: 'suunto', name: '순토 (Suunto)', dot: '#38BDF8' },
]

const PENDING_BADGE = '파트너 승인 대기 · 준비 중'
const APPROVED_BADGE = '파트너 승인 완료'
const PENDING_DESC = '승인 후 가민과 동일하게 러닝 기록이 자동 연동됩니다.'
const APPROVED_DESC = '파트너 승인 완료 · 연동 화면을 준비 중입니다.'

/**
 * 시계 연동(가민 카드 아래) — 코로스·순토 안내 카드 2장.
 *  · 파트너 승인 전에는 거짓 OAuth 버튼 없이 '파트너 승인 대기 · 준비 중' 배지와 짧은 안내만 보여 준다.
 *  · `initial` 을 주면 서버에서 읽은 값을 그대로 쓰고(WatchConnectSection), 없으면 마운트 시 서버 액션으로 확인한다(시계 연동 모달).
 */
export function WatchPartnerCards({
  initial,
  className,
}: {
  initial?: WatchPartnerAvailability
  className?: string
}) {
  const [available, setAvailable] = useState<WatchPartnerAvailability>(initial ?? WATCH_PARTNER_PENDING)

  useEffect(() => {
    if (initial) {
      setAvailable(initial)
      return
    }
    let cancelled = false
    void getWatchPartnerAvailabilityAction()
      .then((next) => {
        if (!cancelled) setAvailable(next)
      })
      .catch(() => {
        /* 실패 시 기본값(승인 대기) 유지 */
      })
    return () => {
      cancelled = true
    }
  }, [initial])

  return (
    <div className={cn('space-y-2', className)} data-testid="watch-partner-cards">
      {WATCH_PARTNERS.map((partner) => {
        const approved = Boolean(available[partner.id])
        return (
          <div
            key={partner.id}
            data-testid={`watch-partner-${partner.id}`}
            data-watch-state={approved ? 'approved' : 'pending'}
            className="flex flex-col gap-1.5 rounded-xl border border-border bg-card px-3 py-3"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground">
                <Watch className="h-4 w-4 shrink-0 text-[#AAFF00]" />
                <span className="truncate">{partner.name}</span>
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: partner.dot }}
                  aria-hidden
                />
              </p>
              <span
                data-testid={`watch-partner-${partner.id}-badge`}
                className="ml-auto shrink-0 rounded-full border border-[#AAFF00]/35 bg-[#AAFF00]/10 px-2.5 py-0.5 text-[10px] leading-none font-bold whitespace-nowrap text-[#AAFF00]"
              >
                {approved ? APPROVED_BADGE : PENDING_BADGE}
              </span>
            </div>
            <p
              data-testid={`watch-partner-${partner.id}-desc`}
              className="text-[11px] leading-relaxed text-muted-foreground"
            >
              {approved ? APPROVED_DESC : PENDING_DESC}
            </p>
          </div>
        )
      })}
    </div>
  )
}
