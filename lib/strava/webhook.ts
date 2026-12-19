import 'server-only'

import { fetchStravaActivity } from '@/lib/strava/client'
import {
  deleteStravaConnectionByAthleteId,
  getStravaConnectionByAthleteId,
} from '@/lib/strava/connections'
import { getValidStravaAccessToken } from '@/lib/strava/tokens'
import { applyStravaRunToMileage } from '@/lib/strava/apply-mileage'
import type { StravaWebhookEvent } from '@/lib/strava/types'

export async function processStravaWebhookEvent(event: StravaWebhookEvent): Promise<void> {
  const objectType = String(event.object_type ?? '')
  const aspectType = String(event.aspect_type ?? '')
  const ownerId = Number(event.owner_id)

  if (objectType === 'athlete' && event.updates?.authorized === 'false' && Number.isFinite(ownerId)) {
    await deleteStravaConnectionByAthleteId(ownerId)
    return
  }

  if (objectType !== 'activity' || aspectType !== 'create') return

  const activityId = Number(event.object_id)
  if (!Number.isFinite(ownerId) || !Number.isFinite(activityId)) return

  const connection = await getStravaConnectionByAthleteId(ownerId)
  if (!connection) {
    console.warn('[strava] webhook activity for unknown athlete', ownerId)
    return
  }

  const { accessToken } = await getValidStravaAccessToken(connection)
  const activity = await fetchStravaActivity(accessToken, activityId)
  const mileage = await applyStravaRunToMileage({
    memberId: connection.member_id,
    activity,
  })

  if (!mileage.ok && !mileage.skipped) {
    console.error('[strava] mileage apply failed', activityId, mileage.error)
  } else if (mileage.ok && mileage.mileageKm > 0) {
    console.info('[strava] mileage applied', {
      memberId: connection.member_id,
      activityId,
      mileageKm: mileage.mileageKm,
    })
  }
}
