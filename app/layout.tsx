import type { Metadata, Viewport } from 'next'
import { Geist, Noto_Sans_KR } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { Toaster } from '@/components/ui/sonner'
import { OnestepSplashLayer } from '@/components/brand/onestep-splash-layer'
import { PwaSplashHeadLinks } from '@/components/brand/pwa-splash-head-links'
import { SplashInlineBoot } from '@/components/brand/splash-inline-boot'
import { PwaBootstrap } from '@/components/pwa/pwa-bootstrap'
import { AuthSessionBootstrap } from '@/components/auth/auth-session-bootstrap'
import { PwaInstallAffordance } from '@/components/pwa/pwa-install-affordance'
import { StandaloneHardNav } from '@/components/pwa/standalone-hard-nav'
import { SW_REGISTER_SCRIPT } from '@/lib/pwa/install-prompt'
import { SPLASH_BOOT_SCRIPT } from '@/lib/splash-boot'
import './globals.css'

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
})
const notoSansKr = Noto_Sans_KR({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-noto-sans-kr',
  display: 'swap',
})

const portalFontVariables = [geistSans.variable, notoSansKr.variable].join(' ')

const SITE_URL = (
  process.env.NEXT_PUBLIC_CANONICAL_SITE_URL ||
  (process.env.VERCEL_ENV === 'production'
    ? 'https://onesteptc.com'
    : process.env.NEXT_PUBLIC_SITE_URL) ||
  'https://onesteptc.com'
).replace(/\/$/, '')

const SITE_NAME = '원스텝 트레이닝 센터'
const SITE_NAME_EN = 'ONE STEP TRAINING CENTER'
const SITE_DESCRIPTION =
  '원스텝 트레이닝 센터 — 경기도 오산시 오산로 393 3층. 국가대표 출신 이교직 코치의 유소년 육상, 성인 러닝, 마라톤 코칭, 체력·다이어트 트레이닝. OneStep Training Center.'
const SITE_KEYWORDS = [
  '원스텝 트레이닝 센터',
  '오산 육상',
  '오산 러닝',
  '마라톤 코칭',
  'OneStep',
  '원스텝',
  'ONE STEP TRAINING CENTER',
  '오산 유소년 육상',
  '오산 러닝 클래스',
  '마라톤 훈련',
  '러닝 코칭',
  '이교직 코치',
]
const SITE_INSTAGRAM = 'https://www.instagram.com/onesteptc/'
const SITE_OG_IMAGE = '/og/onestep-share.jpg?v=3'

/**
 * 네이버 서치어드바이저 소유확인 코드.
 * NEXT_PUBLIC_NAVER_SITE_VERIFICATION 환경변수가 없어도 onesteptc.com 확인 코드를 기본으로 출력한다.
 */
const NAVER_SITE_VERIFICATION =
  process.env.NEXT_PUBLIC_NAVER_SITE_VERIFICATION?.trim() ||
  'b20ea09cd3259ca8a89f25ddda9713aa1b375299'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: '원스텝 트레이닝 센터 | 오산 육상·러닝·마라톤 코칭',
    template: '%s · 원스텝',
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  applicationName: '원스텝',
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  ...(NAVER_SITE_VERIFICATION
    ? { verification: { other: { 'naver-site-verification': NAVER_SITE_VERIFICATION } } }
    : {}),
  openGraph: {
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    siteName: SITE_NAME,
    locale: 'ko_KR',
    type: 'website',
    url: '/',
    images: [
      {
        url: SITE_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: SITE_NAME_EN,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: [SITE_OG_IMAGE],
  },
  appleWebApp: {
    capable: true,
    title: '원스텝',
    statusBarStyle: 'black-translucent',
  },
  formatDetection: {
    telephone: false,
  },
  // 파비콘 — Google Search 파비콘 안내(정사각 1:1, 48px 보다 큰 아이콘 권장, 안정된 URL)에 맞춰
  //  검색용 <link rel="icon">은 쿼리 없는 정적 PNG(32·48·96·192·512)와 /favicon.ico 안정 경로로 노출한다.
  //  (iOS 홈 화면 apple-touch-icon 은 PwaSplashHeadLinks 가 출력)
  icons: {
    icon: [
      { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-48.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/icon-96.png', sizes: '96x96', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
  },
}

export const viewport: Viewport = {
  themeColor: '#070d18',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
}

/**
 * WebSite · Organization · SportsActivityLocation JSON-LD
 * 네이버·구글 검색에 사이트명, 공식 주소(오산시 오산로 393 3층), 전화, 운영시간을 알려 준다.
 */
const SITE_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      alternateName: ['원스텝', SITE_NAME_EN, 'OneStep'],
      description: SITE_DESCRIPTION,
      inLanguage: 'ko-KR',
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      alternateName: [SITE_NAME_EN, 'OneStep', '원스텝'],
      url: SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/icons/icon-512.png`,
        width: 512,
        height: 512,
      },
      sameAs: [SITE_INSTAGRAM],
      founder: { '@type': 'Person', name: '이교직' },
    },
    {
      '@type': 'SportsActivityLocation',
      '@id': `${SITE_URL}/#sportsactivitylocation`,
      name: SITE_NAME,
      alternateName: [SITE_NAME_EN, '원스텝'],
      description: SITE_DESCRIPTION,
      url: SITE_URL,
      image: `${SITE_URL}/og/onestep-share.jpg`,
      telephone: '+82-31-375-6163',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '오산로 393, 3층',
        addressLocality: '오산시',
        addressRegion: '경기도',
        addressCountry: 'KR',
      },
      areaServed: ['오산시', '화성시', '동탄'],
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
          opens: '11:00',
          closes: '20:00',
        },
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: ['Saturday', 'Sunday'],
          opens: '09:00',
          closes: '18:00',
        },
      ],
      parentOrganization: { '@id': `${SITE_URL}/#organization` },
      sameAs: [SITE_INSTAGRAM],
    },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="ko"
      translate="no"
      suppressHydrationWarning
      className={`dark notranslate bg-[#070d18] ${portalFontVariables}`}
    >
      <head>
        <PwaSplashHeadLinks />
        <script
          dangerouslySetInnerHTML={{ __html: SW_REGISTER_SCRIPT }}
        />
        <script
          dangerouslySetInnerHTML={{ __html: SPLASH_BOOT_SCRIPT }}
        />
        <style
          dangerouslySetInnerHTML={{
            __html:
              'html,body{background:#070d18!important;margin:0;padding:0}' +
              'html.onestep-splash-active,html.onestep-splash-active body{overflow:hidden;overscroll-behavior:none}' +
              'html.onestep-app-ready #onestep-app-splash{display:none!important}',
          }}
        />
      </head>
      <body
        className={`${geistSans.className} antialiased bg-[#070d18] text-foreground min-h-screen`}
      >
        {/* body 직속 형제를 하나로 — 라우트 전환 시 insertBefore/removeChild 깨짐 방지 */}
        <div id="app-shell" className="min-h-screen">
          <SplashInlineBoot />
          <OnestepSplashLayer />
          <AuthSessionBootstrap />
          <PwaBootstrap />
          <PwaInstallAffordance />
          <StandaloneHardNav />
          <div id="app-root" className="onestep-app-root">
            {children}
            <Toaster richColors position="top-center" theme="dark" />
            {process.env.NODE_ENV === 'production' && <Analytics />}
          </div>
        </div>
        <script
          type="application/ld+json"
          // JSON 안의 '<' 가 HTML 로 해석되지 않도록 이스케이프한다
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD).replace(/</g, '\\u003c') }}
        />
      </body>
    </html>
  )
}
