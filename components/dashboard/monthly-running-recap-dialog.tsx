'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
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
import {
  RECAP_ACCENTS,
  RECAP_DEFAULT_ACCENT,
  RECAP_DEFAULT_THEME,
  RECAP_DEFAULT_VERSION,
  RECAP_TEXT_THEMES,
  RECAP_VERSIONS,
  formatRecapDelta,
  formatRecapKm,
  formatRecapMonthLabel,
  recapVersionFileName,
} from '@/lib/running-recap/format'
import {
  recapCanvasToPngBlob,
  renderMonthlyRecapCard,
} from '@/lib/running-recap/render'
import type {
  MonthlyRecapAccentId,
  MonthlyRecapTextThemeId,
  MonthlyRecapVersionId,
  MonthlyRunningRecap,
} from '@/lib/running-recap/types'

/** 투명 버전 미리보기 — 화이트 글자용 다크 슬레이트 체크무늬 (내보내는 PNG 는 α=0 투명 유지) */
const DARK_CHECKER_STYLE: React.CSSProperties = {
  backgroundColor: '#1e2430',
  backgroundImage:
    'linear-gradient(45deg,#283142 25%,transparent 25%),linear-gradient(-45deg,#283142 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#283142 75%),linear-gradient(-45deg,transparent 75%,#283142 75%)',
  backgroundSize: '18px 18px',
  backgroundPosition: '0 0,0 9px,9px -9px,-9px 0',
}

