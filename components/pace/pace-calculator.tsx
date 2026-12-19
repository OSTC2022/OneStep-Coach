'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  RACE_DISTANCES,
  buildVdotResult,
  formatLap,
  formatPace,
  formatRaceTime,
  parseRaceDistanceParam,
  splitHms,
  validateRaceInput,
  type RaceDistanceKey,
  type VdotResult,
} from '@/lib/vdot'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

const PRESETS: Array<{ label: string; distance: RaceDistanceKey; seconds: number }> = [
  { label: '10K 50분', distance: '10k', seconds: 50 * 60 },
  { label: '10K 40분', distance: '10k', seconds: 40 * 60 },
  { label: '하프 1시간 35분', distance: 'half', seconds: 95 * 60 },
  { label: '풀코스 3시간 30분', distance: 'full', seconds: 3 * 3600 + 30 * 60 },
]

const DISTANCE_KEYS = Object.keys(RACE_DISTANCES) as RaceDistanceKey[]

function parseClock(hours: string, minutes: string, seconds: string): number {
  const h = Number(hours || 0)
  const m = Number(minutes || 0)
  const s = Number(seconds || 0)
  if (![h, m, s].every((value) => Number.isFinite(value) && value >= 0)) return Number.NaN
  return h * 3600 + m * 60 + s
}

function resultShareUrl(
  distance: RaceDistanceKey,
  seconds: number,
  variant: 'public' | 'portal',
): string {
  const url =
    variant === 'portal'
      ? new URL(window.location.href)
      : new URL('/pace', window.location.origin)
  if (variant === 'portal') {
    url.searchParams.set('tab', 'vdot')
  }
  url.searchParams.set('dist', distance)
  url.searchParams.set('sec', String(Math.round(seconds)))
  return url.toString()
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.left = '-9999px'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  }
}

