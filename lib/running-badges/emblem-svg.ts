import {
  runningBadgeDefinition,
  type RunningBadgeCode,
} from '@/lib/running-badges/catalog'

const WHITE = '#F8FAFC'
const INK = '#0A0F14'

function medal(
  inner: string,
  accent: string,
  uid: string,
  locked: boolean,
): string {
  const rim = locked ? '#94A3B8' : accent
  const faceTop = locked ? '#334155' : '#1C2836'
  const faceBottom = locked ? '#0F172A' : '#070B10'
  return `
    <defs>
      <linearGradient id="${uid}-rim" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${locked ? '#CBD5E1' : '#F8FAFC'}"/>
        <stop offset="0.45" stop-color="${rim}"/>
        <stop offset="1" stop-color="${locked ? '#64748B' : accent}"/>
      </linearGradient>
      <radialGradient id="${uid}-face" cx="38%" cy="28%" r="78%">
        <stop offset="0" stop-color="${faceTop}"/>
        <stop offset="1" stop-color="${faceBottom}"/>
      </radialGradient>
    </defs>
    <circle cx="48" cy="50" r="42" fill="url(#${uid}-rim)"/>
    <circle cx="48" cy="50" r="36.2" fill="url(#${uid}-face)" stroke="${accent}" stroke-width="2.6"/>
    <circle cx="48" cy="50" r="31.5" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="1"/>
    ${inner}
  `
}

