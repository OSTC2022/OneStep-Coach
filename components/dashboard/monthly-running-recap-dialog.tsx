'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { getMonthlyRunningRecap } from '@/lib/actions/monthly-running-recap'
import { getKstDateKey } from '@/lib/date'
import { shiftKstDateKeyMonths } from '@/lib/running-league/month-range'
import { formatRecapDelta, formatRecapKm, formatRecapMonthLabel } from '@/lib/running-recap/format'
import {
  recapCanvasToPngBlob,
  renderMonthlyRecapCard,
} from '@/lib/running-recap/render'
import type { MonthlyRunningRecap } from '@/lib/running-recap/types'

export function MonthlyRunningRecapDialog({
  memberId,
  open,
  onOpenChange,
}: {
  memberId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const currentMonth = getKstDateKey().slice(0, 7)
  const [monthKey, setMonthKey] = useState(currentMonth)
  const [recap, setRecap] = useState<MonthlyRunningRecap | null>(null)
  const [loading, setLoading] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setLoading(true)
    setRecap(null)
    void getMonthlyRunningRecap({ memberId, monthKey })
      .then((next) => {
        if (cancelled) return
        setRecap(next)
      })
      .catch((error) => {
        console.error('[running-recap] load', error)
        if (!cancelled) toast.error('월간 리캡을 불러오지 못했습니다.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [memberId, monthKey, open])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!open || !canvas) return
    if (!recap) {
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#090D12'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
      }
      return
    }
    void renderMonthlyRecapCard(canvas, recap).catch((error) => {
      console.error('[running-recap] render', error)
      toast.error('리캡 카드를 그리지 못했습니다.')
    })
  }, [open, recap])

  const shiftMonth = (delta: number) => {
    const next = shiftKstDateKeyMonths(`${monthKey}-01`, delta).slice(0, 7)
    if (next > currentMonth) return
    setMonthKey(next)
  }

  const exportPng = async () => {
    const canvas = canvasRef.current
    if (!canvas || !recap) throw new Error('canvas')
    await renderMonthlyRecapCard(canvas, recap)
    return recapCanvasToPngBlob(canvas)
  }

  const downloadPng = async () => {
    try {
      const blob = await exportPng()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `onestep-recap-${monthKey}.png`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      toast.success('리캡 이미지를 저장했습니다.')
    } catch (error) {
      console.error('[running-recap] download', error)
      toast.error('이미지 저장에 실패했습니다.')
    }
  }

  const sharePng = async () => {
    try {
      const blob = await exportPng()
      const file = new File([blob], `onestep-recap-${monthKey}.png`, { type: 'image/png' })
      const shareData = {
        files: [file],
        title: 'ONE STEP MONTHLY RECAP',
        text: `${formatRecapMonthLabel(monthKey)} 러닝 리캡`,
      }
      if (navigator.canShare?.(shareData) && navigator.share) {
        await navigator.share(shareData)
        return
      }
      await downloadPng()
      toast.message('이 브라우저는 바로 공유를 지원하지 않아 이미지를 저장했습니다.')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('[running-recap] share', error)
      toast.error('공유하지 못했습니다. 이미지 저장을 이용해 주세요.')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        mobileSheet
        className="flex max-h-[92dvh] flex-col overflow-hidden border-[#A3E635]/25 bg-[#090D12] p-4 text-white sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="text-base font-semibold tracking-tight text-white">
            월간 러닝 리캡
          </DialogTitle>
          <DialogDescription className="text-white/55">
            선택한 달의 러닝 기록을 한눈에 보고 스토리 이미지로 저장할 수 있습니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 border-white/15 bg-transparent text-white"
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft className="h-4 w-4" />
            이전 달
          </Button>
          <p className="text-sm font-semibold text-[#A3E635]">{formatRecapMonthLabel(monthKey)}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 border-white/15 bg-transparent text-white"
            disabled={monthKey >= currentMonth}
            onClick={() => shiftMonth(1)}
          >
            다음 달
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        {recap ? (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
              <p className="text-white/50">총 거리</p>
              <p className="text-lg font-black text-[#A3E635]">{formatRecapKm(recap.totalKm)}km</p>
              <p className="text-white/70">{formatRecapDelta(recap.deltaKm)}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
              <p className="text-white/50">러닝</p>
              <p className="text-lg font-black">{recap.runCount}회</p>
              <p className="text-white/70">최장 {formatRecapKm(recap.longestKm)}km</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
              <p className="text-white/50">순위</p>
              <p className="text-lg font-black">{recap.rank ? `${recap.rank}위` : '순위 없음'}</p>
              <p className="text-white/70">
                {recap.topPercent ? `상위 ${recap.topPercent}%` : '순위 없음'}
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
              <p className="text-white/50">뱃지 · 러닝화</p>
              <p className="truncate font-semibold">{recap.badgeTitle ?? '이번 달 획득 없음'}</p>
              <p className="truncate text-white/70">{recap.shoeName ?? '러닝화 미지정'}</p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-white/60">{loading ? '리캡을 집계하는 중…' : '리캡 데이터가 없습니다.'}</p>
        )}

        <canvas
          ref={canvasRef}
          width={1080}
          height={1920}
          className="mx-auto h-auto w-full max-w-[280px] rounded-xl border border-white/10 bg-[#090D12]"
          aria-label="월간 러닝 리캡 미리보기"
        />
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 border-white/15 bg-transparent text-white"
            disabled={!recap || loading}
            onClick={() => void downloadPng()}
          >
            <Download className="mr-1.5 h-4 w-4" />
            이미지 저장
          </Button>
          <Button
            type="button"
            className="h-11 bg-[#A3E635] text-[#090D12] hover:bg-[#A3E635]/90"
            disabled={!recap || loading}
            onClick={() => void sharePng()}
          >
            <Share2 className="mr-1.5 h-4 w-4" />
            인스타 스토리 공유
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function MonthlyRunningRecapButton({ memberId }: { memberId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between rounded-2xl border border-[#A3E635]/30 bg-[#A3E635]/10 px-4 py-3 text-left"
      >
        <span>
          <span className="block text-[11px] font-semibold tracking-[0.16em] text-[#A3E635]">
            MONTHLY RECAP
          </span>
          <span className="mt-0.5 block text-sm font-bold text-white">월간 러닝 리캡</span>
        </span>
        <span className="text-xs font-semibold text-[#A3E635]">스토리로 보기</span>
      </button>
      <MonthlyRunningRecapDialog memberId={memberId} open={open} onOpenChange={setOpen} />
    </>
  )
}
