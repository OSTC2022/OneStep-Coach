'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, ImagePlus, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import {
  renderStoryCard,
  storyCanvasToPngBlob,
  type StoryCardLayout,
  type StoryCardPayload,
  type StoryCardTheme,
  type StoryCardToggles,
  type StoryStickerInk,
} from '@/lib/running-badges/story-card-render'
import { OnestepPulseSymbol } from '@/components/dashboard/onestep-pulse-symbol'
import type { StoryBadgeSource, StoryRunSource } from '@/components/dashboard/running-story-card-context'
import { getRunningBadgeShelf } from '@/lib/actions/running-badges'
import { runningBadgeStoryRecord, type RunningBadgeCode } from '@/lib/running-badges/catalog'
import { cn } from '@/lib/utils'

type StoryRequest =
  | { kind: 'run'; run: StoryRunSource }
  | { kind: 'badge'; badge: StoryBadgeSource }

const THEMES: Array<{ id: StoryCardTheme; label: string }> = [
  { id: 'photo', label: '사진 오버레이' },
  { id: 'neon', label: '다크 네온' },
  { id: 'white', label: '클린 화이트' },
]

const STICKER_INKS: Array<{ id: StoryStickerInk; label: string; hint: string; color: string }> = [
  { id: 'white', label: '화이트', hint: '어두운 사진', color: '#FFFFFF' },
  { id: 'lime', label: '네온 라임', hint: '원스텝 포인트', color: '#A3E635' },
  { id: 'black', label: '블랙', hint: '밝은 사진', color: '#0A0F14' },
]

const LAYOUTS: Array<{ id: StoryCardLayout; label: string }> = [
  { id: 'stats', label: '하단 3단' },
  { id: 'impact', label: '빅 넘버' },
  { id: 'minimal', label: '상단 바' },
  { id: 'poster', label: '포스터' },
  { id: 'sticker', label: '투명 스티커' },
  { id: 'celebrate', label: '뱃지 달성' },
]

const DEFAULT_TOGGLES: StoryCardToggles = {
  distance: true,
  pace: true,
  duration: true,
  heartRate: true,
  date: true,
  comment: true,
  badge: true,
}

const TOGGLE_ITEMS: Array<{ key: keyof StoryCardToggles; label: string }> = [
  { key: 'pace', label: '페이스' },
  { key: 'duration', label: '시간' },
  { key: 'heartRate', label: '심박' },
  { key: 'comment', label: '한 줄 코멘트' },
  { key: 'distance', label: '거리' },
  { key: 'date', label: '날짜' },
]

function loadPhoto(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('photo'))
    }
    image.src = url
  })
}

type EarnedStoryBadge = {
  code: RunningBadgeCode
  title: string
  earnedAt: string | null
  recordLabel: string
}

