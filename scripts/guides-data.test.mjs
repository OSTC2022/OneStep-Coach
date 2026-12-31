/**
 * lib/guides.ts 단위 테스트 (외부 의존성 0 — Node 내장 test runner + 타입 스트리핑)
 *   실행: node --test scripts/guides-data.test.mjs   (OneStep-Coach 폴더에서)
 *
 * 검증 목적
 *  ① 요구된 6편 칼럼 슬러그·카테고리(유소년 피지컬 / 러닝·마라톤 / 센터 안내)와 글 구조(소제목 3~5, FAQ 2~3, 체크리스트)
 *  ② 내부 링크는 실제 존재하는 공개 경로(/apply[?program=...], /pace, /carb-calculator, /gear, /shop, /)만 사용
 *  ③ 관련 글은 자기 자신을 제외하고 2~3편, 모든 슬러그가 실제 글과 일치
 *  ④ 허위 정보 방지 — 확인된 센터 전화번호(031-375-6163) 외의 전화번호·할인·후기·수상 문구 금지
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  GUIDES,
  GUIDE_CATEGORIES,
  getGuideBySlug,
  getGuideCategory,
  getRelatedGuides,
  isGuideCategory,
  toGuideCardData,
} from '../lib/guides.ts'

const REQUIRED_SLUGS = [
  'osan-youth-soccer-physical',
  'osan-baseball-agility-speed',
  'osan-track-and-field-youth',
  'running-injury-prevention-strength',
  'half-marathon-training-pace-guide',
  'onestep-training-center-guide',
]

const REQUIRED_CATEGORIES = ['유소년 피지컬', '러닝·마라톤', '센터 안내']

/** 실제로 존재하는 공개 경로만 허용 (app/ 디렉터리의 공개 라우트) */
const ALLOWED_HREFS = new Set([
  '/',
  '/apply',
  '/apply?program=youth',
  '/apply?program=adult',
  '/apply?program=trial',
  '/pace',
  '/carb-calculator',
  '/gear',
  '/shop',
])

const VERIFIED_PHONE = '031-375-6163'

function guideTexts(guide) {
  const parts = [
    guide.title,
    guide.description,
    guide.lead,
    ...guide.keyPoints,
    ...guide.checklist.items,
    ...guide.faqs.flatMap((faq) => [faq.question, faq.answer]),
    ...guide.resources.flatMap((resource) => [resource.label, resource.description]),
  ]
  for (const section of guide.sections) {
    parts.push(section.heading)
    if (section.paragraphs) parts.push(...section.paragraphs)
    if (section.bullets) parts.push(...section.bullets)
    if (section.numbered) parts.push(...section.numbered.flatMap((item) => [item.title, item.body]))
    if (section.table) {
      parts.push(...section.table.headers, ...section.table.rows.flat())
      if (section.table.caption) parts.push(section.table.caption)
    }
    if (section.tip) parts.push(section.tip)
  }
  return parts.join('\n')
}

test('카테고리 3종 — 유소년 피지컬 / 러닝·마라톤 / 센터 안내', () => {
  assert.deepEqual(
    GUIDE_CATEGORIES.map((category) => category.label),
    REQUIRED_CATEGORIES,
  )
  assert.deepEqual(
    GUIDE_CATEGORIES.map((category) => category.id),
    ['youth', 'running', 'center'],
  )
  assert.equal(isGuideCategory('youth'), true)
  assert.equal(isGuideCategory('etc'), false)
  assert.equal(isGuideCategory(null), false)
})

test('칼럼 6편 — 요구된 슬러그가 순서대로 모두 존재하고 슬러그는 고유하다', () => {
  assert.deepEqual(
    GUIDES.map((guide) => guide.slug),
    REQUIRED_SLUGS,
  )
  assert.equal(new Set(GUIDES.map((guide) => guide.slug)).size, GUIDES.length)
  assert.equal(new Set(GUIDES.map((guide) => guide.title)).size, GUIDES.length)
  assert.deepEqual(
    GUIDE_CATEGORIES.map((category) => category.id),
    [...new Set(GUIDES.map((guide) => guide.category))].sort((a, b) =>
      ['youth', 'running', 'center'].indexOf(a) - ['youth', 'running', 'center'].indexOf(b),
    ),
  )
})

