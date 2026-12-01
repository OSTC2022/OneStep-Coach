import { getSiteUrl } from '@/lib/site-url'

export function bookingOfferPath(token: string): string {
  return `/book/${encodeURIComponent(token)}`
}

export function buildBookingOfferUrl(token: string, siteUrl?: string): string {
  const base = siteUrl ?? getSiteUrl()
  return `${base.replace(/\/$/, '')}${bookingOfferPath(token)}`
}