export function RunningStoryCardDialog({
  memberId,
  memberName,
  request,
  onClose,
}: {
  memberId: string
  memberName: string
  request: StoryRequest | null
  onClose: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const [canvasNode, setCanvasNode] = useState<HTMLCanvasElement | null>(null)
  const setCanvas = useCallback((node: HTMLCanvasElement | null) => {
    canvasRef.current = node
    setCanvasNode(node)
  }, [])
  const [theme, setTheme] = useState<StoryCardTheme>('neon')
  const [layout, setLayout] = useState<StoryCardLayout>('stats')
  const [stickerInk, setStickerInk] = useState<StoryStickerInk>('white')
  const [caption, setCaption] = useState('')
  const [toggles, setToggles] = useState<StoryCardToggles>(DEFAULT_TOGGLES)
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)
  const [rendering, setRendering] = useState(false)
  const [earnedBadges, setEarnedBadges] = useState<EarnedStoryBadge[]>([])
  const [selectedBadge, setSelectedBadge] = useState<RunningBadgeCode | null>(null)
  const badgeChoiceTouched = useRef(false)

  useEffect(() => {
    if (!request) return
    setCaption('')
    setToggles(DEFAULT_TOGGLES)
    setPhoto(null)
    setTheme('neon')
    setLayout(request.kind === 'badge' ? 'celebrate' : 'stats')
    setStickerInk('white')
    setSelectedBadge(request.kind === 'badge' ? request.badge.code : null)
    badgeChoiceTouched.current = request.kind === 'badge'
  }, [request])

  useEffect(() => {
    if (!request || !memberId) return
    let cancelled = false
    void getRunningBadgeShelf(memberId).then((shelf) => {
      if (cancelled || !shelf) return
      const earned = shelf.items
        .filter((item) => item.earned)
        .map((item) => ({
          code: item.code,
          title: item.title,
          earnedAt: item.earnedAt,
          recordLabel: runningBadgeStoryRecord(item),
        }))
      setEarnedBadges(earned)
      if (request.kind === 'run' && !badgeChoiceTouched.current) {
        const featured = shelf.featuredCode && earned.some((item) => item.code === shelf.featuredCode)
          ? shelf.featuredCode
          : null
        setSelectedBadge(featured)
      }
    })
    return () => {
      cancelled = true
    }
  }, [memberId, request])

  const payload = useMemo<StoryCardPayload | null>(() => {
    if (!request) return null
    const chosen = earnedBadges.find((item) => item.code === selectedBadge) ?? null
    const awaitingShelfBadge =
      request.kind === 'badge' && selectedBadge === request.badge.code && !chosen
    const badgeCode = chosen?.code ?? (awaitingShelfBadge ? request.badge.code : null)
    const badgeTitle =
      chosen?.title ??
      (request.kind === 'badge' && badgeCode === request.badge.code ? request.badge.title : null)
    const earnedDateKey =
      chosen?.earnedAt?.slice(0, 10) ??
      (request.kind === 'badge' && badgeCode === request.badge.code
        ? request.badge.earnedAt?.slice(0, 10) ?? null
        : null)
    const recordLabel =
      chosen?.recordLabel ??
      (request.kind === 'badge' && badgeCode === request.badge.code ? request.badge.recordLabel ?? null : null)
    const showBadge = Boolean(badgeCode && badgeTitle)

    if (request.kind === 'run') {
      return {
        kind: 'run',
        memberName,
        distanceKm: request.run.distanceKm,
        pace: request.run.pace,
        duration: request.run.duration,
        heartRate: request.run.heartRate ?? null,
        dateKey: request.run.dateKey,
        badgeCode,
        badgeTitle,
        earnedDateKey,
        recordLabel,
        caption,
        toggles: { ...toggles, badge: showBadge },
      }
    }
    return {
      kind: 'badge',
      memberName,
      distanceKm: request.badge.distanceKm,
      pace: request.badge.pace,
      duration: request.badge.duration,
      heartRate: request.badge.heartRate ?? null,
      dateKey: request.badge.dateKey ?? request.badge.earnedAt?.slice(0, 10) ?? null,
      badgeCode,
      badgeTitle,
      earnedDateKey,
      recordLabel,
      caption,
      toggles: { ...toggles, badge: showBadge || layout === 'celebrate' },
    }
  }, [caption, earnedBadges, layout, memberName, request, selectedBadge, toggles])

  useEffect(() => {
    const canvas = canvasNode
    if (!canvas || !payload || !request) return
    let cancelled = false
    setRendering(true)
    void renderStoryCard({ canvas, theme, layout, payload, photo, stickerInk })
      .catch((error) => {
        console.error('[story-card] render', error)
        if (!cancelled) toast.error('스토리 카드를 그리지 못했습니다.')
      })
      .finally(() => {
        if (!cancelled) setRendering(false)
      })
    return () => {
      cancelled = true
    }
  }, [canvasNode, layout, payload, photo, request, stickerInk, theme])

  const exportPng = async () => {
    const canvas = canvasRef.current
    if (!canvas) throw new Error('canvas')
    if (payload) await renderStoryCard({ canvas, theme, layout, payload, photo, stickerInk })
    return storyCanvasToPngBlob(canvas)
  }

  const downloadName = () =>
    `${layout === 'sticker' ? 'onestep-sticker' : 'onestep-story'}-${Date.now()}.png`

  const downloadPng = async () => {
    try {
      const blob = await exportPng()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = downloadName()
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      toast.success(layout === 'sticker' ? '투명 스티커 PNG를 저장했습니다.' : '스토리 이미지를 저장했습니다.')
    } catch (error) {
      console.error('[story-card] download', error)
      toast.error('이미지 저장에 실패했습니다.')
    }
  }

  const sharePng = async () => {
    try {
      const blob = await exportPng()
      const file = new File([blob], layout === 'sticker' ? 'onestep-sticker.png' : 'onestep-story.png', {
        type: 'image/png',
      })
      const shareData = { files: [file], title: 'ONE STEP RUN', text: '오늘의 러닝' }
      if (navigator.canShare?.(shareData) && navigator.share) {
        await navigator.share(shareData)
        return
      }
      await downloadPng()
      toast.message('이 브라우저는 바로 공유를 지원하지 않아 이미지를 저장했습니다.')
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      console.error('[story-card] share', error)
      toast.error('공유하지 못했습니다. 이미지 저장을 이용해 주세요.')
    }
  }

  const showPhotoPicker = layout !== 'sticker' && layout !== 'celebrate'

  return (
    <Dialog open={Boolean(request)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        mobileSheet
        className="max-h-[92dvh] w-full max-w-full overflow-x-hidden overflow-y-auto border-[#A3E635]/25 bg-[#0A0F14] p-4 text-white sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="text-base font-semibold tracking-tight text-white">
            스토리 카드 만들기
          </DialogTitle>
        </DialogHeader>

        <div className="flex w-full max-w-full flex-wrap gap-1.5 overflow-x-hidden">
          {THEMES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTheme(item.id)}
              className={cn(
                'min-w-[4.5rem] flex-1 rounded-full border px-2 py-1.5 text-[11px] font-semibold',
                theme === item.id
                  ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                  : 'border-white/15 bg-white/5 text-white/80',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold tracking-wide text-white/55">레이아웃</p>
          <div className="flex w-full max-w-full flex-wrap gap-1.5 overflow-x-hidden pb-1">
            {LAYOUTS.filter((item) => item.id !== 'celebrate' || request?.kind === 'badge').map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLayout(item.id)}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold',
                  layout === item.id
                    ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                    : 'border-white/15 bg-white/5 text-white/80',
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold tracking-wide text-white/55">뱃지 추가</p>
          <div className="flex w-full max-w-full flex-wrap gap-1.5 overflow-x-hidden pb-1">
            <button
              type="button"
              onClick={() => {
                badgeChoiceTouched.current = true
                setSelectedBadge(null)
              }}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold',
                selectedBadge == null
                  ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                  : 'border-white/15 bg-white/5 text-white/80',
              )}
            >
              표시 안 함
            </button>
            {earnedBadges.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  badgeChoiceTouched.current = true
                  setSelectedBadge(item.code)
                }}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold',
                  selectedBadge === item.code
                    ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                    : 'border-white/15 bg-white/5 text-white/80',
                )}
              >
                {item.title}
              </button>
            ))}
          </div>
        </div>

        {layout === 'sticker' ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold tracking-wide text-white/55">스티커 색상</p>
            <div className="flex w-full max-w-full flex-wrap gap-1.5 overflow-x-hidden">
              {STICKER_INKS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStickerInk(item.id)}
                  className={cn(
                    'flex flex-1 flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold',
                    stickerInk === item.id
                      ? 'border-[#A3E635] bg-[#A3E635]/15 text-white'
                      : 'border-white/15 bg-white/5 text-white/75',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-full',
                      item.id === 'black' ? 'bg-white' : 'bg-[#0A0F14]',
                    )}
                  >
                    <OnestepPulseSymbol color={item.color} className="h-7 w-7" />
                  </span>
                  <span>{item.label}</span>
                  <span className="text-[10px] font-medium text-white/45">{item.hint}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div
          className={cn(
            'mx-auto w-full max-w-[min(100%,240px)] overflow-hidden rounded-[1.4rem] border border-white/10 shadow-[0_20px_60px_rgba(0,0,0,0.45)]',
            layout === 'sticker'
              ? stickerInk === 'black'
                ? 'bg-[length:16px_16px] bg-[linear-gradient(45deg,#d5dbe3_25%,transparent_25%),linear-gradient(-45deg,#d5dbe3_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#d5dbe3_75%),linear-gradient(-45deg,transparent_75%,#d5dbe3_75%)] bg-[#f4f6f8]'
                : 'bg-[length:16px_16px] bg-[linear-gradient(45deg,#2a3140_25%,transparent_25%),linear-gradient(-45deg,#2a3140_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#2a3140_75%),linear-gradient(-45deg,transparent_75%,#2a3140_75%)] bg-[#1a2030]'
              : 'bg-black',
          )}
        >
          <canvas
            ref={setCanvas}
            width={1080}
            height={1920}
            className="block h-auto w-full max-w-full bg-transparent"
            aria-label="스토리 카드 미리보기"
          />
        </div>
        {rendering ? <p className="text-center text-[11px] text-white/50">카드를 그리는 중…</p> : null}
        {layout === 'sticker' ? (
          <p className="text-center text-[11px] leading-relaxed text-white/55">
            배경 없는 PNG입니다. 인스타 스토리에서 사진·영상 위에 스티커처럼 올려 크기와 위치를 조절하세요.
          </p>
        ) : null}

        {showPhotoPicker ? (
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file) return
                void loadPhoto(file)
                  .then(setPhoto)
                  .catch(() => toast.error('사진을 불러오지 못했습니다.'))
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full border-[#A3E635]/40 bg-transparent text-[#A3E635] hover:bg-[#A3E635]/10 hover:text-[#A3E635]"
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus className="mr-2 h-4 w-4" />
              {photo ? '러닝 사진 바꾸기' : '러닝 사진 올리기'}
            </Button>
          </div>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="story-caption" className="text-xs text-white/70">
            한 줄 코멘트
          </Label>
          <Input
            id="story-caption"
            value={caption}
            maxLength={28}
            placeholder="오늘도 한 걸음!"
            disabled={!toggles.comment}
            onChange={(event) => setCaption(event.target.value)}
            className="border-white/15 bg-white/5 text-white placeholder:text-white/35"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {TOGGLE_ITEMS.map(({ key, label }) => (
            <label
              key={key}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs"
            >
              <Checkbox
                checked={toggles[key]}
                onCheckedChange={(checked) =>
                  setToggles((current) => ({ ...current, [key]: checked === true }))
                }
                className="border-white/30 data-[state=checked]:border-[#A3E635] data-[state=checked]:bg-[#A3E635] data-[state=checked]:text-[#0A0F14]"
              />
              <span className="text-white/85">{label}</span>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 pb-1">
          <Button
            type="button"
            variant="outline"
            className="h-11 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
            onClick={() => void downloadPng()}
          >
            <Download className="mr-2 h-4 w-4" />
            {layout === 'sticker' ? '스티커 저장' : '이미지 저장 (PNG)'}
          </Button>
          <Button
            type="button"
            className="h-11 bg-[#A3E635] text-[#0A0F14] hover:bg-[#A3E635]/90"
            onClick={() => void sharePng()}
          >
            <Share2 className="mr-2 h-4 w-4" />
            공유하기
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