for (const guide of GUIDES) {
  test(`${guide.slug} — 글 구조(소제목 3~5 · 핵심 요약 · 체크리스트 · FAQ 2~3)`, () => {
    assert.ok(guide.title.length >= 12 && guide.title.length <= 80, '제목 길이 12~80자')
    assert.ok(
      guide.description.length >= 40 && guide.description.length <= 170,
      '메타 설명 40~170자',
    )
    assert.match(guide.publishedAt, /^\d{4}-\d{2}-\d{2}$/)
    assert.match(guide.updatedAt, /^\d{4}-\d{2}-\d{2}$/)
    assert.ok(guide.readingMinutes >= 3 && guide.readingMinutes <= 15)
    assert.ok(guide.keywords.length >= 3)
    assert.ok(guide.keyPoints.length >= 3, '핵심 요약 3개 이상')
    assert.ok(guide.image.src.startsWith('/brand/'), '공개 브랜드 이미지 재사용')
    assert.ok(guide.image.alt.length >= 5)

    assert.ok(
      guide.sections.length >= 3 && guide.sections.length <= 5,
      `소제목 수는 3~5개 (현재 ${guide.sections.length})`,
    )
    const sectionIds = guide.sections.map((section) => section.id)
    assert.equal(new Set(sectionIds).size, sectionIds.length, '섹션 앵커 id 고유')
    assert.equal(
      new Set(guide.sections.map((section) => section.heading)).size,
      guide.sections.length,
      '소제목 고유',
    )
    for (const section of guide.sections) {
      assert.match(section.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, '앵커 id는 소문자·숫자·하이픈')
      assert.ok(section.heading.length >= 4)
      const hasBody = Boolean(
        section.paragraphs?.length ||
          section.bullets?.length ||
          section.numbered?.length ||
          section.table?.rows.length,
      )
      assert.ok(hasBody, `${section.id}: 본문 블록이 있어야 함`)
      if (section.table) {
        for (const row of section.table.rows) {
          assert.equal(row.length, section.table.headers.length, '표 열 수 일치')
        }
      }
    }

    assert.ok(guide.checklist.title.length >= 5)
    assert.ok(guide.checklist.items.length >= 5, '체크리스트 5개 이상')
    assert.equal(
      new Set(guide.checklist.items).size,
      guide.checklist.items.length,
      '체크리스트 항목 고유',
    )

    assert.ok(guide.faqs.length >= 2 && guide.faqs.length <= 3, 'FAQ 2~3개')
    assert.equal(
      new Set(guide.faqs.map((faq) => faq.question)).size,
      guide.faqs.length,
      'FAQ 질문 고유',
    )
    for (const faq of guide.faqs) {
      assert.ok(faq.question.length >= 5 && faq.answer.length >= 15)
    }
  })

  test(`${guide.slug} — 내부 링크는 실제 공개 경로만 · 관련 글 2~3편`, () => {
    assert.ok(guide.resources.length >= 2, '내부 링크 2개 이상')
    for (const resource of guide.resources) {
      assert.ok(
        ALLOWED_HREFS.has(resource.href),
        `허용되지 않은 내부 링크: ${resource.href}`,
      )
      assert.ok(resource.label.length >= 3 && resource.description.length >= 10)
    }
    assert.equal(
      new Set(guide.resources.map((resource) => resource.href)).size,
      guide.resources.length,
      '내부 링크 중복 없음',
    )
    assert.ok(
      guide.resources.some((resource) => resource.href.startsWith('/apply')),
      '상담·체험 신청(/apply) 링크 포함',
    )
    assert.ok(
      guide.resources.some(
        (resource) => resource.href === '/pace' || resource.href === '/carb-calculator',
      ),
      '무료 도구(/pace · /carb-calculator) 링크 포함',
    )

    assert.ok(guide.related.length >= 2 && guide.related.length <= 3, '관련 글 2~3편')
    assert.ok(!guide.related.includes(guide.slug), '관련 글에 자기 자신 없음')
    for (const slug of guide.related) {
      assert.ok(REQUIRED_SLUGS.includes(slug), `존재하지 않는 관련 글: ${slug}`)
    }
    assert.equal(new Set(guide.related).size, guide.related.length)
  })
}

test('전체 칼럼이 /apply · /pace · /carb-calculator 내부 링크를 모두 포함한다', () => {
  const hrefs = new Set(GUIDES.flatMap((guide) => guide.resources.map((r) => r.href)))
  assert.ok(hrefs.has('/apply'))
  assert.ok(hrefs.has('/pace'))
  assert.ok(hrefs.has('/carb-calculator'))
})

test('허위 정보 방지 — 전화번호는 확인된 센터 번호만, 할인·후기·수상 문구 없음', () => {
  const phonePattern = /0\d{1,2}-\d{3,4}-\d{4}/g
  for (const guide of GUIDES) {
    const text = guideTexts(guide)
    const phones = text.match(phonePattern) ?? []
    for (const phone of phones) {
      assert.equal(phone, VERIFIED_PHONE, `${guide.slug}: 확인되지 않은 전화번호 ${phone}`)
    }
    assert.ok(!/후기|할인|수상|1위|최저가/.test(text), `${guide.slug}: 금지 문구 포함`)
  }
})

test('조회 도우미 — getGuideBySlug · getGuideCategory · getRelatedGuides · toGuideCardData', () => {
  const guide = getGuideBySlug('onestep-training-center-guide')
  assert.ok(guide)
  assert.equal(getGuideBySlug('no-such-guide'), undefined)
  assert.equal(getGuideCategory('center').label, '센터 안내')
  assert.equal(getGuideCategory('youth').label, '유소년 피지컬')

  const related = getRelatedGuides(guide, 3)
  assert.equal(related.length, 3)
  assert.ok(related.every((item) => item.slug !== guide.slug))
  assert.equal(new Set(related.map((item) => item.slug)).size, 3)

  // related 가 비어 있어도 같은 카테고리 → 다른 카테고리 순으로 3편을 채운다
  const fallback = getRelatedGuides({ ...guide, related: [] }, 3)
  assert.equal(fallback.length, 3)
  assert.ok(fallback.every((item) => item.slug !== guide.slug))

  const card = toGuideCardData(guide)
  assert.equal(card.slug, guide.slug)
  assert.equal(card.categoryLabel, '센터 안내')
  assert.equal(card.title, guide.title)
  assert.ok(card.description.length >= 40)
})
