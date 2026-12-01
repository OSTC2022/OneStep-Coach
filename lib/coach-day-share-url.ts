import { getSiteUrl } from '@/lib/site-url'

export function coachDaySharePath(token: string): string {
  return `/coach-day/${encodeURIComponent(token)}`
}

export function buildCoachDayShareUrl(token: string, siteUrl?: string): string {
  const base = siteUrl ?? getSiteUrl()
  return `${base.replace(/\/$/, '')}${coachDaySharePath(token)}`
}
