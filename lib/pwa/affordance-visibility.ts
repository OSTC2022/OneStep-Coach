/**
 * 고정 PWA 설치 버튼(PwaInstallAffordance)을 숨길 경로인지 판별한다.
 *  - /dashboard: 대시보드 자체 헤더·설치 UI가 있음
 *  - /, /home: 브랜드 홈 헤더 CTA와 겹침
 *  - /guides, /guides/[slug]: 공개 가이드 헤더 우측 CTA(가이드·트레이닝 랩·체험 신청)와 겹침
 *  - /gear, /gear/[slug]: 추천 러닝 장비 헤더 우측 CTA(트레이닝 랩·체험 신청)와 겹침
 */
export function shouldHidePwaInstallAffordance(pathname: string): boolean {
  if (pathname.startsWith('/dashboard')) return true
  if (pathname === '/' || pathname === '/home' || pathname.startsWith('/home/')) return true
  if (pathname === '/guides' || pathname.startsWith('/guides/')) return true
  if (pathname === '/gear' || pathname.startsWith('/gear/')) return true
  return false
}