/** 투명 버전 미리보기 — 블랙 글자용 밝은 체크무늬 */
const LIGHT_CHECKER_STYLE: React.CSSProperties = {
  backgroundColor: '#e2e8f0',
  backgroundImage:
    'linear-gradient(45deg,#f8fafc 25%,transparent 25%),linear-gradient(-45deg,#f8fafc 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#f8fafc 75%),linear-gradient(-45deg,transparent 75%,#f8fafc 75%)',
  backgroundSize: '18px 18px',
  backgroundPosition: '0 0,0 9px,9px -9px,-9px 0',
}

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
  const [versionId, setVersionId] = useState<MonthlyRecapVersionId>(RECAP_DEFAULT_VERSION)
  const [theme, setTheme] = useState<MonthlyRecapTextThemeId>(RECAP_DEFAULT_THEME)
  const [accent, setAccent] = useState<MonthlyRecapAccentId>(RECAP_DEFAULT_ACCENT)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([])
  const versionIndex = Math.max(
    0,
    RECAP_VERSIONS.findIndex((v) => v.id === versionId),
  )
  const activeVersion = RECAP_VERSIONS[versionIndex]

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

  // 버전 4종 캔버스를 한 번에 다시 그린다 (현재 테마·포인트 옵션 적용. 1번 클래식은 옵션과 무관하게 고정)
  useEffect(() => {
    if (!open) return
    let cancelled = false
    RECAP_VERSIONS.forEach((v, i) => {
      const canvas = canvasRefs.current[i]
      if (!canvas) return
      if (!recap) {
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          if (!v.transparent) {
            ctx.fillStyle = '#090D12'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
          }
        }
        return
      }
      void renderMonthlyRecapCard(canvas, recap, { version: v.id, theme, accent }).catch((error) => {
        if (cancelled) return
        console.error('[running-recap] render', error)
        toast.error('리캡 카드를 그리지 못했습니다.')
      })
    })
    return () => {
      cancelled = true
    }
  }, [open, recap, theme, accent])

  // 모달을 열면 현재 버전 슬라이드 위치로 맞춘다
  useEffect(() => {
    if (!open) return
    const el = scrollerRef.current
    if (!el) return
    const raf = requestAnimationFrame(() => {
      if (el.clientWidth > 0) el.scrollLeft = versionIndex * el.clientWidth
    })
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const shiftMonth = (delta: number) => {
    const next = shiftKstDateKeyMonths(`${monthKey}-01`, delta).slice(0, 7)
    if (next > currentMonth) return
    setMonthKey(next)
  }

  const onScrollerScroll = useCallback(() => {
    const el = scrollerRef.current
    if (!el || el.clientWidth <= 0) return
    const next = Math.max(
      0,
      Math.min(RECAP_VERSIONS.length - 1, Math.round(el.scrollLeft / el.clientWidth)),
    )
    setVersionId((prev) => (prev === RECAP_VERSIONS[next].id ? prev : RECAP_VERSIONS[next].id))
  }, [])

  const goToVersion = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(RECAP_VERSIONS.length - 1, next))
    setVersionId(RECAP_VERSIONS[clamped].id)
    const el = scrollerRef.current
    if (!el) return
    const left = clamped * el.clientWidth
    if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: 'smooth' })
    else el.scrollLeft = left
  }, [])

  const exportPng = async () => {
    const canvas = canvasRefs.current[versionIndex]
    if (!canvas || !recap) throw new Error('canvas')
    await renderMonthlyRecapCard(canvas, recap, { version: versionId, theme, accent })
    const blob = await recapCanvasToPngBlob(canvas)
    return { blob, fileName: recapVersionFileName(monthKey, versionId) }
  }

  const downloadPng = async () => {
    try {
      const { blob, fileName } = await exportPng()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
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
      const { blob, fileName } = await exportPng()
      const file = new File([blob], fileName, { type: 'image/png' })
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

  const toggleOn = 'border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]'
  const toggleOff = 'border-white/12 bg-white/[0.04] text-white/65 hover:border-white/25'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        mobileSheet
        data-testid="monthly-recap-dialog"
        className="flex max-h-[92dvh] flex-col overflow-hidden border-[#A3E635]/25 bg-[#090D12] p-4 text-white sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="text-base font-semibold tracking-tight text-white">
            월간 러닝 리캡
          </DialogTitle>
          <DialogDescription className="text-white/55">
            선택한 달의 러닝 기록을 4가지 버전의 스토리 이미지로 저장할 수 있습니다.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="recap-month-prev"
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
            data-testid="recap-month-next"
            className="h-8 border-white/15 bg-transparent text-white"
            disabled={monthKey >= currentMonth}
            onClick={() => shiftMonth(1)}
          >
            다음 달
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-0.5">
          {/* 버전 캐러셀 — 좌우 스와이프 · 화살표 · 점 인디케이터 */}
          <div className="relative">
            <div
              ref={scrollerRef}
              onScroll={onScrollerScroll}
              data-testid="recap-version-carousel"
              className="no-scrollbar flex touch-pan-x snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-xl"
            >
              {RECAP_VERSIONS.map((v, i) => (
                <div
                  key={v.id}
                  data-testid={`recap-slide-${v.id}`}
                  className="w-full shrink-0 snap-center px-0.5"
                >
                  <div
                    data-testid={`recap-preview-${v.id}`}
                    data-checker={v.transparent ? (theme === 'white' ? 'dark' : 'light') : 'solid'}
                    className="relative mx-auto aspect-[9/16] w-full max-w-[260px] overflow-hidden rounded-xl ring-1 ring-white/12"
                    style={
                      v.transparent
                        ? theme === 'white'
                          ? DARK_CHECKER_STYLE
                          : LIGHT_CHECKER_STYLE
                        : { backgroundColor: '#090D12' }
                    }
                  >
                    <canvas
                      ref={(el) => {
                        canvasRefs.current[i] = el
                      }}
                      width={1080}
                      height={1920}
                      className="block h-full w-full"
                      data-testid={`recap-canvas-${v.id}`}
                      aria-label={`${v.name} 미리보기`}
                    />
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              data-testid="recap-version-prev"
              aria-label="이전 버전"
              disabled={versionIndex === 0}
              onClick={() => goToVersion(versionIndex - 1)}
              className="absolute top-1/2 left-0.5 -translate-y-1/2 rounded-full border border-white/15 bg-[#090D12]/90 px-2 py-1 text-[16px] leading-none font-bold text-[#A3E635] shadow-sm disabled:opacity-30"
            >
              ‹
            </button>
            <button
              type="button"
              data-testid="recap-version-next"
              aria-label="다음 버전"
              disabled={versionIndex === RECAP_VERSIONS.length - 1}
              onClick={() => goToVersion(versionIndex + 1)}
              className="absolute top-1/2 right-0.5 -translate-y-1/2 rounded-full border border-white/15 bg-[#090D12]/90 px-2 py-1 text-[16px] leading-none font-bold text-[#A3E635] shadow-sm disabled:opacity-30"
            >
              ›
            </button>
          </div>

          <div className="text-center">
            <p
              data-testid="recap-version-name"
              className="text-[12.5px] leading-tight font-extrabold text-white"
            >
              {versionIndex + 1}/{RECAP_VERSIONS.length} · {activeVersion.name}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold text-white/50">{activeVersion.sub}</p>
          </div>

          <div className="flex items-center justify-center gap-1.5" data-testid="recap-version-dots">
            {RECAP_VERSIONS.map((v, i) => (
              <button
                key={v.id}
                type="button"
                data-testid={`recap-version-dot-${i}`}
                aria-label={`${i + 1}번 버전 · ${v.name}`}
                aria-current={i === versionIndex ? 'true' : undefined}
                onClick={() => goToVersion(i)}
                className={`h-2.5 rounded-full transition-all ${
                  i === versionIndex ? 'w-5 bg-[#A3E635]' : 'w-2.5 bg-white/25 hover:bg-white/40'
                }`}
              />
            ))}
          </div>

          {/* 스타일 옵션 — 버전에 맞는 토글만 보여 준다 */}
          {activeVersion.id === 'classic' ? (
            <p
              data-testid="recap-classic-note"
              className="text-center text-[11px] font-semibold text-white/45"
            >
              클래식 리캡은 기본 다크 + 라임 스타일 그대로 저장됩니다.
            </p>
          ) : (
            <div className="space-y-1.5">
              {activeVersion.allowTheme ? (
                <div className="flex items-center gap-2">
                  <span className="w-[44px] shrink-0 text-[11px] font-extrabold text-white/70">
                    텍스트
                  </span>
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">
                    {RECAP_TEXT_THEMES.map((t) => {
                      const on = theme === t.id
                      return (
                        <button
                          key={t.id}
                          type="button"
                          data-testid={`recap-theme-${t.id}`}
                          aria-pressed={on}
                          title={t.hint}
                          onClick={() => setTheme(t.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[12px] font-extrabold transition-colors ${
                            on ? toggleOn : toggleOff
                          }`}
                        >
                          <span
                            className={`inline-block h-3 w-3 rounded-full border ${
                              t.id === 'white'
                                ? 'border-white/40 bg-white'
                                : 'border-white/40 bg-[#0A0F14]'
                            }`}
                          />
                          {t.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
              {activeVersion.allowAccent ? (
                <div className="flex items-center gap-2">
                  <span className="w-[44px] shrink-0 text-[11px] font-extrabold text-white/70">
                    포인트
                  </span>
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
                    {RECAP_ACCENTS.map((a) => {
                      const on = accent === a.id
                      return (
                        <button
                          key={a.id}
                          type="button"
                          data-testid={`recap-accent-${a.id}`}
                          aria-pressed={on}
                          onClick={() => setAccent(a.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[12px] font-extrabold transition-colors ${
                            on ? toggleOn : toggleOff
                          }`}
                        >
                          <span
                            className="inline-block h-3 w-3 rounded-full ring-1 ring-white/25"
                            style={{ backgroundColor: a.color }}
                          />
                          {a.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
              {activeVersion.transparent ? (
                <p className="text-center text-[10.5px] font-semibold text-white/40">
                  내보내는 PNG 는 배경 100% 투명(α=0) — 체크무늬는 미리보기용입니다.
                </p>
              ) : null}
            </div>
          )}

          {/* 이번 달 요약 */}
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
            <p className="text-sm text-white/60">
              {loading ? '리캡을 집계하는 중…' : '리캡 데이터가 없습니다.'}
            </p>
          )}
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            data-testid="recap-download"
            className="h-11 border-white/15 bg-transparent text-white"
            disabled={!recap || loading}
            onClick={() => void downloadPng()}
          >
            <Download className="mr-1.5 h-4 w-4" />
            이미지 저장
          </Button>
          <Button
            type="button"
            data-testid="recap-share"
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
        data-testid="monthly-recap-open"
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
