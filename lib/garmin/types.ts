export type GarminTokenResponse = {
  access_token: string
  refresh_token: string
  expires_in: number
  refresh_token_expires_in?: number
  token_type?: string
  scope?: string
  jti?: string
}

export type GarminConnectionRow = {
  id: string
  member_id: string
  garmin_user_id: string
  access_token: string
  refresh_token: string
  token_expires_at: string
  refresh_token_expires_at: string | null
  permissions: string[]
  connected_at: string
  updated_at: string
}

export type GarminConnectionPublic = {
  connected: boolean
  garminUserId: string | null
  connectedAt: string | null
  permissions: string[]
  configured: boolean
}

/** Garmin Activity API push payload (subset) */
export type GarminWebhookActivity = {
  userId?: string
  userAccessToken?: string
  summaryId?: string
  activityId?: string | number
  activityType?: string
  activityName?: string
  startTimeInSeconds?: number
  startTimeOffsetInSeconds?: number
  durationInSeconds?: number
  distanceInMeters?: number
  averagePaceInMinutesPerKilometer?: number
  averageHeartRateInBeatsPerMinute?: number
  maxHeartRateInBeatsPerMinute?: number
  activeKilocalories?: number
  averageSpeedInMetersPerSecond?: number
  averageRunCadenceInStepsPerMinute?: number
  vO2Max?: number
  vo2Max?: number
  deviceName?: string
  summary?: Record<string, unknown>
  [key: string]: unknown
}

export type GarminWebhookBody = {
  activities?: GarminWebhookActivity[]
  manuallyUpdatedActivities?: GarminWebhookActivity[]
  activityDetails?: GarminWebhookActivity[]
  deregistrations?: Array<{ userId?: string; userAccessToken?: string }>
  userPermissionsChange?: Array<{
    userId?: string
    userAccessToken?: string
    permissions?: string[] | string
  }>
  [key: string]: unknown
}
