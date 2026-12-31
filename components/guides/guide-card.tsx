import Link from 'next/link'
import Image from 'next/image'
import { ArrowUpRight, Clock } from 'lucide-react'
import type { GuideCardData } from '@/lib/guides'
import './guides.css'

function formatUpdatedAt(value: string) {
  return value.replace(/-/g, '.')
}

/** 가이드 카드 — 허브 목록과 상세 하단 '관련 가이드'에서 함께 쓴다 */
export function GuideCard({ guide }: { guide: GuideCardData }) {
  return (
    <article className="guides-card h-full">
      <Link
        href={`/guides/${guide.slug}`}
        className="flex h-full flex-col no-underline outline-none"
        aria-label={`${guide.title} 읽기`}
      >
        <span className="guides-card-media block">
          <Image
            src={guide.image.src}
            alt={guide.image.alt}
            fill
            sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw"
            className="object-cover"
            style={{ objectPosition: guide.image.position ?? 'center center' }}
          />
        </span>
        <span className="flex flex-1 flex-col p-4 sm:p-5">
          <span className="flex items-center gap-2">
            <span className="guides-card-cat">{guide.categoryLabel}</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-white/45">
              <Clock className="h-3 w-3" aria-hidden />
              {guide.readingMinutes}분
            </span>
          </span>
          <h3 className="bs-ko-display mt-3 text-[1.12rem] font-semibold leading-snug tracking-tight text-[color:var(--bs-off)] sm:text-[1.2rem]">
            {guide.title}
          </h3>
          <span className="mt-2 line-clamp-3 flex-1 text-[13px] leading-relaxed text-white/60">
            {guide.description}
          </span>
          <span className="mt-4 flex items-center justify-between border-t border-white/[0.08] pt-3 text-[11.5px] text-white/45">
            <span>{formatUpdatedAt(guide.updatedAt)} 업데이트</span>
            <span className="inline-flex items-center gap-1 font-semibold text-[color:var(--bs-lime)]">
              읽기
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </span>
          </span>
        </span>
      </Link>
    </article>
  )
}
