'use client'

import { useEffect, useState } from 'react'

const DEMO_SCREENS = [
  {
    id: 'ranking',
    label: '랭킹',
    title: '러닝 마일리지 챌린지',
  },
  {
    id: 'pb',
    label: 'PB',
    title: '개인 최고 기록',
  },
  {
    id: 'check',
    label: '체크',
    title: '코치 체크 · 상태',
  },
] as const

const RANKING_ROWS = [
  { rank: 1, name: '김러너', delta: '+2', km: '131.9', highlight: true },
  { rank: 2, name: '박스프린트', delta: '−1', km: '118.4', highlight: false },
  { rank: 3, name: '이페이스', delta: '+1', km: '112.0', highlight: false },
  { rank: 4, name: '최지구력', delta: '−', km: '98.7', highlight: false },
  { rank: 7, name: '나 (예시)', delta: '+3', km: '86.4', highlight: false, me: true },
] as const

const PB_TABS = ['마일리지', '이겨라', '출석왕', 'PB'] as const

const PB_LINES = [
  { color: '#60a5fa', w: '78%' },
  { color: '#fbbf24', w: '62%' },
  { color: '#c084fc', w: '88%' },
  { color: '#fb923c', w: '54%' },
  { color: '#f472b6', w: '71%' },
  { color: '#22d3ee', w: '45%' },
] as const

/** 브랜드 홈 — ONE STEP COACH 가상 데모 (화면 전환) */
export function BrandCoachDemo() {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (paused) return
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % DEMO_SCREENS.length)
    }, 3800)
    return () => window.clearInterval(timer)
  }, [paused])

  const active = DEMO_SCREENS[index]

  return (
    <div
      className="relative mx-auto w-full max-w-md"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="aspect-[9/16] overflow-hidden rounded-[1.75rem] border-[6px] border-[color:var(--bs-black)] bg-[color:var(--bs-black)] shadow-2xl">
        <div className="relative flex h-full flex-col bg-gradient-to-b from-[#0d1b2a] to-[#070d18] p-3.5 text-[color:var(--bs-off)] sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="bs-display text-[10px] tracking-[0.2em] text-[color:var(--bs-lime)]">
              DEMO · ONE STEP COACH
            </p>
            <span className="rounded-sm border border-[color:var(--bs-lime)]/40 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-[color:var(--bs-lime)]">
              가상 예시
            </span>
          </div>

          <p className="mt-3 text-[10px] text-white/45">원스텝 러닝&트레이닝</p>
          <p className="mt-0.5 text-sm font-bold">{active.title}</p>

          <div className="relative mt-3 min-h-0 flex-1 overflow-hidden">
            <div
              key={active.id}
              className="absolute inset-0 animate-[bsDemoFade_0.45s_ease]"
            >
              {active.id === 'ranking' ? <DemoRanking /> : null}
              {active.id === 'pb' ? <DemoPb /> : null}
              {active.id === 'check' ? <DemoCheck /> : null}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {DEMO_SCREENS.map((screen, i) => (
                <button
                  key={screen.id}
                  type="button"
                  aria-label={`${screen.label} 화면`}
                  onClick={() => setIndex(i)}
                  className={[
                    'h-1.5 rounded-full transition-all',
                    i === index
                      ? 'w-5 bg-[color:var(--bs-lime)]'
                      : 'w-1.5 bg-white/25',
                  ].join(' ')}
                />
              ))}
            </div>
            <div className="flex gap-1">
              {DEMO_SCREENS.map((screen, i) => (
                <button
                  key={screen.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={[
                    'rounded px-1.5 py-0.5 text-[9px] font-semibold',
                    i === index
                      ? 'bg-[color:var(--bs-lime)] text-black'
                      : 'border border-white/15 text-white/55',
                  ].join(' ')}
                >
                  {screen.label}
                </button>
              ))}
            </div>
          </div>

          <p className="mt-2 text-[10px] text-white/35">
            화면 자동 전환 · 실제 회원 데이터 아님
          </p>
        </div>
      </div>
    </div>
  )
}

