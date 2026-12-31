import Link from 'next/link'
import { ArrowRight, MapPin, Phone } from 'lucide-react'
import { BrandPulseAppIcon } from '@/components/brand/brand-pulse-mark'
import { BRAND, CENTER_INFO } from '@/lib/brand-site/content'
import '../brand-site/brand-site.css'
import './guides.css'

/** 공개 가이드 페이지 공용 헤더 — /gear 헤더와 같은 톤(로고 · 바로가기 2개) */
export function GuidesHeader() {
  return (
    <header className="guides-header">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2.5 px-4 sm:h-16 sm:px-6">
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
        <nav
          aria-label="공개 바로가기"
          className="ml-auto flex shrink-0 items-center gap-1 text-[10.5px] font-semibold tracking-[0.04em] text-white/60 sm:gap-2 sm:text-[11px]"
        >
          <Link
            href="/guides"
            className="rounded-full border border-[color:var(--bs-lime)]/60 px-2 py-1.5 text-[color:var(--bs-lime)] no-underline sm:px-2.5"
          >
            가이드
          </Link>
          <Link
            href="/pace"
            className="rounded-full border border-white/15 px-2 py-1.5 no-underline transition-colors hover:border-[color:var(--bs-lime)] hover:text-[color:var(--bs-lime)] sm:px-2.5"
          >
            트레이닝 랩
          </Link>
          <Link
            href="/apply"
            className="rounded-full bg-[color:var(--bs-lime)] px-2 py-1.5 text-[color:var(--bs-black)] no-underline transition-[filter] hover:brightness-105 sm:px-2.5"
          >
            체험 신청
          </Link>
        </nav>
      </div>
    </header>
  )
}

/** 공개 가이드 페이지 공용 푸터 — /gear 푸터와 같은 링크 묶음 */
export function GuidesFooter() {
  return (
    <footer className="border-t border-white/10 bg-[color:var(--bs-black)]">
      <div className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6">
        <div className="flex items-center gap-2.5">
          <BrandPulseAppIcon className="h-8 w-8" />
          <div>
            <p className="bs-display text-xs tracking-[0.14em]">{BRAND.fullName}</p>
            <p className="mt-0.5 text-[10px] tracking-[0.14em] text-[color:var(--bs-muted)]">
              {BRAND.positioning}
            </p>
          </div>
        </div>
        <p className="mt-4 text-[13px] text-white/55">{BRAND.messageKo}</p>
        <p className="mt-2 text-[12px] text-white/45">
          {CENTER_INFO.address} · {CENTER_INFO.hours}
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-white/55">
          <Link href="/" className="no-underline hover:text-[color:var(--bs-lime)]">
            원스텝 홈
          </Link>
          <Link href="/guides" className="no-underline hover:text-[color:var(--bs-lime)]">
            트레이닝 가이드
          </Link>
          <Link href="/apply" className="no-underline hover:text-[color:var(--bs-lime)]">
            체험 수업 신청
          </Link>
          <Link href="/pace" className="no-underline hover:text-[color:var(--bs-lime)]">
            트레이닝 랩
          </Link>
          <Link href="/gear" className="no-underline hover:text-[color:var(--bs-lime)]">
            추천 러닝 장비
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
  )
}

/** 가이드 하단 공용 상담 CTA — 확인된 센터 정보만 표시 */
export function GuidesCenterCta() {
  return (
    <section className="bs-section-light">
      <div className="mx-auto w-full max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <p className="bs-display text-[11px] tracking-[0.24em] text-[color:var(--bs-black)]/50">
          ONE STEP TRAINING CENTER
        </p>
        <h2 className="bs-ko-display mt-3 text-[clamp(1.5rem,5vw,2.15rem)]">
          글로만 보지 말고,
          <br />
          내 몸에 맞게 지도받아 보세요.
        </h2>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-[color:var(--bs-black)]/70">
          오산 원스텝 트레이닝 센터에서 유소년 피지컬·전문 육상 선수반·성인 러닝·체력
          클래스를 운영합니다. 체험 레슨은 1:1 약 1시간, 주법 교정과 개인 맞춤 상담으로
          진행합니다.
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
            className="bs-btn guides-btn-outline w-full justify-between sm:w-auto sm:justify-center"
          >
            트레이닝 랩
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
  )
}
