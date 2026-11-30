'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

type BrandMediaProps = {
  src?: string
  alt: string
  className?: string
  label?: string
  /** CSS object-position — 얼굴 크롭 등 */
  objectPosition?: string
  /** cover(기본) | contain(전체 보이게) */
  objectFit?: 'cover' | 'contain'
  /** 얼굴 확대 (1 = 기본) */
  zoom?: number
}

/** 이미지 없으면 트랙 패턴 플레이스홀더 — 레이아웃 유지 */
export function BrandMedia({
  src,
  alt,
  className,
  label,
  objectPosition,
  objectFit = 'cover',
  zoom = 1,
}: BrandMediaProps) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(src) && !failed

  return (
    <div className={cn('bs-media relative overflow-hidden', className)}>
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          className={cn(
            'absolute inset-0 h-full w-full',
            objectFit === 'contain' ? 'object-contain' : 'object-cover',
          )}
          style={{
            objectPosition: objectPosition || undefined,
            transform: zoom !== 1 ? `scale(${zoom})` : undefined,
            transformOrigin: objectPosition || 'center center',
          }}
          onError={() => setFailed(true)}
        />
      ) : null}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20" />
      {label ? (
        <span className="absolute bottom-3 left-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[color:var(--bs-lime)]">
          {label}
        </span>
      ) : null}
      {!showImage ? (
        <span className="sr-only">{alt} 이미지 준비 중</span>
      ) : null}
    </div>
  )
}
