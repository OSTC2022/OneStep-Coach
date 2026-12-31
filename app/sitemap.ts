import type { MetadataRoute } from 'next'
import { GUIDES } from '@/lib/guides'

/** 대표 도메인 */
const SITE_URL = 'https://onesteptc.com'

type SitemapEntry = {
  path: string
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]['changeFrequency']>
  priority: number
  lastModified?: Date
}

/**
 * 검색에 노출할 공개 페이지 — 비로그인 방문자에게 200으로 열리는 실제 라우트만 넣는다.
 *  · 로그인·대시보드(/dashboard)·계정(/auth)·개인 공유 링크(/book, /coach-day, /share, /e)는 제외.
 */
const PUBLIC_PAGES: SitemapEntry[] = [
  { path: '/', changeFrequency: 'weekly', priority: 1.0 },
  { path: '/apply', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/pace', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/guides', changeFrequency: 'weekly', priority: 0.8 },
  { path: '/gear', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/carb-calculator', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/shop', changeFrequency: 'weekly', priority: 0.6 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.3 },
]

/** 트레이닝 가이드·칼럼 6편 — lib/guides.ts 의 GUIDES 에서 자동 생성 */
const GUIDE_PAGES: SitemapEntry[] = GUIDES.map((guide) => ({
  path: `/guides/${guide.slug}`,
  changeFrequency: 'monthly',
  priority: 0.7,
  lastModified: new Date(`${guide.updatedAt}T00:00:00+09:00`),
}))

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date()
  return [...PUBLIC_PAGES, ...GUIDE_PAGES].map((page) => ({
    url: page.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${page.path}`,
    lastModified: page.lastModified ?? lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }))
}
