'use client'

import { useEffect } from 'react'

/** IntersectionObserver로 .bs-reveal 등장 — reduced-motion은 CSS에서 무시 */
export function useBrandReveal(rootSelector = '.brand-site') {
  useEffect(() => {
    const root = document.querySelector(rootSelector)
    if (!root) return

    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.bs-reveal'))
    if (nodes.length === 0) return

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      nodes.forEach((el) => el.classList.add('is-in'))
      return
    }

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-in')
          io.unobserve(entry.target)
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    )

    nodes.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [rootSelector])
}
