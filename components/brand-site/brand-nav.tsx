'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Menu, X } from 'lucide-react'
import { BrandPulseAppIcon } from '@/components/brand/brand-pulse-mark'
import { BRAND, NAV_ITEMS } from '@/lib/brand-site/content'
import { cn } from '@/lib/utils'

export function BrandNav() {
  const [solid, setSolid] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])

  return (
    <header
      className={cn(
        'bs-nav fixed inset-x-0 top-0 z-50 border-b border-transparent',
        solid && 'is-solid',
      )}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
        <a
          href="#top"
          className="flex min-w-0 shrink-0 items-center gap-2.5 no-underline sm:gap-3"
        >
          <BrandPulseAppIcon className="h-9 w-9 sm:h-10 sm:w-10" />
          <span className="min-w-0">
            <p className="bs-display text-[13px] text-[color:var(--bs-off)] sm:text-sm">
              {BRAND.name}
            </p>
            <p className="truncate text-[9px] tracking-[0.14em] text-[color:var(--bs-muted)] sm:text-[10px]">
              TRAINING CENTER
            </p>
          </span>
        </a>

        <nav className="ml-4 hidden min-w-0 flex-1 items-center justify-center gap-5 lg:flex xl:gap-7">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-[11px] font-semibold tracking-[0.16em] text-[color:var(--bs-off)]/80 no-underline transition-colors hover:text-[color:var(--bs-lime)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <a href="#contact" className="bs-btn bs-btn-primary hidden sm:inline-flex">
            체험 신청
          </a>
          <Link href={BRAND.loginHref} className="bs-btn bs-btn-ghost">
            회원 로그인
          </Link>
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center border border-white/20 text-[color:var(--bs-off)] lg:hidden"
            aria-label={open ? '메뉴 닫기' : '메뉴 열기'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-white/10 bg-[color:var(--bs-black)] lg:hidden">
          <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="flex items-center justify-between py-3 text-sm font-semibold tracking-wide text-[color:var(--bs-off)] no-underline"
                onClick={() => setOpen(false)}
              >
                <span>{item.label}</span>
                <span className="text-xs text-[color:var(--bs-muted)]">{item.labelKo}</span>
              </a>
            ))}
            <a
              href="#contact"
              className="bs-btn bs-btn-primary mt-2 w-full"
              onClick={() => setOpen(false)}
            >
              체험 수업 신청
            </a>
          </nav>
        </div>
      ) : null}
    </header>
  )
}