function motifs(accent: string): Record<RunningBadgeCode, string> {
  return {
    FIRST_RUN: `
      <path d="M27 61 C28 52 34 47 42 49 L49 46 C54 40 63 42 66 49 C72 50 74 57 69 63 C63 69 40 70 30 65 Z" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M42 50 C44 55 48 58 54 58" fill="none" stroke="${WHITE}" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M46 48 L50 53 M51 47 L55 52 M56 48 L59 53" stroke="${WHITE}" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M31 64 H66" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>
      <text x="48" y="80" text-anchor="middle" fill="${WHITE}" font-size="10" font-weight="800" font-family="Arial, sans-serif">01</text>
    `,
    MONTHLY_50K: `
      <text x="48" y="58" text-anchor="middle" fill="${WHITE}" font-size="22" font-weight="800" font-family="Arial, sans-serif">50K</text>
    `,
    MONTHLY_100K: `
      <text x="48" y="58" text-anchor="middle" fill="${WHITE}" font-size="20" font-weight="800" font-family="Arial, sans-serif">100K</text>
    `,
    MONTHLY_200K: `
      <text x="48" y="58" text-anchor="middle" fill="${WHITE}" font-size="20" font-weight="800" font-family="Arial, sans-serif">200K</text>
    `,
    MONTHLY_300K: `
      <text x="48" y="58" text-anchor="middle" fill="${WHITE}" font-size="20" font-weight="800" font-family="Arial, sans-serif">300K</text>
    `,
    PB_BREAKER: `
      <circle cx="40" cy="50" r="13" fill="none" stroke="${accent}" stroke-width="2.5"/>
      <path d="M40 36 V33" stroke="${WHITE}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M36 33 H44" stroke="${WHITE}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M40 50 V42" stroke="${WHITE}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M40 50 L46 54" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M60 62 V36" stroke="${accent}" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M54 42 L60 34 L66 42" fill="none" stroke="${accent}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="48" y="80" text-anchor="middle" fill="${WHITE}" font-size="10" font-weight="800" font-family="Arial, sans-serif">PB</text>
    `,
    STREAK_WEEK: `
      <path d="M28 58 L38 40 L48 54 L58 32 L70 48" fill="none" stroke="${accent}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="28" cy="58" r="3" fill="${WHITE}"/>
      <circle cx="48" cy="54" r="3" fill="${WHITE}"/>
      <circle cx="70" cy="48" r="3" fill="${WHITE}"/>
      <text x="48" y="76" text-anchor="middle" fill="${accent}" font-size="11" font-weight="800" font-family="Arial, sans-serif">3X</text>
    `,
    BATTLE_MVP: `
      <path d="M48 28 L53 42 H67 L56 51 L60 65 L48 56 L36 65 L40 51 L29 42 H43 Z" fill="${accent}"/>
      <text x="48" y="78" text-anchor="middle" fill="${WHITE}" font-size="10" font-weight="800" font-family="Arial, sans-serif">MVP</text>
    `,
    GARMIN_SYNC: `
      <rect x="34" y="30" width="28" height="36" rx="8" fill="none" stroke="${accent}" stroke-width="2.6"/>
      <rect x="41" y="25" width="14" height="6" rx="2" fill="${accent}"/>
      <rect x="41" y="65" width="14" height="6" rx="2" fill="${accent}"/>
      <circle cx="48" cy="48" r="8" fill="none" stroke="${WHITE}" stroke-width="2"/>
      <path d="M48 48 L54 44" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>
    `,
    HALF_FINISHER: `
      <circle cx="48" cy="46" r="14" fill="none" stroke="${accent}" stroke-width="2.6"/>
      <path d="M40 58 L48 50 L56 58" fill="none" stroke="${WHITE}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="48" y="50" text-anchor="middle" fill="${WHITE}" font-size="11" font-weight="800" font-family="Arial, sans-serif">21.1</text>
      <text x="48" y="78" text-anchor="middle" fill="${accent}" font-size="10" font-weight="800" font-family="Arial, sans-serif">HALF</text>
    `,
    FULL_MARATHONER: `
      <path d="M34 40 H62 V50 C62 60 48 66 48 66 C48 66 34 60 34 50 Z" fill="none" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M34 40 C34 34 40 32 48 32 C56 32 62 34 62 40" fill="none" stroke="${accent}" stroke-width="2.5"/>
      <path d="M42 66 V72 H54 V66" fill="none" stroke="${WHITE}" stroke-width="2.2" stroke-linejoin="round"/>
      <text x="48" y="52" text-anchor="middle" fill="${WHITE}" font-size="10" font-weight="800" font-family="Arial, sans-serif">42.2</text>
    `,
    EARLY_BIRD: `
      <circle cx="48" cy="46" r="10" fill="${accent}"/>
      <path d="M48 28 V32 M48 60 V64 M30 46 H34 M62 46 H66 M35 33 L38 36 M58 56 L61 59 M61 33 L58 36 M38 56 L35 59" stroke="${accent}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M32 66 H64" stroke="${WHITE}" stroke-width="2" stroke-linecap="round"/>
      <text x="48" y="80" text-anchor="middle" fill="${WHITE}" font-size="9" font-weight="800" font-family="Arial, sans-serif">AM</text>
    `,
    NIGHT_RUNNER: `
      <path d="M54 30 C42 32 34 42 36 54 C38 66 50 72 60 66 C50 66 44 56 46 46 C48 38 54 34 54 30 Z" fill="${accent}"/>
      <circle cx="62" cy="36" r="1.6" fill="${WHITE}"/>
      <circle cx="66" cy="46" r="1.2" fill="${WHITE}"/>
      <text x="48" y="80" text-anchor="middle" fill="${WHITE}" font-size="9" font-weight="800" font-family="Arial, sans-serif">PM</text>
    `,
    STREAK_7DAY: `
      <path d="M48 30 C54 38 62 42 60 54 C58 64 50 68 48 68 C46 68 38 64 36 54 C34 44 42 40 40 34 C46 38 48 34 48 30 Z" fill="${accent}"/>
      <path d="M48 44 C50 48 52 52 48 58 C44 52 46 48 48 44 Z" fill="${INK}"/>
      <text x="48" y="80" text-anchor="middle" fill="${WHITE}" font-size="10" font-weight="800" font-family="Arial, sans-serif">7일</text>
    `,
    IRON_ATTENDANCE: `
      <rect x="32" y="32" width="32" height="30" rx="4" fill="none" stroke="${accent}" stroke-width="2.5"/>
      <path d="M32 40 H64" stroke="${accent}" stroke-width="2.5"/>
      <path d="M40 28 V36 M56 28 V36" stroke="${WHITE}" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M40 50 L46 56 L58 44" fill="none" stroke="${WHITE}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="48" y="78" text-anchor="middle" fill="${accent}" font-size="10" font-weight="800" font-family="Arial, sans-serif">15</text>
    `,
    LIFETIME_500K: `
      <path d="M30 58 L36 36 L44 48 L48 32 L52 48 L60 36 L66 58 Z" fill="${accent}"/>
      <rect x="32" y="58" width="32" height="6" rx="1.5" fill="${WHITE}"/>
      <text x="48" y="78" text-anchor="middle" fill="${WHITE}" font-size="11" font-weight="800" font-family="Arial, sans-serif">500K</text>
    `,
  }
}

export function runningBadgeSvgMarkup(
  code: RunningBadgeCode,
  options?: { locked?: boolean; pixelSize?: boolean },
): string {
  const locked = options?.locked === true
  const accent = locked ? '#94A3B8' : runningBadgeDefinition(code).accent
  const inner = locked
    ? motifs(accent)[code].replaceAll(WHITE, '#E2E8F0').replaceAll(INK, '#0F172A')
    : motifs(accent)[code]
  const uid = `os-${code.toLowerCase()}${locked ? '-lock' : ''}`
  const size = options?.pixelSize ? 'width="384" height="400"' : 'width="100%" height="100%"'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 100" ${size}>${medal(inner, accent, uid, locked)}</svg>`
}
