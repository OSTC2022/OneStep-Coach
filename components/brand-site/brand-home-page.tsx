'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, MapPinned } from 'lucide-react'
import { BrandNav } from '@/components/brand-site/brand-nav'
import { BrandMedia } from '@/components/brand-site/brand-media'
import { BrandCoachDemo } from '@/components/brand-site/brand-coach-demo'
import { BrandTrialForm } from '@/components/brand-site/brand-trial-form'
import { useBrandReveal } from '@/components/brand-site/use-brand-reveal'
import {
  BRAND,
  CENTER_INFO,
  COACHES,
  FACILITY_FEATURES,
  FUNNEL_LINKS,
  FAQ_ITEMS,
  MEMBERSHIP_TIERS,
  METHOD_STEPS,
  PAIN_POINTS,
  PERFORMANCE_STORIES,
  PROGRAMS,
  TECH_LIVE,
} from '@/lib/brand-site/content'
import { cn } from '@/lib/utils'
import './brand-site.css'

export function BrandHomePage({ signedIn = false }: { signedIn?: boolean }) {
  useBrandReveal()
  const [openCoach, setOpenCoach] = useState<string | null>(null)

  useEffect(() => {
    const scrollToHash = () => {
      const id = window.location.hash.replace('#', '')
      if (!id) return
      document.getElementById(id)?.scrollIntoView({ block: 'start' })
    }
    scrollToHash()
    const first = window.setTimeout(scrollToHash, 250)
    const second = window.setTimeout(scrollToHash, 800)
    window.addEventListener('hashchange', scrollToHash)
    return () => {
      window.clearTimeout(first)
      window.clearTimeout(second)
      window.removeEventListener('hashchange', scrollToHash)
    }
  }, [])

  return (
    <div className="brand-site min-h-[100dvh]" id="top">
      <BrandNav signedIn={signedIn} />

      {/* SECTION 01 — HERO */}
      <section className="relative flex min-h-[100dvh] flex-col justify-end overflow-hidden pb-16 pt-36 sm:pb-20 sm:pt-40">
        <div className="absolute inset-0">
          <BrandMedia
            src="/brand/hero-placeholder.svg"
            alt="ONE STEP 육상 트레이닝"
            className="h-full w-full"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-black via-black/75 to-black/35" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/40" />
        </div>

        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="bs-display mb-4 text-[11px] tracking-[0.28em] text-[color:var(--bs-lime)] sm:text-xs">
            ATHLETIC PERFORMANCE CENTER
          </p>
          <h1 className="bs-display max-w-4xl text-[clamp(2.4rem,8vw,5.5rem)] text-[color:var(--bs-off)]">
            BUILT TO RUN.
            <br />
            TRAINED TO GROW.
          </h1>
          <p className="bs-ko-display mt-5 max-w-xl text-[clamp(1.15rem,3.2vw,1.75rem)] text-[color:var(--bs-off)]">
            더 멀리, 더 빠르게.
            <br />
            당신의 가능성을 훈련합니다.
          </p>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/70 sm:text-base">
            국가대표 출신 코치의 전문적인 경험과 체계적인 트레이닝으로
            <br />
            당신의 다음 목표를 함께 만들어갑니다.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {FUNNEL_LINKS.map((item, index) => (
              <Link
                key={item.href}
                href={item.href}
                className={index === 1 ? 'bs-btn bs-btn-primary' : 'bs-btn bs-btn-ghost'}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>

        <a
          href="#about"
          className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 text-[10px] tracking-[0.2em] text-white/55 no-underline"
        >
          SCROLL
          <ChevronDown className="h-4 w-4 animate-bounce" />
        </a>
      </section>

      {/* SECTION 02 — BRAND PHILOSOPHY */}
      <section id="about" className="bs-section">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-lime)]">
            BRAND PHILOSOPHY
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            열심히 하는 것과
            <br />
            올바르게 훈련하는 것은 다릅니다.
          </h2>
          <p className="bs-reveal bs-muted mt-4 max-w-2xl text-sm leading-relaxed sm:text-base">
            이런 고민, 한 번쯤 해보셨나요?
          </p>
          <div className="bs-grid-pain mt-10">
            {PAIN_POINTS.map((text) => (
              <div
                key={text}
                className="bs-reveal border border-white/10 bg-[color:var(--bs-black-2)] px-4 py-5"
              >
                <p className="text-sm leading-relaxed text-white/80 sm:text-[15px]">
                  {text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 03 — METHOD */}
      <section className="bs-section bs-section-light">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
            THE ONE STEP METHOD
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            성장은 우연이 아닌
            <br />
            과정의 결과입니다.
          </h2>
          <div className="bs-method mt-12">
            {METHOD_STEPS.map((step) => (
              <article key={step.step} className="bs-reveal flex flex-col gap-3">
                <BrandMedia
                  src={step.image}
                  alt={step.title}
                  label={`STEP ${step.step}`}
                  className="aspect-[4/5] w-full"
                />
                <p className="bs-display text-xs tracking-[0.2em]">
                  STEP {step.step}. {step.title}
                </p>
                <p className="text-sm leading-relaxed text-[color:var(--bs-black)]/75">
                  {step.body}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 04 — PROGRAMS */}
      <section id="programs" className="bs-section">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-lime)]">
            OUR PROGRAMS
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            하나의 목표,
            <br />
            서로 다른 성장의 방법.
          </h2>

          <div className="mt-14 flex flex-col gap-16 sm:gap-20">
            {PROGRAMS.map((program, index) => (
              <article
                key={program.id}
                className={`bs-program-row bs-reveal ${index % 2 === 1 ? 'is-flip' : ''}`}
              >
                <div className="bs-program-copy flex flex-col justify-center">
                  <p className="bs-display text-[11px] tracking-[0.22em] text-[color:var(--bs-lime)]">
                    {program.code} · {program.name}
                  </p>
                  <h3 className="bs-ko-display mt-3 text-2xl sm:text-3xl">
                    {program.nameKo}
                  </h3>
                  {program.status === 'coming' ? (
                    <span className="mt-3 inline-flex w-fit border border-[color:var(--bs-lime)]/40 px-2 py-1 text-[10px] font-bold tracking-wider text-[color:var(--bs-lime)]">
                      모집 예정
                    </span>
                  ) : null}
                  <p className="mt-4 text-sm leading-relaxed text-white/70 sm:text-base">
                    {program.summary}
                  </p>
                  <ul className="mt-5 space-y-2 text-sm text-white/80">
                    {program.points.map((point) => (
                      <li key={point} className="flex gap-2">
                        <span className="mt-2 h-px w-4 shrink-0 bg-[color:var(--bs-lime)]" />
                        {point}
                      </li>
                    ))}
                  </ul>
                  <a
                    href={program.href}
                    className="bs-btn bs-btn-ghost mt-6 w-fit"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent('brand-select-program', {
                          detail: program.id,
                        }),
                      )
                    }}
                  >
                    상담 신청
                  </a>
                </div>
                <BrandMedia
                  src={program.image}
                  alt={program.nameKo}
                  className={
                    program.id === 'youth' || program.id === 'body'
                      ? 'bs-program-media mx-auto aspect-[4/5] w-full max-w-[22rem] sm:max-w-[26rem]'
                      : 'bs-program-media min-h-[16rem] w-full sm:min-h-[22rem]'
                  }
                  objectFit="cover"
                  objectPosition={
                    program.id === 'youth' || program.id === 'body'
                      ? 'center 20%'
                      : 'center center'
                  }
                />
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 05 — TECHNOLOGY */}
      <section className="bs-section bs-section-light">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
            ONE STEP TECHNOLOGY
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            훈련은 끝나도
            <br />
            성장은 계속됩니다.
          </h2>
          <p className="bs-display bs-reveal mt-3 text-sm tracking-[0.18em] text-[color:var(--bs-black)]/55">
            YOUR TRAINING. YOUR DATA. YOUR PROGRESS.
          </p>
          <p className="bs-reveal mt-4 max-w-2xl text-sm leading-relaxed text-[color:var(--bs-black)]/75 sm:text-base">
            ONE STEP COACH — 출석·기록·랭킹·챌린지·개인 최고 기록을 한곳에서
            관리하는 원스텝만의 디지털 트레이닝 시스템입니다.
          </p>

          <div className="bs-reveal mt-10 grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <BrandCoachDemo />

            <div>
              <h3 className="bs-display text-xs tracking-[0.2em]">LIVE NOW</h3>
              <ul className="mt-4 space-y-2 text-sm">
                {TECH_LIVE.map((item) => (
                  <li key={item} className="flex gap-2 border-b border-black/10 py-2">
                    <span className="text-[color:var(--bs-black)]">▸</span>
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                href={signedIn ? '/dashboard' : BRAND.loginHref}
                className="bs-btn bs-btn-dark mt-8 inline-flex"
              >
                {signedIn ? '대시보드' : '회원 로그인 · 앱 이용'}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 06 — STORIES (hidden when empty) */}
      {PERFORMANCE_STORIES.length > 0 ? (
        <section className="bs-section">
          <div className="mx-auto max-w-7xl">
            <p className="bs-display text-[11px] tracking-[0.24em] text-[color:var(--bs-lime)]">
              PERFORMANCE STORIES
            </p>
            <h2 className="bs-ko-display mt-4 text-[clamp(1.75rem,4.5vw,3rem)]">
              어제의 나를 넘어서는 순간.
            </h2>
          </div>
        </section>
      ) : null}

      {/* SECTION 07 — COACHES */}
      <section id="coaches" className="bs-section">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-lime)]">
            COACHING TEAM
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            경험이 만든 전문성.
            <br />
            전문성이 만드는 성장.
          </h2>
          <div className="mt-12 grid max-w-3xl gap-6 sm:grid-cols-2">
            {COACHES.map((coach) => {
              const profileOpen = openCoach === coach.name
              return (
                <article
                  key={coach.name}
                  className="bs-reveal group relative border border-white/10 bg-[color:var(--bs-black-2)]"
                >
                  <button
                    type="button"
                    className="relative block w-full cursor-pointer touch-manipulation border-0 bg-transparent p-0 text-left"
                    aria-expanded={profileOpen}
                    aria-label={`${coach.name} 코치 이력 ${profileOpen ? '닫기' : '보기'}`}
                    onClick={() =>
                      setOpenCoach((prev) =>
                        prev === coach.name ? null : coach.name,
                      )
                    }
                  >
                    <BrandMedia
                      src={coach.image}
                      alt={`${coach.name} 코치`}
                      className="aspect-[4/5] w-full"
                      objectPosition={coach.imagePosition}
                      zoom={coach.imageZoom}
                    />
                    <div
                      className={cn(
                        'bs-coach-profile absolute inset-0 flex flex-col overflow-hidden bg-black/92 p-3.5 transition-opacity duration-300 sm:p-4',
                        profileOpen && 'is-open',
                      )}
                    >
                      <p className="bs-display shrink-0 text-[10px] font-semibold tracking-[0.2em] text-[color:var(--bs-lime)]">
                        PROFILE
                      </p>
                      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2.5 overflow-hidden break-keep text-[12px] leading-snug text-white sm:gap-3 sm:text-[13px]">
                        {(
                          [
                            ['학력', coach.education],
                            ['경력', coach.careerItems],
                            ['소속', coach.affiliation],
                            ['활동', coach.activities],
                          ] as const
                        ).map(([label, items]) => (
                          <div key={label} className="min-w-0">
                            <p className="mb-1 text-[11px] font-bold tracking-wide text-[color:var(--bs-lime)] sm:text-[12px]">
                              {label}
                            </p>
                            <ul className="space-y-0.5 font-medium sm:space-y-1">
                              {items.map((item) => (
                                <li key={item} className="flex gap-1.5">
                                  <span className="shrink-0 text-[color:var(--bs-lime)]">
                                    ·
                                  </span>
                                  <span className="min-w-0 flex-1 whitespace-pre-line break-words [overflow-wrap:anywhere]">
                                    {item}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  </button>
                  <div className="p-5">
                    <p className="bs-ko-display text-[1.35rem] font-semibold tracking-tight text-white sm:text-[1.5rem]">
                      {coach.name}{' '}
                      <span className="text-[color:var(--bs-lime)]">코치</span>
                    </p>
                    <p className="mt-1.5 text-sm font-medium text-[color:var(--bs-lime)]">
                      {coach.role}
                    </p>
                    <p className="mt-2 text-sm text-white/70">{coach.programs}</p>
                    <p className="mt-3 text-sm leading-relaxed text-white/85">
                      {coach.philosophy}
                    </p>
                    <p className="mt-3 text-[11px] text-white/50">
                      사진을 누르면 이력이 열리고, 다시 누르면 닫힙니다
                    </p>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* SECTION 08 — FACILITY */}
      <section id="facility" className="bs-section bs-section-light">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
            TRAINING FACILITY
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            성장에 집중할 수 있는
            <br />
            전문적인 훈련 공간.
          </h2>
          <div className="bs-facility-track bs-reveal mt-10">
            {FACILITY_FEATURES.map((item) => (
              <figure key={item.label} className="overflow-hidden">
                <BrandMedia
                  src={item.image}
                  alt={item.label}
                  className="aspect-[5/4] w-full"
                  objectPosition={
                    item.label === '러닝 훈련 공간' ? 'center 72%' : 'center center'
                  }
                />
                <figcaption className="mt-3 text-sm font-semibold">
                  {item.label}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 09 — MEMBERSHIP */}
      <section id="membership" className="bs-section">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-lime)]">
            MEMBERSHIP
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            당신의 목표에 맞는
            <br />
            트레이닝을 선택하세요.
          </h2>
          <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {MEMBERSHIP_TIERS.map((tier) => (
              <article
                key={tier.name}
                className="bs-reveal border border-white/10 bg-[color:var(--bs-black-2)] p-5"
              >
                <h3 className="text-lg font-bold">{tier.name}</h3>
                <p className="mt-2 text-sm text-white/70">{tier.blurb}</p>
                <p className="mt-4 text-xs tracking-wide text-[color:var(--bs-lime)]">
                  {tier.detail}
                </p>
                <a
                  href={
                    tier.programId
                      ? `/?program=${tier.programId}#contact`
                      : '#contact'
                  }
                  className="bs-btn bs-btn-ghost mt-5 w-full"
                  onClick={() => {
                    if (!tier.programId) return
                    window.dispatchEvent(
                      new CustomEvent('brand-select-program', {
                        detail: tier.programId,
                      }),
                    )
                  }}
                >
                  상담 문의
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 10 — COMMUNITY */}
      <section className="bs-section bs-section-light">
        <div className="mx-auto max-w-7xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
            COMMUNITY
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 max-w-3xl text-[clamp(1.75rem,4.5vw,3rem)]">
            혼자보다 더 멀리.
            <br />
            원스텝과 함께.
          </h2>
          <p className="bs-reveal mt-4 max-w-xl text-sm leading-relaxed text-[color:var(--bs-black)]/70">
            센터 활동, 러닝 크루, 대회 참가, 챌린지 순간을 공유합니다.
          </p>
          <div className="bs-reveal mt-8 grid grid-cols-2 gap-2 md:grid-cols-4">
            {(
              [
                { label: 'CREW', image: '/brand/community-crew.jpg?v=1' },
                { label: 'RACE', image: '/brand/community-race.jpg?v=1' },
                { label: 'TRAIN', image: '/brand/community-train.jpg?v=1' },
                { label: 'CHALLENGE', image: '/brand/community-challenge.jpg?v=1' },
              ] as const
            ).map((item) => (
              <BrandMedia
                key={item.label}
                src={item.image}
                alt={item.label}
                label={item.label}
                className="aspect-square w-full"
              />
            ))}
          </div>
          <a
            href={BRAND.instagram}
            target="_blank"
            rel="noopener noreferrer"
            className="bs-btn bs-btn-dark bs-reveal mt-8 inline-flex"
          >
            Instagram @onesteptc
          </a>
        </div>
      </section>

      {/* SECTION 11 — FAQ */}
      <section className="bs-section">
        <div className="mx-auto max-w-3xl">
          <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-lime)]">
            FAQ
          </p>
          <h2 className="bs-ko-display bs-reveal mt-4 text-[clamp(1.75rem,4.5vw,2.5rem)]">
            자주 묻는 질문
          </h2>
          <div className="bs-faq bs-reveal mt-8">
            {FAQ_ITEMS.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p className="pb-4 text-sm leading-relaxed text-white/70">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 12 — FINAL CTA */}
      <section className="relative overflow-hidden">
        <BrandMedia
          src="/brand/hero-placeholder.svg"
          alt="ONE STEP 다음 한 걸음"
          className="absolute inset-0 h-full w-full"
        />
        <div className="absolute inset-0 bg-black/75" />
        <div className="relative z-10 mx-auto flex min-h-[70vh] max-w-7xl flex-col justify-center px-4 py-20 sm:px-6 lg:px-8">
          <p className="bs-display bs-reveal text-[clamp(1.8rem,6vw,4rem)] text-[color:var(--bs-off)]">
            YOUR NEXT STEP
            <br />
            STARTS HERE.
          </p>
          <p className="bs-ko-display bs-reveal mt-5 max-w-md text-xl text-white/85 sm:text-2xl">
            지금보다 더 나은 내일을 위한
            <br />
            첫 번째 발걸음.
          </p>
          <div className="bs-reveal mt-8 flex flex-wrap gap-3">
            <a href="#contact" className="bs-btn bs-btn-primary">
              체험 수업 신청
            </a>
            {CENTER_INFO.phone ? (
              <a href={`tel:${CENTER_INFO.phone}`} className="bs-btn bs-btn-ghost">
                전화 문의
              </a>
            ) : null}
            <Link href={signedIn ? '/dashboard' : BRAND.loginHref} className="bs-btn bs-btn-ghost">
              {signedIn ? '대시보드' : '회원 로그인'}
            </Link>
          </div>
        </div>
      </section>

      {/* CONTACT / TRIAL */}
      <section id="contact" className="bs-section bs-section-light scroll-mt-28">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-2">
          <div>
            <p className="bs-display bs-reveal text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
              TRIAL · CONTACT
            </p>
            <h2 className="bs-ko-display bs-reveal mt-4 text-[clamp(1.75rem,4vw,2.5rem)]">
              체험 수업을
              <br />
              신청하세요.
            </h2>
            <p className="bs-reveal mt-4 text-sm leading-relaxed text-[color:var(--bs-black)]/70">
              신청서를 작성해 보내 주시면 바로 접수됩니다.
              <br />
              남겨주신 내용을 확인한 뒤 순차 안내드리며,
              <br />
              운영 시간 내에는 최대한 빠르게 카톡 또는 전화로 연락드리겠습니다.
            </p>
            <div className="bs-track-line bs-reveal mt-8 w-full max-w-xs" />
            <dl className="bs-reveal mt-8 space-y-3 text-sm">
              <div>
                <dt className="text-[color:var(--bs-black)]/45">운영 시간</dt>
                <dd className="mt-1 font-medium">
                  <p>평일 11시 ~ 20시</p>
                  <p>주말 09시 ~ 18시</p>
                </dd>
              </div>
              <div>
                <dt className="text-[color:var(--bs-black)]/45">주소</dt>
                <dd className="mt-1 font-medium">
                  <a
                    href="https://map.naver.com/p/search/%EA%B2%BD%EA%B8%B0%EB%8F%84%20%EC%98%A4%EC%82%B0%EC%8B%9C%20%EC%98%A4%EC%82%B0%EB%A1%9C%20393"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 no-underline hover:underline"
                    title="네이버 지도 바로가기"
                  >
                    <span>경기도 오산시 오산로 393</span>
                    <MapPinned className="h-4 w-4" />
                  </a>
                  <p>원스텝 트레이닝 센터 3층</p>
                </dd>
              </div>
            </dl>
          </div>
          <BrandTrialForm />
        </div>
      </section>

      {/* SECTION 13 — FOOTER */}
      <footer className="border-t border-white/10 bg-[color:var(--bs-black)] px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-8 lg:flex-row lg:justify-between">
          <div>
            <p className="bs-display text-sm tracking-[0.12em]">{BRAND.fullName}</p>
            <p className="mt-2 text-xs tracking-[0.16em] text-[color:var(--bs-muted)]">
              {BRAND.positioning}
            </p>
            <p className="mt-4 max-w-sm text-sm text-white/65">{BRAND.messageKo}</p>
          </div>
          <div className="grid gap-6 text-sm sm:grid-cols-2">
            <div className="space-y-2 text-white/70">
              <p>{CENTER_INFO.address}</p>
              <p>{CENTER_INFO.hours}</p>
              {CENTER_INFO.phone ? (
                <a
                  href={`tel:${CENTER_INFO.phone.replace(/-/g, '')}`}
                  className="block text-white/70 no-underline"
                >
                  TEL. {CENTER_INFO.phone}
                </a>
              ) : null}
              <a
                href={BRAND.instagram}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-[color:var(--bs-lime)] no-underline"
              >
                Instagram
              </a>
            </div>
            <div className="space-y-2">
              <Link href="/shop" className="block text-white/80 no-underline">
                굿즈 샵
              </Link>
              <Link href="/guides" className="block text-white/80 no-underline">
                트레이닝 가이드
              </Link>
              <Link
                href={signedIn ? '/dashboard' : BRAND.loginHref}
                className="block text-white/80 no-underline"
              >
                {signedIn ? '대시보드' : '회원 로그인'}
              </Link>
              <a href="#programs" className="block text-white/80 no-underline">
                프로그램
              </a>
              <a href="#contact" className="block text-white/80 no-underline">
                체험 신청
              </a>
            </div>
          </div>
        </div>
        <p className="mx-auto mt-10 max-w-7xl text-xs text-[color:var(--bs-muted)]">
          © 2022–{new Date().getFullYear()} {BRAND.fullName}. All rights reserved.
        </p>
      </footer>
    </div>
  )
}
