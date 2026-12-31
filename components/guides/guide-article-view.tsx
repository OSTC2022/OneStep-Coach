import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, ArrowUpRight, Check, Clock } from 'lucide-react'
import { GuideCard } from '@/components/guides/guide-card'
import {
  GuidesCenterCta,
  GuidesFooter,
  GuidesHeader,
} from '@/components/guides/guides-chrome'
import type { Guide, GuideCardData, GuideSection } from '@/lib/guides'
import './guides.css'

function formatUpdatedAt(value: string) {
  return value.replace(/-/g, '.')
}

function GuideSectionBlock({ section }: { section: GuideSection }) {
  return (
    <section id={section.id} className="scroll-mt-24">
      <h2 className="bs-ko-display break-keep text-[clamp(1.3rem,4.8vw,1.75rem)] text-[color:var(--bs-off)]">
        {section.heading}
      </h2>

      {section.paragraphs?.map((paragraph) => (
        <p
          key={paragraph.slice(0, 32)}
          className="mt-3 text-[15px] leading-[1.85] text-white/80 break-keep"
        >
          {paragraph}
        </p>
      ))}

      {section.bullets ? (
        <ul className="mt-4 space-y-2.5">
          {section.bullets.map((item) => (
            <li key={item.slice(0, 32)} className="flex gap-2.5">
              <span
                aria-hidden
                className="mt-[0.7rem] h-px w-3.5 shrink-0 bg-[color:var(--bs-lime)]"
              />
              <span className="min-w-0 flex-1 text-[14.5px] leading-[1.8] text-white/78 break-keep">
                {item}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {section.numbered ? (
        <ol className="guides-numbered mt-4 list-none p-0">
          {section.numbered.map((item) => (
            <li key={item.title}>
              <p className="text-[14.5px] font-semibold leading-snug text-[color:var(--bs-off)] break-keep">
                {item.title}
              </p>
              <p className="mt-1.5 text-[14px] leading-[1.8] text-white/70 break-keep">
                {item.body}
              </p>
            </li>
          ))}
        </ol>
      ) : null}

      {section.table ? (
        <div className="guides-table-wrap mt-4">
          <table className="guides-table">
            {section.table.caption ? (
              <caption className="sr-only">{section.table.caption}</caption>
            ) : null}
            <thead>
              <tr>
                {section.table.headers.map((header) => (
                  <th key={header} scope="col">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {section.table.rows.map((row) => (
                <tr key={row.join('|')}>
                  {row.map((cell, cellIndex) => (
                    <td key={`${cellIndex}-${cell.slice(0, 16)}`}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {section.tip ? (
        <p className="guides-tip break-keep">
          <span className="mr-1.5 font-bold text-[color:var(--bs-lime)]">TIP</span>
          {section.tip}
        </p>
      ) : null}
    </section>
  )
}

export function GuideArticleView({
  guide,
  categoryLabel,
  related,
}: {
  guide: Guide
  categoryLabel: string
  related: GuideCardData[]
}) {
  const toc = [
    ...guide.sections.map((section) => ({ id: section.id, label: section.heading })),
    { id: 'checklist', label: guide.checklist.title },
    { id: 'faq', label: '자주 묻는 질문' },
  ]

  return (
    <div className="brand-site guides-page min-h-[100dvh]" id="top">
      <GuidesHeader />

      <main>
        <article className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
          <nav aria-label="breadcrumb">
            <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[11.5px] text-white/45">
              <li>
                <Link
                  href="/"
                  className="no-underline transition-colors hover:text-[color:var(--bs-lime)]"
                >
                  원스텝 홈
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li>
                <Link
                  href="/guides"
                  className="no-underline transition-colors hover:text-[color:var(--bs-lime)]"
                >
                  트레이닝 가이드
                </Link>
              </li>
              <li aria-hidden>/</li>
              <li aria-current="page" className="text-white/65">
                {categoryLabel}
              </li>
            </ol>
          </nav>

          <header className="mt-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="guides-card-cat">{categoryLabel}</span>
              <span className="inline-flex items-center gap-1 text-[11.5px] text-white/45">
                <Clock className="h-3 w-3" aria-hidden />
                읽는 시간 {guide.readingMinutes}분
              </span>
              <span className="text-[11.5px] text-white/35" aria-hidden>
                ·
              </span>
              <time dateTime={guide.updatedAt} className="text-[11.5px] text-white/45">
                {formatUpdatedAt(guide.updatedAt)} 업데이트
              </time>
            </div>
            <h1 className="bs-ko-display mt-3 break-keep break-words text-[clamp(1.6rem,5.6vw,2.35rem)] text-[color:var(--bs-off)]">
              {guide.title}
            </h1>
            <p className="mt-4 text-[15px] leading-[1.85] text-white/70 break-keep">
              {guide.lead}
            </p>
          </header>

          <figure className="relative mt-6 aspect-[16/9] w-full overflow-hidden rounded-2xl border border-white/10 bg-[color:var(--bs-black-2)]">
            <Image
              src={guide.image.src}
              alt={guide.image.alt}
              fill
              priority
              sizes="(max-width: 767px) 100vw, 768px"
              className="object-cover"
              style={{ objectPosition: guide.image.position ?? 'center center' }}
            />
          </figure>

          {/* 핵심 요약 */}
          <section aria-labelledby="guide-key-points" className="guides-summary mt-7">
            <p className="guides-label">KEY POINTS</p>
            <h2
              id="guide-key-points"
              className="bs-ko-display mt-1.5 text-[1.15rem] text-[color:var(--bs-off)]"
            >
              핵심 요약
            </h2>
            <ul className="mt-3 space-y-2">
              {guide.keyPoints.map((point) => (
                <li key={point.slice(0, 32)} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--bs-lime)]"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 text-[14px] leading-[1.75] text-white/80 break-keep">
                    {point}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* 목차 */}
          <nav aria-label="목차" className="guides-toc mt-5">
            <p className="guides-label">CONTENTS</p>
            <ol className="mt-2">
              {toc.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`}>{item.label}</a>
                </li>
              ))}
            </ol>
          </nav>

          {/* 본문 */}
          <div className="mt-9 space-y-9 sm:space-y-11">
            {guide.sections.map((section) => (
              <GuideSectionBlock key={section.id} section={section} />
            ))}
          </div>

          {/* 체크리스트 */}
          <section
            id="checklist"
            aria-labelledby="guide-checklist-title"
            className="mt-12 scroll-mt-24 rounded-[20px] border border-white/10 bg-[color:var(--bs-black-2)] p-5 sm:p-6"
          >
            <p className="guides-label">CHECKLIST</p>
            <h2
              id="guide-checklist-title"
              className="bs-ko-display mt-1.5 break-keep text-[clamp(1.25rem,4.6vw,1.6rem)] text-[color:var(--bs-off)]"
            >
              {guide.checklist.title}
            </h2>
            <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
              {guide.checklist.items.map((item) => (
                <li
                  key={item.slice(0, 32)}
                  className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5"
                >
                  <span
                    aria-hidden
                    className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border border-[color:var(--bs-lime)]/60 bg-[color:var(--bs-lime)]/10"
                  >
                    <Check className="h-3 w-3 text-[color:var(--bs-lime)]" />
                  </span>
                  <span className="min-w-0 flex-1 text-[13.5px] leading-[1.7] text-white/78 break-keep">
                    {item}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* FAQ */}
          <section id="faq" aria-labelledby="guide-faq-title" className="mt-12 scroll-mt-24">
            <p className="guides-label">FAQ</p>
            <h2
              id="guide-faq-title"
              className="bs-ko-display mt-1.5 text-[clamp(1.25rem,4.6vw,1.6rem)] text-[color:var(--bs-off)]"
            >
              자주 묻는 질문
            </h2>
            <div className="bs-faq mt-3">
              {guide.faqs.map((faq) => (
                <details key={faq.question}>
                  <summary className="break-keep text-[14.5px] text-[color:var(--bs-off)]">
                    {faq.question}
                  </summary>
                  <p className="pb-4 text-[14px] leading-[1.8] text-white/70 break-keep">
                    {faq.answer}
                  </p>
                </details>
              ))}
            </div>
          </section>

          {/* 내부 링크 */}
          <section
            id="resources"
            aria-labelledby="guide-resources-title"
            className="mt-12 scroll-mt-24"
          >
            <p className="guides-label">NEXT STEP</p>
            <h2
              id="guide-resources-title"
              className="bs-ko-display mt-1.5 text-[clamp(1.25rem,4.6vw,1.6rem)] text-[color:var(--bs-off)]"
            >
              함께 보면 좋은 링크
            </h2>
            <div className="mt-4 grid gap-2.5">
              {guide.resources.map((resource) => (
                <Link
                  key={`${resource.href}-${resource.label}`}
                  href={resource.href}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-3.5 no-underline transition-colors hover:border-[color:var(--bs-lime)]/50"
                >
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold text-[color:var(--bs-off)] break-keep">
                      {resource.label}
                    </span>
                    <span className="mt-0.5 block text-[12.5px] leading-relaxed text-white/55 break-keep">
                      {resource.description}
                    </span>
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[color:var(--bs-lime)]"
                    aria-hidden
                  />
                </Link>
              ))}
            </div>
          </section>

          {/* 관련 가이드 */}
          {related.length > 0 ? (
            <section
              id="related"
              aria-labelledby="guide-related-title"
              className="mt-12 scroll-mt-24"
            >
              <p className="guides-label">RELATED</p>
              <h2
                id="guide-related-title"
                className="bs-ko-display mt-1.5 text-[clamp(1.25rem,4.6vw,1.6rem)] text-[color:var(--bs-off)]"
              >
                관련 가이드
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {related.map((item) => (
                  <GuideCard key={item.slug} guide={item} />
                ))}
              </div>
              <Link
                href="/guides"
                className="mt-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[color:var(--bs-lime)] no-underline"
              >
                가이드 전체 목록 보기
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </section>
          ) : null}
        </article>

        <GuidesCenterCta />
      </main>

      <GuidesFooter />
    </div>
  )
}
