const PUBLIC_SITE_URL = 'https://onesteptc.com'

function bookingSiteUrl(siteUrl?: string): string {
  const configured = (siteUrl ?? process.env.NEXT_PUBLIC_SITE_URL)?.trim()
  if (configured) {
    const normalized = configured.replace(/\/$/, '')
    if (normalized.includes('vercel.app')) return PUBLIC_SITE_URL
    return normalized
  }
  if (process.env.NODE_ENV !== 'production') return 'http://localhost:3000'
  return PUBLIC_SITE_URL
}

export function bookingOfferPath(token: string): string {
  return `/book/${encodeURIComponent(token)}`
}

export function buildBookingOfferUrl(token: string, siteUrl?: string): string {
  return `${bookingSiteUrl(siteUrl)}${bookingOfferPath(token)}`
}
