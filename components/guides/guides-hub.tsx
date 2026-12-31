'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { GuideCard } from '@/components/guides/guide-card'
import {
  GuidesCenterCta,
  GuidesFooter,
  GuidesHeader,
} from '@/components/guides/guides-chrome'
import type { GuideCardData, GuideCategory, GuideCategoryId } from '@/lib/guides'
import './guides.css'

type FilterId = 'all' | GuideCategoryId

export function GuidesHub({
  guides,
  categories,
}: {
  guides: GuideCardData[]
  categories: GuideCategory[]
}) {
  const [active, setActive] = useState<FilterId>('all')

  const counts = useMemo(() => {
    const map = new Map<FilterId, number>()
    map.set('all', guides.length)
    for (const category of categories) {
      map.set(
        category.id,
        guides.filter((guide) => guide.category === category.id).length,
      )
    }
    return map
  }, [guides, categories])

  const filtered = useMemo(
    () => (active === 'all' ? guides : guides.filter((guide) => guide.category === active)),
    [guides, active],
  )

  const activeCategory = categories.find((category) => category.id === active) ?? null

  return (
    <div className="brand-site guides-page min-h-[100dvh]" id="top">
      <GuidesHeader />

      <main>
        {/* HERO */}
        <section className="guides-hero">
          <div className="mx-auto w-full max-w-5xl px-4 pb-8 pt-10 sm:px-6 sm:pb-10 sm:pt-16">
            <p className="guides-label">TRAINING GUIDE &amp; COLUMN</p>
            <h1 className="bs-ko-display mt-4 text-[clamp(1.75rem,6.4vw,2.9rem)] text-[color:var(--bs-off)]">
              원스텝 트레이닝 가이드
              <br />
              <span className="text-white/70">유소년 피지컬 · 러닝 · 마라톤 · 센터 안내</span>
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/65 sm:text-[15px]">
              오산 원스텝 트레이닝 센터 코치진이 정리한 실전 가이드입니다. 성장기 선수의
              스피드·민첩성, 러너의 보강운동과 마라톤 페이스 설계, 센터 수업·상담 안내를
              무료로 볼 수 있습니다.
            </p>
            <p className="mt-3 text-[12px] leading-relaxed text-white/40">
              ※ 일반적인 훈련 정보이며 개인의 상태에 따라 다를 수 있습니다. 통증이 지속되면
              전문가와 상담하세요.
            </p>
          </div>
        </section>

        {/* 필터 + 목록 */}
        <section className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
          <div className="flex items-end justify-between gap-3">
            <p className="guides-label">ALL GUIDES</p>
            <p className="text-[12px] text-white/45" aria-live="polite">
              {activeCategory ? activeCategory.label : '전체'} · {filtered.length}편
            </p>
          </div>

          <div
            role="group"
            aria-label="카테고리 필터"
            className="guides-chip-track mt-4"
          >
            <button
              type="button"
              className={`guides-chip${active === 'all' ? ' is-active' : ''}`}
              aria-pressed={active === 'all'}
              onClick={() => setActive('all')}
            >
              전체
              <span className="guides-chip-count">{counts.get('all') ?? 0}</span>
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                className={`guides-chip${active === category.id ? ' is-active' : ''}`}
                aria-pressed={active === category.id}
                onClick={() => setActive(category.id)}
              >
                {category.label}
                <span className="guides-chip-count">{counts.get(category.id) ?? 0}</span>
              </button>
            ))}
          </div>

          {activeCategory ? (
            <p className="mt-3 text-[13px] leading-relaxed text-white/55">
              {activeCategory.description}
            </p>
          ) : null}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
            {filtered.map((guide) => (
              <GuideCard key={guide.slug} guide={guide} />
            ))}
          </div>

          <div className="mt-8 flex flex-col items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-4 text-[13px] leading-relaxed text-white/60 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5">
            <span>
              내 기록으로 바로 훈련 페이스를 확인하고 싶다면 트레이닝 랩을 이용해 보세요.
            </span>
            <Link
              href="/pace"
              className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[color:var(--bs-lime)] no-underline"
            >
              트레이닝 랩 열기
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </section>

        <GuidesCenterCta />
      </main>

      <GuidesFooter />
    </div>
  )
}
