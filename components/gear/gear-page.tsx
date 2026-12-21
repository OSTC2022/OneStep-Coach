import Link from 'next/link'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDot,
  Droplet,
  Footprints,
  Info,
  MapPin,
  Phone,
  Snowflake,
  Wind,
  type LucideIcon,
} from 'lucide-react'
import { BrandPulseAppIcon } from '@/components/brand/brand-pulse-mark'
import { BRAND, CENTER_INFO } from '@/lib/brand-site/content'
import {
  GEAR_AFFILIATE_DISCLOSURE,
  GEAR_AFFILIATE_DISCLOSURE_PENDING,
  GEAR_ITEMS,
  GEAR_PRINCIPLES,
  GEAR_UPDATED_AT,
  hasAnyLinkedGearItem,
  isGearItemLinked,
  type GearItem,
} from '@/lib/gear-items'
import { cn } from '@/lib/utils'
import '../brand-site/brand-site.css'
import './gear-page.css'

const GEAR_ICONS: Record<string, LucideIcon> = {
  'running-socks': Footprints,
  'energy-gel': Droplet,
  'eva-foam-roller': CircleDot,
  'running-belt': Wind,
  'daily-running-shoes': Activity,
  'winter-accessories': Snowflake,
}

function GearCard({ item, index }: { item: GearItem; index: number }) {
  const Icon = GEAR_ICONS[item.id] ?? CircleDot
  const linked = isGearItemLinked(item)

  return (
    <article
      id={item.id}
      className="gear-card scroll-mt-20"
      aria-labelledby={`gear-title-${item.id}`}
    >
      <div className="gear-card-top">
        <span className="gear-card-icon" aria-hidden>
          <Icon className="h-[1.15rem] w-[1.15rem]" strokeWidth={1.9} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="bs-display text-[10px] tracking-[0.24em] text-[color:var(--bs-lime)] sm:text-[11px]">
            <span className="mr-2 text-white/40">{item.code}</span>
            {item.category}
          </p>
          <h3
            id={`gear-title-${item.id}`}
            className="bs-ko-display mt-1.5 text-[clamp(1.25rem,4.8vw,1.6rem)] text-[color:var(--bs-off)]"
          >
            {item.categoryKo}
          </h3>
        </div>
        {item.badge ? (
          <span className="gear-badge">{item.badge}</span>
        ) : (
          <span className="gear-index" aria-hidden>
            {String(index + 1).padStart(2, '0')}
          </span>
        )}
      </div>

      <p className="mt-4 text-[15px] font-medium leading-relaxed text-[color:var(--bs-off)]/90 sm:text-base">
        {item.headline}
      </p>

      <div className="mt-5 grid gap-5 sm:grid-cols-[1.5fr_1fr] sm:gap-6">
        <div>
          <p className="gear-label">코치가 권하는 이유</p>
          <ul className="mt-2.5 space-y-2">
            {item.reasons.map((reason) => (
              <li
                key={reason}
                className="flex gap-2.5 text-[13.5px] leading-relaxed text-white/75 sm:text-sm"
              >
                <Check
                  className="mt-[3px] h-3.5 w-3.5 shrink-0 text-[color:var(--bs-lime)]"
                  strokeWidth={2.4}
                  aria-hidden
                />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="gear-side">
          <p className="gear-label">이런 분께</p>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {item.forWho.map((who) => (
              <li
                key={who}
                className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11.5px] leading-snug text-white/75"
              >
                {who}
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1.5 text-[12px] text-white/50">
            <div className="flex gap-2">
              <dt className="shrink-0 text-white/40">참고 가격대</dt>
              <dd className="text-white/65">{item.priceRange}</dd>
            </div>
          </dl>
        </div>
      </div>

      <blockquote className="gear-tip">
        <span className="gear-tip-mark" aria-hidden>
          코치 한 줄
        </span>
        <p>{item.coachTip}</p>
      </blockquote>

      <div className="gear-card-cta">
        {linked ? (
          <a
            href={item.coupangUrl ?? undefined}
            target="_blank"
            rel="sponsored nofollow noopener noreferrer"
            className="bs-btn bs-btn-primary gear-cta-btn"
          >
            쿠팡에서 보기
            <ArrowUpRight className="h-4 w-4" aria-hidden />
          </a>
        ) : (
          <>
            <span
              className="bs-btn gear-cta-btn gear-cta-pending"
              role="link"
              aria-disabled="true"
            >
              제휴 링크 준비 중
            </span>
            <span className="text-[11.5px] leading-snug text-white/40">
              쿠팡 파트너스 승인 후 이 버튼이 구매 링크로 바뀝니다.
            </span>
          </>
        )}
      </div>
    </article>
  )
}

export function GearPageView() {
  const linked = hasAnyLinkedGearItem(GEAR_ITEMS)

  return (
    <div className="brand-site gear-page min-h-[100dvh]" id="top">
      <header className="gear-header">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2.5 px-4 sm:h-16 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-2.5 no-underline">
            <BrandPulseAppIcon className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
            <span className="min-w-0">
              <span className="bs-display block truncate text-[12px] text-[color:var(--bs-off)] sm:text-sm">
                {BRAND.name}
              </span>
              <span className="hidden text-[9px] tracking-[0.16em] text-[color:var(--bs-muted)] sm:block">
                TRAINING CENTER
              </span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-white/60">
            <Link
              href="/pace"
              className="rounded-full border border-white/12 px-2.5 py-1.5 no-underline transition-colors hover:border-[color:var(--bs-lime)] hover:text-[color:var(--bs-lime)]"
            >
              페이스 계산
            </Link>
            <Link
              href="/apply"
              className="rounded-full bg-[color:var(--bs-lime)] px-2.5 py-1.5 text-[color:var(--bs-black)] no-underline transition-[filter] hover:brightness-105"
            >
              체험 신청
            </Link>
          </nav>
        </div>
      </header>

      <main>
        {/* HERO */}
        <section className="gear-hero">
          <div className="mx-auto w-full max-w-3xl px-4 pb-8 pt-10 sm:px-6 sm:pb-10 sm:pt-16">
            <p className="bs-display text-[11px] tracking-[0.28em] text-[color:var(--bs-lime)]">
              COACH&apos;S GEAR PICKS
            </p>
            <h1 className="bs-ko-display mt-4 text-[clamp(1.7rem,6.4vw,2.6rem)] text-[color:var(--bs-off)]">
              원스텝 트레이닝 센터
              <br />
              코치 추천 러닝 필수템
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/65 sm:text-[15px]">
              현장에서 직접 쓰고, 회원에게 권하는 것만 모았습니다.
              <br className="hidden sm:block" />
              많이 사지 않아도 꾸준히 달리는 데 필요한 것들입니다.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-white/50">
              <span className="text-white/75">이교직 코치 · 원스텝 트레이닝 센터</span>
              <span aria-hidden className="text-white/20">
                ·
              </span>
              <span>{GEAR_UPDATED_AT.replace(/-/g, '.')} 기준</span>
            </div>

            <nav aria-label="추천 장비 목록" className="gear-chip-track mt-7">
              {GEAR_ITEMS.map((item) => (
                <a key={item.id} href={`#${item.id}`} className="gear-chip no-underline">
                  <span className="text-[color:var(--bs-lime)]">{item.code}</span>
                  {item.categoryKo}
                </a>
              ))}
            </nav>
          </div>
        </section>

        {/* 원칙 */}
        <section className="border-y border-white/[0.07] bg-white/[0.02]">
          <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
            <p className="gear-label">이 페이지에서 고르는 기준</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3 sm:gap-5">
              {GEAR_PRINCIPLES.map((principle) => (
                <div key={principle.code} className="flex gap-3 sm:block">
                  <span className="bs-display text-[11px] tracking-[0.2em] text-[color:var(--bs-lime)]">
                    {principle.code}
                  </span>
                  <div className="sm:mt-1.5">
                    <p className="text-[13px] font-semibold text-[color:var(--bs-off)]">
                      {principle.title}
                    </p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-white/55">
                      {principle.body}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 장비 카드 */}
        <section className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="space-y-5 sm:space-y-6">
            {GEAR_ITEMS.map((item, index) => (
              <GearCard key={item.id} item={item} index={index} />
            ))}
          </div>
        </section>

        {/* 원스텝 센터 안내 배너 */}
        <section className="bs-section-light gear-center-banner">
          <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
            <p className="bs-display text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
              ONE STEP TRAINING CENTER
            </p>
            <h2 className="bs-ko-display mt-3 text-[clamp(1.5rem,5vw,2.15rem)]">
              장비보다 중요한 건,
              <br />
              내 몸에 맞게 뛰는 방법입니다.
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[color:var(--bs-black)]/70">
              오산 원스텝 트레이닝 센터에서 유소년·성인 러닝 클래스를 운영합니다.
              장비를 바꾸기 전에 내 속도와 자세부터 점검해 보세요.
            </p>

            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <Link
                href="/apply"
                className="bs-btn bs-btn-dark w-full justify-between sm:w-auto sm:justify-center"
              >
                원스텝 체험 수업 신청
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link
                href="/pace"
                className="bs-btn w-full border-[color:var(--bs-black)]/25 text-[color:var(--bs-black)] sm:w-auto"
              >
                내 훈련 페이스 측정
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>

            <dl className="mt-8 grid gap-2 text-[12.5px] text-[color:var(--bs-black)]/65 sm:grid-cols-2 sm:gap-x-6">
              <div className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div>
                  <dt className="sr-only">주소</dt>
                  <dd>{CENTER_INFO.address}</dd>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Phone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <div>
                  <dt className="sr-only">운영 시간 · 전화</dt>
                  <dd>
                    {CENTER_INFO.hours}
                    <br />
                    <a
                      href={`tel:${CENTER_INFO.phone.replace(/-/g, '')}`}
                      className="font-medium text-[color:var(--bs-black)] underline underline-offset-2"
                    >
                      TEL. {CENTER_INFO.phone}
                    </a>
                  </dd>
                </div>
              </div>
            </dl>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-[color:var(--bs-black)]">
        <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandPulseAppIcon className="h-8 w-8" />
            <div>
              <p className="bs-display text-xs tracking-[0.14em]">
                {BRAND.fullName}
              </p>
              <p className="mt-0.5 text-[10px] tracking-[0.14em] text-[color:var(--bs-muted)]">
                {BRAND.positioning}
              </p>
            </div>
          </div>
          <p className="mt-4 text-[13px] text-white/55">{BRAND.messageKo}</p>

          {/* 공정위 대가관계 고지 영역 — 제휴 링크 연결 시 자동으로 실제 고지문 표시 */}
          <div
            id="disclosure"
            data-affiliate-linked={linked ? 'true' : 'false'}
            className={cn('gear-disclosure', linked && 'is-active')}
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            <p>{linked ? GEAR_AFFILIATE_DISCLOSURE : GEAR_AFFILIATE_DISCLOSURE_PENDING}</p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-white/55">
            <Link href="/" className="no-underline hover:text-[color:var(--bs-lime)]">
              원스텝 홈
            </Link>
            <Link href="/apply" className="no-underline hover:text-[color:var(--bs-lime)]">
              체험 수업 신청
            </Link>
            <Link href="/pace" className="no-underline hover:text-[color:var(--bs-lime)]">
              러닝 페이스 계산기
            </Link>
            <a
              href={BRAND.instagram}
              target="_blank"
              rel="noopener noreferrer"
              className="no-underline hover:text-[color:var(--bs-lime)]"
            >
              Instagram
            </a>
          </div>

          <p className="mt-8 text-[11px] text-[color:var(--bs-muted)]">
            © 2022–2026 {BRAND.fullName}. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  )
}