async function downloadResultImage(result: VdotResult, distance: RaceDistanceKey, seconds: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1920
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  if (document.fonts?.ready) await document.fonts.ready
  const sans = getComputedStyle(document.documentElement).getPropertyValue('--font-noto-sans-kr').trim()
  const font = sans ? `${sans}, sans-serif` : 'sans-serif'

  ctx.fillStyle = '#0A0F14'
  ctx.fillRect(0, 0, 1080, 1920)
  ctx.fillStyle = '#A3E635'
  ctx.font = `700 28px ${font}`
  ctx.fillText('ONE STEP PACE', 72, 110)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `800 54px ${font}`
  ctx.fillText('러닝 페이스 계산기', 72, 180)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = `500 28px ${font}`
  ctx.fillText(
    `${RACE_DISTANCES[distance].fullLabel}  ${formatRaceTime(seconds)}`,
    72,
    236,
  )

  ctx.fillStyle = '#A3E635'
  ctx.font = `800 120px ${font}`
  ctx.fillText(result.vdotLabel, 72, 390)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `700 36px ${font}`
  ctx.fillText(`VDOT  ·  ${result.level}`, 72, 450)

  let y = 540
  ctx.font = `700 30px ${font}`
  ctx.fillStyle = '#A3E635'
  ctx.fillText('종목별 예상 기록', 72, y)
  y += 54
  ctx.font = `600 32px ${font}`
  for (const race of result.predictions) {
    ctx.fillStyle = '#FFFFFF'
    ctx.fillText(race.label, 72, y)
    ctx.fillText(formatRaceTime(race.seconds), 360, y)
    ctx.fillStyle = '#A3E635'
    ctx.fillText(formatPace(race.paceSecPerKm), 680, y)
    y += 58
  }

  y += 28
  ctx.fillStyle = '#A3E635'
  ctx.font = `700 30px ${font}`
  ctx.fillText('훈련 페이스 존', 72, y)
  y += 54
  for (const zone of result.zones) {
    ctx.fillStyle = '#FFFFFF'
    ctx.font = `700 30px ${font}`
    ctx.fillText(`${zone.key}  ${zone.name}`, 72, y)
    ctx.fillStyle = '#A3E635'
    ctx.font = `600 28px ${font}`
    ctx.fillText(`${formatPace(zone.fastSecPerKm)}  ~  ${formatPace(zone.slowSecPerKm)}`, 360, y)
    y += 52
  }

  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.font = `500 24px ${font}`
  ctx.fillText('ONE STEP TRAINING CENTER  ·  @onesteptc', 72, 1820)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('png'))), 'image/png')
  })
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = `onestep-pace-${distance}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(href), 1500)
}

export function PaceCalculator({
  initialDist,
  initialSec,
  consultHref = '/#contact',
  phone = '',
  variant = 'public',
}: {
  initialDist?: string
  initialSec?: string
  consultHref?: string
  phone?: string
  variant?: 'public' | 'portal'
}) {
  const isPortal = variant === 'portal'
  const restored = useMemo(() => {
    const distance = parseRaceDistanceParam(initialDist)
    const seconds = Number(initialSec)
    if (!distance || !Number.isFinite(seconds) || seconds <= 0) return null
    return { distance, seconds }
  }, [initialDist, initialSec])

  const [distance, setDistance] = useState<RaceDistanceKey>(restored?.distance ?? '10k')
  const [hours, setHours] = useState(restored ? String(splitHms(restored.seconds).hours) : '0')
  const [minutes, setMinutes] = useState(restored ? String(splitHms(restored.seconds).minutes) : '50')
  const [seconds, setSeconds] = useState(restored ? String(splitHms(restored.seconds).seconds) : '0')

  useEffect(() => {
    if (!restored) return
    const parts = splitHms(restored.seconds)
    setDistance(restored.distance)
    setHours(String(parts.hours))
    setMinutes(String(parts.minutes))
    setSeconds(String(parts.seconds))
  }, [restored])

  const totalSeconds = parseClock(hours, minutes, seconds)
  const validation = validateRaceInput(distance, totalSeconds)
  const result = validation.ok ? buildVdotResult(validation.distance, validation.seconds) : null
  const applyHref = result
    ? `/apply?vdot=${Math.round(result.vdot)}&target=${distance}`
    : '/apply'

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    const parts = splitHms(preset.seconds)
    setDistance(preset.distance)
    setHours(String(parts.hours))
    setMinutes(String(parts.minutes))
    setSeconds(String(parts.seconds))
  }

  const copyLink = async () => {
    if (!validation.ok) {
      toast.error(validation.message)
      return
    }
    const href = resultShareUrl(validation.distance, validation.seconds, variant)
    window.history.replaceState(null, '', href)
    const copied = await copyText(href)
    if (copied) toast.success('결과 링크를 복사했습니다.')
    else toast.error('링크를 복사하지 못했습니다. 주소창의 링크를 복사해 주세요.')
  }

  const saveImage = async () => {
    if (!validation.ok || !result) {
      toast.error(validation.ok ? '결과를 먼저 계산해 주세요.' : validation.message)
      return
    }
    try {
      await downloadResultImage(result, validation.distance, validation.seconds)
      toast.success('결과 이미지를 저장했습니다.')
    } catch (error) {
      console.error('[pace] image', error)
      toast.error('결과 이미지를 저장하지 못했습니다.')
    }
  }

  const Shell = isPortal ? 'div' : 'main'

  return (
    <Shell className={cn(isPortal ? 'text-white' : 'min-h-dvh bg-[#0A0F14] text-white')}>
      <div
        className={cn(
          'mx-auto flex w-full max-w-3xl flex-col gap-5',
          isPortal ? 'py-1' : 'px-4 py-6 sm:px-6 sm:py-10',
        )}
      >
        <header className="space-y-3">
          {isPortal ? (
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">VDOT 페이스 계산</h2>
          ) : (
            <>
              <Link href="/" className="text-[11px] font-semibold tracking-[0.28em] text-[#A3E635]">
                ONE STEP TRAINING CENTER
              </Link>
              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">원스텝 러닝 페이스 계산기</h1>
            </>
          )}
          <p className="max-w-xl text-sm leading-relaxed text-white/65">
            VDOT 기반 페이스 계산기입니다. 대회 기록으로 예상 완주 시간과 훈련 페이스 존을 계산합니다.
          </p>
        </header>

        <section className="rounded-2xl border border-[#A3E635]/25 bg-white/[0.03] p-4 sm:p-5">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#A3E635]">기준 종목</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {DISTANCE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setDistance(key)}
                className={cn(
                  'rounded-xl border px-3 py-3 text-left text-sm font-semibold',
                  distance === key
                    ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                    : 'border-white/10 bg-white/[0.03] text-white',
                )}
              >
                {RACE_DISTANCES[key].fullLabel}
              </button>
            ))}
          </div>

          <p className="mt-5 text-xs font-semibold tracking-[0.18em] text-[#A3E635]">기록</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { label: '시', value: hours, set: setHours },
              { label: '분', value: minutes, set: setMinutes },
              { label: '초', value: seconds, set: setSeconds },
            ].map((field) => (
              <label key={field.label} className="space-y-1">
                <span className="text-[11px] text-white/55">{field.label}</span>
                <Input
                  inputMode="numeric"
                  value={field.value}
                  onChange={(event) => field.set(event.target.value.replace(/[^\d]/g, ''))}
                  className="h-12 border-white/15 bg-[#0A0F14] text-center text-lg text-white"
                />
              </label>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {!validation.ok ? (
            <p className="mt-4 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-sm text-amber-100">
              {validation.message}
            </p>
          ) : null}
        </section>

        {result ? (
          <>
            <section className="rounded-2xl border border-[#A3E635]/30 bg-[#A3E635]/8 p-5">
              <p className="text-xs font-semibold tracking-[0.2em] text-[#A3E635]">CURRENT VDOT</p>
              <div className="mt-2 flex items-end justify-between gap-3">
                <p className="text-6xl font-black leading-none text-white">{result.vdotLabel}</p>
                <div className="rounded-full border border-[#A3E635]/40 px-3 py-1 text-right">
                  <p className="text-sm font-bold text-[#A3E635]">{result.level}</p>
                  <p className="text-[11px] text-white/60">{result.levelHint}</p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
              <h2 className="text-lg font-bold">종목별 예상 완주 기록</h2>
              <div className="mt-3 space-y-2">
                {result.predictions.map((race) => (
                  <div
                    key={race.key}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/8 px-3 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold">{race.label}</p>
                      <p className="text-xs text-white/50">{formatPace(race.paceSecPerKm)}</p>
                    </div>
                    <p className="text-lg font-bold text-[#A3E635]">{formatRaceTime(race.seconds)}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-bold">5단계 맞춤 훈련 페이스 존</h2>
              {result.zones.map((zone) => (
                <article key={zone.key} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold tracking-[0.16em] text-[#A3E635]">
                        {zone.key} · {zone.name}
                      </p>
                      <h3 className="mt-1 text-base font-bold">{zone.purpose}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-white/55">{zone.detail}</p>
                    </div>
                    <p className="shrink-0 text-right text-sm font-bold text-[#A3E635]">
                      {formatPace(zone.fastSecPerKm)}
                      <span className="block text-[11px] font-medium text-white/50">
                        ~ {formatPace(zone.slowSecPerKm)}
                      </span>
                    </p>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {zone.laps.map((lap) => (
                      <p key={lap.label} className="rounded-lg bg-black/25 px-2.5 py-2 text-[11px] text-white/75">
                        {lap.label} {formatLap(lap.fastSec)}
                        {Math.round(lap.fastSec) !== Math.round(lap.slowSec)
                          ? ` ~ ${formatLap(lap.slowSec)}`
                          : ''}
                      </p>
                    ))}
                  </div>
                </article>
              ))}
            </section>

            <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
              <h2 className="text-lg font-bold">트랙 훈련 환산표</h2>
              <p className="mt-1 text-xs text-white/50">400m 트랙 기준 · 빠른 페이스부터 표시</p>
              <div className="mt-3 space-y-3">
                {result.zones
                  .filter((zone) => zone.key === 'T' || zone.key === 'I' || zone.key === 'R')
                  .map((zone) => (
                    <div key={zone.key} className="rounded-xl border border-white/8 px-3 py-3">
                      <p className="text-sm font-semibold text-[#A3E635]">
                        {zone.key} · {formatPace(zone.fastSecPerKm)} ~ {formatPace(zone.slowSecPerKm)}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-white/75">
                        {zone.laps
                          .map((lap) => `${lap.label} ${formatLap(lap.fastSec)} ~ ${formatLap(lap.slowSec)}`)
                          .join(' · ')}
                      </p>
                    </div>
                  ))}
              </div>
            </section>

            {result.coachNote ? (
              <section className="rounded-2xl border border-[#A3E635]/25 bg-[#A3E635]/8 px-4 py-4">
                <p className="text-xs font-semibold tracking-[0.16em] text-[#A3E635]">코치 노트</p>
                <p className="mt-2 text-sm leading-relaxed text-white/85">{result.coachNote}</p>
              </section>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-12 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                onClick={() => void copyLink()}
              >
                결과 링크 복사
              </Button>
              <Button
                type="button"
                className="h-12 bg-[#A3E635] text-[#0A0F14] hover:bg-[#A3E635]/90"
                onClick={() => void saveImage()}
              >
                결과 이미지 저장
              </Button>
            </div>

            {!isPortal ? (
              <section className="rounded-2xl border border-[#A3E635]/35 bg-[#0A0F14] px-4 py-5">
                <p className="text-sm font-semibold leading-relaxed text-white">
                  이 페이스 존으로 어떻게 훈련해야 할지 막막하다면? 전 국가대표 이교직 코치의 1:1 폼·페이스 점검을 받아보세요.
                </p>
                <Link
                  href={applyHref}
                  className="mt-4 flex min-h-14 items-center justify-center rounded-2xl bg-[#A3E635] px-4 py-4 text-center text-base font-black leading-snug text-[#0A0F14] no-underline shadow-[0_0_0_1px_rgba(163,230,53,0.4)]"
                >
                  1:1 체험 레슨 / 대비반 신청하기
                </Link>
              </section>
            ) : null}
          </>
        ) : null}

        {!isPortal ? (
          <section className="rounded-2xl border border-[#A3E635]/30 bg-[#A3E635] px-4 py-5 text-[#0A0F14]">
            <p className="text-sm font-semibold leading-relaxed">
              수치는 시작일 뿐, 개인별 주법·심박·부상 이력에 맞춘 페이스 조절이 진짜 기록을 만듭니다.
            </p>
            <p className="mt-2 text-sm font-black">전 국가대표 이교직 코치 · 원스텝 트레이닝 센터 상담하기</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={applyHref}
                className="rounded-full bg-[#0A0F14] px-4 py-2 text-sm font-bold text-[#A3E635]"
              >
                체험 수업 신청
              </Link>
              <a
                href={consultHref}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-[#0A0F14]/20 px-4 py-2 text-sm font-bold"
              >
                카카오 상담
              </a>
              {phone ? (
                <a
                  href={`tel:${phone.replace(/-/g, '')}`}
                  className="rounded-full border border-[#0A0F14]/20 px-4 py-2 text-sm font-bold"
                >
                  {phone}
                </a>
              ) : null}
            </div>
          </section>
        ) : (
          <p className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-white/65">
            수치는 시작일 뿐, 개인별 주법·심박·부상 이력에 맞춘 페이스는 코치와 함께 조절하세요.
          </p>
        )}
      </div>
    </Shell>
  )
}
