'use server'

import { getWatchPartnerAvailability, type WatchPartnerAvailability } from '@/lib/watch-partners'

/** 시계 연동 모달에서 코로스·순토 파트너 승인(환경변수) 여부를 읽는다 — 읽기 전용 */
export async function getWatchPartnerAvailabilityAction(): Promise<WatchPartnerAvailability> {
  return getWatchPartnerAvailability()
}
