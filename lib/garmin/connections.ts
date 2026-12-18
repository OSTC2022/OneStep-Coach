import 'server-only'

import type { GarminConnectionPublic, GarminConnectionRow } from '@/lib/garmin/types'
import { isGarminConfigured } from '@/lib/garmin/config'
import { createServiceRoleClient } from '@/lib/supabase/admin'

export function isMissingGarminTable(error: { code?: string; message?: string } | null) {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    Boolean(error?.message?.includes('garmin_connections'))
  )
}

export async function getGarminConnectionByMemberId(
  memberId: string,
): Promise<GarminConnectionRow | null> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('garmin_connections')
    .select('*')
    .eq('member_id', memberId)
    .maybeSingle()

  if (error) {
    if (isMissingGarminTable(error)) return null
    console.error('[garmin] getGarminConnectionByMemberId', error)
    return null
  }
  return (data as GarminConnectionRow | null) ?? null
}

export async function getGarminConnectionByGarminUserId(
  garminUserId: string,
): Promise<GarminConnectionRow | null> {
  const db = createServiceRoleClient()
  const { data, error } = await db
    .from('garmin_connections')
    .select('*')
    .eq('garmin_user_id', garminUserId)
    .maybeSingle()

  if (error) {
    if (isMissingGarminTable(error)) return null
    console.error('[garmin] getGarminConnectionByGarminUserId', error)
    return null
  }
  return (data as GarminConnectionRow | null) ?? null
}

export async function upsertGarminConnection(input: {
  memberId: string
  garminUserId: string
  accessToken: string
  refreshToken: string
  tokenExpiresAt: string
  refreshTokenExpiresAt: string | null
  permissions: string[]
}): Promise<GarminConnectionRow> {
  const db = createServiceRoleClient()
  const now = new Date().toISOString()
  const row = {
    member_id: input.memberId,
    garmin_user_id: input.garminUserId,
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
    token_expires_at: input.tokenExpiresAt,
    refresh_token_expires_at: input.refreshTokenExpiresAt,
    permissions: input.permissions,
    updated_at: now,
  }

  const { data, error } = await db
    .from('garmin_connections')
    .upsert(row, { onConflict: 'member_id' })
    .select('*')
    .single()

  if (error || !data) {
    throw new Error(error?.message || 'garmin_connections 저장 실패')
  }
  return data as GarminConnectionRow
}

export async function deleteGarminConnectionByMemberId(memberId: string): Promise<void> {
  const db = createServiceRoleClient()
  const { error } = await db.from('garmin_connections').delete().eq('member_id', memberId)
  if (error && !isMissingGarminTable(error)) {
    throw new Error(error.message)
  }
}

export async function deleteGarminConnectionByGarminUserId(
  garminUserId: string,
): Promise<void> {
  const db = createServiceRoleClient()
  const { error } = await db
    .from('garmin_connections')
    .delete()
    .eq('garmin_user_id', garminUserId)
  if (error && !isMissingGarminTable(error)) {
    throw new Error(error.message)
  }
}

export async function updateGarminPermissions(
  garminUserId: string,
  permissions: string[],
): Promise<void> {
  const db = createServiceRoleClient()
  const { error } = await db
    .from('garmin_connections')
    .update({
      permissions,
      updated_at: new Date().toISOString(),
    })
    .eq('garmin_user_id', garminUserId)

  if (error && !isMissingGarminTable(error)) {
    console.error('[garmin] updateGarminPermissions', error)
  }
}

export function toPublicGarminConnection(
  row: GarminConnectionRow | null,
): GarminConnectionPublic {
  return {
    connected: Boolean(row),
    garminUserId: row?.garmin_user_id ?? null,
    connectedAt: row?.connected_at ?? null,
    permissions: row?.permissions ?? [],
    configured: isGarminConfigured(),
  }
}