function DemoRanking() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between text-[10px] text-white/55">
        <span>2026.11.1 ~ 11.30</span>
        <span className="rounded border border-white/15 px-1.5 py-0.5">
          전체 랭킹
        </span>
      </div>

      <div className="mt-2 rounded-lg border border-[color:var(--bs-lime)]/35 bg-[color:var(--bs-lime)]/10 px-3 py-2">
        <p className="text-[10px] text-[color:var(--bs-lime)]">진행 중 · 가상</p>
        <div className="mt-1 flex items-end justify-between">
          <p className="text-xl font-black tabular-nums text-[color:var(--bs-lime)]">
            86.4
            <span className="ml-1 text-xs font-semibold text-white/70">km</span>
          </p>
          <p className="text-[10px] text-white/55">목표 100km · 86%</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-[color:var(--bs-lime)]"
            style={{ width: '86%' }}
          />
        </div>
      </div>

      <div className="mt-2 space-y-1.5 overflow-hidden">
        {RANKING_ROWS.map((row) => (
          <div
            key={row.rank}
            className={[
              'flex items-center gap-2 rounded-md border px-2 py-1.5',
              row.highlight
                ? 'border-amber-400/50 bg-amber-400/10'
                : row.me
                  ? 'border-[color:var(--bs-lime)]/40 bg-[color:var(--bs-lime)]/10'
                  : 'border-white/10 bg-white/[0.03]',
            ].join(' ')}
          >
            <span
              className={[
                'flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold',
                row.rank === 1
                  ? 'bg-amber-400 text-black'
                  : row.rank === 2
                    ? 'bg-slate-300 text-black'
                    : row.rank === 3
                      ? 'bg-orange-400/80 text-black'
                      : 'bg-white/10 text-white/80',
              ].join(' ')}
            >
              {row.rank}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-semibold">
                {row.name}
                {row.me ? (
                  <span className="ml-1 text-[9px] text-[color:var(--bs-lime)]">
                    ME
                  </span>
                ) : null}
              </p>
              <p className="text-[9px] text-sky-300">{row.delta}</p>
            </div>
            <p className="text-[12px] font-bold tabular-nums text-[color:var(--bs-lime)]">
              {row.km}km
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}

function DemoPb() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap gap-1">
        {PB_TABS.map((tab) => (
          <span
            key={tab}
            className={[
              'rounded px-2 py-1 text-[10px] font-semibold',
              tab === 'PB'
                ? 'bg-[color:var(--bs-lime)] text-black'
                : 'border border-white/15 text-white/55',
            ].join(' ')}
          >
            {tab}
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {['전체', '남자', '여자', '10km', 'Half'].map((f) => (
          <span
            key={f}
            className={[
              'rounded px-1.5 py-0.5 text-[9px]',
              f === '전체' || f === '10km'
                ? 'border border-[color:var(--bs-lime)] text-[color:var(--bs-lime)]'
                : 'border border-white/10 text-white/40',
            ].join(' ')}
          >
            {f}
          </span>
        ))}
      </div>

      <p className="mt-2 text-center text-[9px] text-white/40">
        전체 회원 그래프 · 이름 선택 시 개인 그래프
      </p>

      <div className="mt-2 flex-1 rounded-lg border border-white/10 bg-white/[0.03] p-2">
        <div className="mb-2 flex gap-1 text-[9px]">
          {['마일리지', '이겨라', '출석왕', '기록'].map((h) => (
            <span
              key={h}
              className={[
                'rounded px-1.5 py-0.5',
                h === '기록'
                  ? 'bg-[color:var(--bs-lime)]/20 text-[color:var(--bs-lime)]'
                  : 'text-white/45',
              ].join(' ')}
            >
              {h}
            </span>
          ))}
        </div>
        <div className="relative h-[58%] min-h-[7.5rem] border-l border-b border-white/15 pl-1">
          <div className="absolute inset-x-1 top-0 flex h-full flex-col justify-between py-1 text-[8px] text-white/30">
            <span>25:00</span>
            <span>50:00</span>
            <span>75:00</span>
            <span>100:00</span>
          </div>
          <div className="absolute inset-0 flex flex-col justify-evenly px-4 py-3">
            {PB_LINES.map((line) => (
              <div
                key={line.color}
                className="h-[2px] rounded-full opacity-90"
                style={{
                  width: line.w,
                  background: line.color,
                  boxShadow: `0 0 6px ${line.color}66`,
                }}
              />
            ))}
          </div>
        </div>
        <div className="mt-1 flex justify-between px-3 text-[8px] text-white/35">
          {['10/3', '12/6', '5/9', '9/1', '9/13'].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
      </div>

      <div className="mt-2 flex gap-2">
        <span className="flex-1 rounded bg-[color:var(--bs-lime)] py-1.5 text-center text-[10px] font-bold text-black">
          기록 추가
        </span>
        <span className="flex-1 rounded border border-[color:var(--bs-lime)]/50 py-1.5 text-center text-[10px] font-semibold text-[color:var(--bs-lime)]">
          PB 등록
        </span>
      </div>
    </div>
  )
}

function DemoCheck() {
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5">
        <p className="text-[10px] font-semibold text-amber-200">코치 체크</p>
        <p className="mt-1 text-[11px] font-bold">오늘 훈련 판단 · 기록 기반</p>
        <p className="mt-1 text-[10px] leading-relaxed text-white/60">
          컨디션·수면·피로를 남기면 코치가 강도를 조절합니다.
        </p>
        <p className="mt-2 text-[10px] text-[color:var(--bs-lime)]">
          추천: 보통 훈련 · 워밍업 충분
        </p>
      </div>

      <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
        <p className="text-[10px] font-semibold text-white/70">오늘 상태 기록</p>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px]">
          <div className="rounded border border-white/10 px-2 py-1.5">
            <p className="text-white/40">날짜</p>
            <p className="mt-0.5 font-semibold">11/30 (월)</p>
          </div>
          <div className="rounded border border-white/10 px-2 py-1.5">
            <p className="text-white/40">BMI</p>
            <p className="mt-0.5 font-semibold">19.4</p>
          </div>
          <div className="rounded border border-white/10 px-2 py-1.5">
            <p className="text-white/40">키</p>
            <p className="mt-0.5 font-semibold tabular-nums">183.0 cm</p>
          </div>
          <div className="rounded border border-white/10 px-2 py-1.5">
            <p className="text-white/40">몸무게</p>
            <p className="mt-0.5 font-semibold tabular-nums">65.0 kg</p>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {['컨디션 좋음', '수면 7h', '피로 보통'].map((tag) => (
            <span
              key={tag}
              className="rounded border border-white/15 px-1.5 py-0.5 text-[9px] text-white/60"
            >
              {tag}
            </span>
          ))}
        </div>
        <div className="mt-2 rounded bg-[color:var(--bs-lime)] py-1.5 text-center text-[10px] font-bold text-black">
          기록하기
        </div>
      </div>

      <div className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2">
        <p className="text-[10px] font-semibold text-white/70">담당 코치 (예시)</p>
        <div className="mt-1.5 flex gap-2">
          {['이교직 코치', '장지용 코치'].map((name) => (
            <span
              key={name}
              className="flex-1 rounded border border-[color:var(--bs-lime)]/30 px-2 py-1.5 text-center text-[10px] font-semibold text-[color:var(--bs-lime)]"
            >
              {name}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
