import type { RunningBadgeCode } from '@/lib/running-badges/catalog'

const LIME = '#A3E635'
const WHITE = '#F8FAFC'

function medal(inner: string, accent: string, uid: string, locked: boolean): string {
  const rim = locked ? '#94A3B8' : '#E2E8F0'
  const faceTop = locked ? '#334155' : '#1C2836'
  const faceBottom = locked ? '#0F172A' : '#070B10'
  return `
    <defs>
      <linearGradient id="${uid}-rim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${rim}"/>
        <stop offset="0.5" stop-color="${locked ? '#64748B' : '#94A3B8'}"/>
        <stop offset="1" stop-color="${locked ? '#475569' : '#CBD5E1'}"/>
      </linearGradient>
      <radialGradient id="${uid}-face" cx="38%" cy="28%" r="78%">
        <stop offset="0" stop-color="${faceTop}"/>
        <stop offset="1" stop-color="${faceBottom}"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="50" r="42" fill="url(#${uid}-rim)"/>
    <circle cx="48" cy="50" r="36" fill="url(#${uid}-face)" stroke="${accent}" stroke-width="2.4"/>
    <circle cx="48" cy="50" r="31.5" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="1"/>
    ${inner}
  `
}

const MOTIFS: Record<RunningBadgeCode, string> = {
  FIRST_RUN: `
    <path d="M34 62 C34 50 40 44 46 46 C50 40 58 42 58 50 C64 50 66 58 60 64 C54 70 38 70 34 62 Z" fill="${LIME}"/>
    <circle cx="40" cy="48" r="2.2" fill="#0A0F14"/>
    <circle cx="50" cy="42" r="2.2" fill="#0A0F14"/>
    <text x="48" y="78" text-anchor="middle" fill="${WHITE}" font-size="11" font-weight="800" font-family="Arial, sans-serif">01</text>
  `,
  MONTHLY_50K: `
    <text x="48" y="52" text-anchor="middle" fill="${WHITE}" font-size="22" font-weight="800" font-family="Arial, sans-serif">50</text>
    <text x="48" y="68" text-anchor="middle" fill="${LIME}" font-size="11" font-weight="800" font-family="Arial, sans-serif">KM</text>
  `,
  MONTHLY_100K: `
    <text x="48" y="50" text-anchor="middle" fill="${WHITE}" font-size="20" font-weight="800" font-family="Arial, sans-serif">100</text>
    <text x="48" y="66" text-anchor="middle" fill="${LIME}" font-size="10" font-weight="800" font-family="Arial, sans-serif">CLUB</text>
  `,
  MONTHLY_200K: `
    <path d="M32 36 L38 28 L48 34 L58 28 L64 36 L60 42 H36 Z" fill="${LIME}"/>
    <text x="48" y="60" text-anchor="middle" fill="${WHITE}" font-size="18" font-weight="800" font-family="Arial, sans-serif">200</text>
    <text x="48" y="74" text-anchor="middle" fill="${LIME}" font-size="9" font-weight="800" font-family="Arial, sans-serif">ELITE</text>
  `,
  PB_BREAKER: `
    <circle cx="46" cy="48" r="14" fill="none" stroke="${LIME}" stroke-width="2.6"/>
    <path d="M46 48 V38" stroke="${WHITE}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M46 48 L55 53" stroke="${LIME}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M62 32 L55 46 H63 L52 64" fill="none" stroke="${LIME}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
  `,
  STREAK_WEEK: `
    <path d="M28 58 L38 40 L48 54 L58 32 L70 48" fill="none" stroke="${LIME}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="28" cy="58" r="3" fill="${WHITE}"/>
    <circle cx="48" cy="54" r="3" fill="${WHITE}"/>
    <circle cx="70" cy="48" r="3" fill="${WHITE}"/>
    <text x="48" y="76" text-anchor="middle" fill="${LIME}" font-size="11" font-weight="800" font-family="Arial, sans-serif">3X</text>
  `,
  BATTLE_MVP: `
    <path d="M48 28 L53 42 H67 L56 51 L60 65 L48 56 L36 65 L40 51 L29 42 H43 Z" fill="${LIME}"/>
    <text x="48" y="78" text-anchor="middle" fill="${WHITE}" font-size="10" font-weight="800" font-family="Arial, sans-serif">MVP</text>
  `,
  GARMIN_SYNC: `
    <rect x="34" y="30" width="28" height="36" rx="8" fill="none" stroke="${LIME}" stroke-width="2.6"/>
    <rect x="41" y="25" width="14" height="6" rx="2" fill="${LIME}"/>
    <rect x="41" y="65" width="14" height="6" rx="2" fill="${LIME}"/>
    <circle cx="48" cy="48" r="8" fill="none" stroke="${WHITE}" stroke-width="2"/>
    <path d="M48 48 L54 44" stroke="${LIME}" stroke-width="2.2" stroke-linecap="round"/>
  `,
}

export function runningBadgeSvgMarkup(
  code: RunningBadgeCode,
  options?: { locked?: boolean; pixelSize?: boolean },
): string {
  const locked = options?.locked === true
  const accent = locked ? '#94A3B8' : LIME
  const inner = locked
    ? MOTIFS[code].replaceAll(LIME, '#CBD5E1').replaceAll(WHITE, '#E2E8F0')
    : MOTIFS[code]
  const uid = `os-${code.toLowerCase()}${locked ? '-lock' : ''}`
  const size = options?.pixelSize ? 'width="384" height="400"' : 'width="100%" height="100%"'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 100" ${size}>${medal(inner, accent, uid, locked)}</svg>`
}
