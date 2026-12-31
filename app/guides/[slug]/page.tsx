import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { GuideArticleView } from '@/components/guides/guide-article-view'
import {
  GUIDES,
  getGuideBySlug,
  getGuideCategory,
  getRelatedGuides,
  toGuideCardData,
  type Guide,
} from '@/lib/guides'

const SITE_URL = 'https://onesteptc.com'
const SITE_NAME = '원스텝 트레이닝 센터'
const OG_IMAGE = '/og/onestep-share.jpg?v=3'
const SITE_INSTAGRAM = 'https://www.instagram.com/onesteptc/'

export const dynamicParams = false

export function generateStaticParams() {
  return GUIDES.map((guide) => ({ slug: guide.slug }))
}

type GuidePageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: GuidePageProps): Promise<Metadata> {
  const { slug } = await params
  const guide = getGuideBySlug(slug)
  if (!guide) {
    return { title: '가이드를 찾을 수 없습니다' }
  }

  const url = `/guides/${guide.slug}`
  return {
    title: guide.title,
    description: guide.description,
    keywords: guide.keywords,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url,
      siteName: SITE_NAME,
      locale: 'ko_KR',
      type: 'article',
      publishedTime: guide.publishedAt,
      modifiedTime: guide.updatedAt,
      images: [
        {
          url: OG_IMAGE,
          width: 1200,
          height: 630,
          alt: guide.image.alt,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: guide.title,
      description: guide.description,
      images: [OG_IMAGE],
    },
  }
}

/** 센터 안내 글 전용 — app/layout.tsx · lib/brand-site/content.ts 에서 확인된 값만 사용 */
const CENTER_JSON_LD = {
  '@type': ['SportsActivityLocation', 'LocalBusiness'],
  '@id': `${SITE_URL}/guides/onestep-training-center-guide#center`,
  name: SITE_NAME,
  alternateName: ['ONE STEP TRAINING CENTER', '원스텝', 'OneStep'],
  description:
    '경기도 오산시 오산로 393 3층에 있는 육상·러닝 전문 트레이닝 센터. 유소년 피지컬, 전문 육상 선수반, 성인 러닝 클래스, 체력·다이어트 클래스를 운영합니다.',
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
  founder: { '@type': 'Person', name: '이교직' },
  sameAs: [SITE_INSTAGRAM],
}

function buildGuideJsonLd(guide: Guide) {
  const url = `${SITE_URL}/guides/${guide.slug}`
  const category = getGuideCategory(guide.category)
  const imageUrl = `${SITE_URL}${guide.image.src.split('?')[0]}`

  const graph: Record<string, unknown>[] = [
    {
      '@type': 'Article',
      '@id': `${url}#article`,
      headline: guide.title,
      description: guide.description,
      articleSection: category.label,
      keywords: guide.keywords.join(', '),
      inLanguage: 'ko-KR',
      datePublished: guide.publishedAt,
      dateModified: guide.updatedAt,
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      url,
      image: [imageUrl],
      author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
      publisher: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: SITE_URL,
        logo: {
          '@type': 'ImageObject',
          url: `${SITE_URL}/icons/icon-512.png`,
          width: 512,
          height: 512,
        },
      },
      isPartOf: { '@type': 'CollectionPage', '@id': `${SITE_URL}/guides#collection` },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: SITE_NAME,
          item: `${SITE_URL}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: '트레이닝 가이드',
          item: `${SITE_URL}/guides`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: guide.title,
          item: url,
        },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: guide.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    },
  ]

  if (guide.category === 'center') {
    graph.push(CENTER_JSON_LD)
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  }
}

export default async function GuideDetailPage({ params }: GuidePageProps) {
  const { slug } = await params
  const guide = getGuideBySlug(slug)
  if (!guide) notFound()

  const category = getGuideCategory(guide.category)
  const related = getRelatedGuides(guide, 3).map(toGuideCardData)
  const jsonLd = buildGuideJsonLd(guide)

  return (
    <>
      <GuideArticleView
        guide={guide}
        categoryLabel={category.label}
        related={related}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />
    </>
  )
}
