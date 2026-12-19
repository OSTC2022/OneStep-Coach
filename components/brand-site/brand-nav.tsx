'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Menu, X } from 'lucide-react'
import { BrandPulseAppIcon } from '@/components/brand/brand-pulse-mark'
import { BRAND, FUNNEL_LINKS, NAV_ITEMS } from '@/lib/brand-site/content'
import { cn } from '@/lib/utils'

export function BrandNav({ signedIn = false }: { signedIn?: boolean }) {
  const accountHref = signedIn ? '/dashboard' : BRAND.loginHref
  const accountLabel = signedIn ? '대시보드' : '회원 로그인'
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
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
        <a
          href="#top"
          className="flex min-w-0 shrink items-center gap-2 no-underline sm:gap-3"
        >
          <BrandPulseAppIcon className="h-8 w-8 shrink-0 sm:h-10 sm:w-10" />
          <span className="min-w-0">
            <p className="bs-display truncate text-[11px] text-[color:var(--bs-off)] sm:text-sm">
              {BRAND.name}
            </p>
            <p className="hidden truncate text-[9px] tracking-[0.14em] text-[color:var(--bs-muted)] sm:block sm:text-[10px]">
              TRAINING CENTER
            </p>
          </span>
        </a>

        <nav className="ml-4 hidden min-w-0 flex-1 items-center justify-center gap-5 lg:flex xl:gap-7">
          {NAV_ITEMS.map((item) =>
            item.href.startsWith('/') ? (
              <Link
                key={item.href}
                href={item.href}
                className="text-[11px] font-semibold tracking-[0.16em] text-[color:var(--bs-off)]/80 no-underline transition-colors hover:text-[color:var(--bs-lime)]"
              >
                {item.label}
              </Link>
            ) : (
              <a
                key={item.href}
                href={item.href}
                className="text-[11px] font-semibold tracking-[0.16em] text-[color:var(--bs-off)]/80 no-underline transition-colors hover:text-[color:var(--bs-lime)]"
              >
                {item.label}
              </a>
            ),
          )}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Link
            href={accountHref}
            className="bs-btn bs-btn-ghost !min-h-8 !px-2.5 !py-0 text-[11px] whitespace-nowrap sm:!min-h-[2.75rem] sm:!px-[1.35rem] sm:!py-[0.7rem] sm:text-[0.8125rem]"
          >
            {accountLabel}
          </Link>
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-white/20 text-[color:var(--bs-off)] sm:h-10 sm:w-10 lg:hidden"
            aria-label={open ? '메뉴 닫기' : '메뉴 열기'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <X className="h-4 w-4 sm:h-5 sm:w-5" />
            ) : (
              <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
            )}
          </button>
        </div>
      </div>

      <div className="border-t border-white/10 bg-[color:var(--bs-black)]/92">
        <nav
          aria-label="비회원 바로가기"
          className="mx-auto flex max-w-7xl gap-1.5 overflow-x-auto px-3 py-2 sm:gap-2 sm:px-6 lg:px-8"
        >
          {FUNNEL_LINKS.map((item, index) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'bs-btn !min-h-9 shrink-0 !px-3 !py-0 text-[11px] whitespace-nowrap sm:!min-h-10 sm:!px-4 sm:text-[0.8125rem]',
                index === 1 ? 'bs-btn-primary' : 'bs-btn-ghost',
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </div>

      {open ? (
        <div className="border-t border-white/10 bg-[color:var(--bs-black)] lg:hidden">
          <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4">
            {FUNNEL_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="bs-btn bs-btn-primary mb-1 w-full"
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ))}
            {NAV_ITEMS.map((item) =>
              item.href.startsWith('/') ? (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between py-3 text-sm font-semibold tracking-wide text-[color:var(--bs-off)] no-underline"
                  onClick={() => setOpen(false)}
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-[color:var(--bs-muted)]">{item.labelKo}</span>
                </Link>
              ) : (
                <a
                  key={item.href}
                  href={item.href}
                  className="flex items-center justify-between py-3 text-sm font-semibold tracking-wide text-[color:var(--bs-off)] no-underline"
                  onClick={() => setOpen(false)}
                >
                  <span>{item.label}</span>
                  <span className="text-xs text-[color:var(--bs-muted)]">{item.labelKo}</span>
                </a>
              ),
            )}
          </nav>
        </div>
      ) : null}
    </header>
  )
}
