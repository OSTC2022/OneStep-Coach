export type StravaConnectionRow = {
  id: string
  member_id: string
  strava_athlete_id: number
  access_token: string
  refresh_token: string
  expires_at: number
  connected_at: string
  updated_at: string
}

export type StravaConnectionPublic = {
  connected: boolean
  athleteId: number | null
  connectedAt: string | null
  configured: boolean
}

export type StravaTokenResponse = {
  token_type?: string
  expires_at: number
  expires_in?: number
  refresh_token: string
  access_token: string
  athlete?: { id?: number }
}

export type StravaActivity = {
  id?: number
  name?: string
  type?: string
  sport_type?: string
  distance?: number
  moving_time?: number
  elapsed_time?: number
  start_date?: string
  start_date_local?: string
  average_heartrate?: number
  trainer?: boolean
}

export type StravaWebhookEvent = {
  object_type?: string
  object_id?: number
  aspect_type?: string
  owner_id?: number
  subscription_id?: number
  event_time?: number
  updates?: Record<string, string>
}
