import type { MetadataRoute } from 'next'

/** 대표 도메인 — Host·Sitemap 안내에 사용 */
const SITE_URL = 'https://onesteptc.com'

/** 비공개·관리·계정 경로 — 검색엔진 크롤링에서 제외 */
const DISALLOW = [
  '/api/',
  '/dashboard',
  '/dashboard/',
  '/admin',
  '/admin/',
  '/auth/',
  '/login',
  '/my',
  '/unauthorized',
]

/**
 * robots.txt — 네이버 검색 로봇(Yeti) · Googlebot 등 모든 검색엔진 허용
 *  · 네이버는 Yeti 외에 구형 NaverBot UA 도 함께 쓰므로 둘 다 명시한다.
 *  · sitemap.xml · host(대표 도메인) 를 함께 알려 준다.
 */
export default function robots(): MetadataRoute.Robots {
  const allowAll = { allow: '/', disallow: DISALLOW }
  return {
    rules: [
      { userAgent: '*', ...allowAll },
      { userAgent: 'Yeti', ...allowAll },
      { userAgent: 'NaverBot', ...allowAll },
      { userAgent: 'Googlebot', ...allowAll },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
