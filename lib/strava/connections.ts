import 'server-only'

import type { StravaConnectionPublic, StravaConnectionRow } from '@/lib/strava/types'
import { isStravaConfigured } from '@/lib/strava/config'
import { createServiceRoleClient } from '@/lib/supabase/admin'

export function isMissingStravaTable(error: { code?: string; message?: string } | null) {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    Boolean(error?.message?.includes('strava_connections'))
  )
}

function asRow(data: Record<string, unknown> | null): StravaConnectionRow | null {
  if (!data) return null
  return {
    id: String(data.id),
    member_id: String(data.member_id),
    strava_athlete_id: Number(data.strava_athlete_id),
    access_token: String(data.access_token),
    refresh_token: String(data.refresh_token),
    expires_at: Number(data.expires_at),
    connected_at: String(data.connected_at),
    updated_at: String(data.updated_at),
  }
}

export async function getStravaConnectionByMemberId(
  memberId: string,
): Promise<StravaConnectionRow | null> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('strava_connections')
    .select('*')
    .eq('member_id', memberId)
    .maybeSingle()

  if (error) {
    if (isMissingStravaTable(error)) return null
    console.error('[strava] getStravaConnectionByMemberId', error)
    return null
  }
  return asRow((data as Record<string, unknown> | null) ?? null)
}

export async function getStravaConnectionByAthleteId(
  athleteId: number,
): Promise<StravaConnectionRow | null> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('strava_connections')
    .select('*')
    .eq('strava_athlete_id', athleteId)
    .maybeSingle()

  if (error) {
    if (isMissingStravaTable(error)) return null
    console.error('[strava] getStravaConnectionByAthleteId', error)
    return null
  }
  return asRow((data as Record<string, unknown> | null) ?? null)
}

export async function upsertStravaConnection(input: {
  memberId: string
  athleteId: number
  accessToken: string
  refreshToken: string
  expiresAt: number
}): Promise<StravaConnectionRow> {
  const existingAthlete = await getStravaConnectionByAthleteId(input.athleteId)
  if (existingAthlete && existingAthlete.member_id !== input.memberId) {
    throw new Error('이 Strava 계정은 다른 회원에 이미 연결되어 있습니다.')
  }

  const db = createServiceRoleClient()
  const now = new Date().toISOString()
  const row = {
    member_id: input.memberId,
    strava_athlete_id: input.athleteId,
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
    expires_at: input.expiresAt,
    updated_at: now,
  }

  const { data, error } = await db
    .from('strava_connections')
    .upsert(row, { onConflict: 'member_id' })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'strava_connections 저장 실패')
  }
  const saved = asRow(data as Record<string, unknown>)
  if (!saved) throw new Error('strava_connections 저장 실패')
  return saved
}

export async function updateStravaTokens(
  connectionId: string,
  input: { accessToken: string; refreshToken: string; expiresAt: number },
): Promise<StravaConnectionRow> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('strava_connections')
    .update({
      access_token: input.accessToken,
      refresh_token: input.refreshToken,
      expires_at: input.expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq('id', connectionId)
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'Strava 토큰 갱신 저장에 실패했습니다.')
  }
  const saved = asRow(data as Record<string, unknown>)
  if (!saved) throw new Error('Strava 토큰 갱신 저장에 실패했습니다.')
  return saved
}

export async function deleteStravaConnectionByMemberId(memberId: string): Promise<void> {
  const db = createServiceRoleClient()
  const { error } = await db.from('strava_connections').delete().eq('member_id', memberId)
  if (error && !isMissingStravaTable(error)) {
    throw new Error(error.message)
  }
}

export async function deleteStravaConnectionByAthleteId(athleteId: number): Promise<void> {
  const db = createServiceRoleClient()
  const { error } = await db
    .from('strava_connections')
    .delete()
    .eq('strava_athlete_id', athleteId)
  if (error && !isMissingStravaTable(error)) {
    throw new Error(error.message)
  }
}

export function toPublicStravaConnection(
  row: StravaConnectionRow | null,
): StravaConnectionPublic {
  return {
    connected: Boolean(row),
    athleteId: row?.strava_athlete_id ?? null,
    connectedAt: row?.connected_at ?? null,
    configured: isStravaConfigured(),
  }
}
