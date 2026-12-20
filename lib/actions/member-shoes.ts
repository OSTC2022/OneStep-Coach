'use server'

import { revalidatePath } from 'next/cache'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getRunningPortalMemberForCurrentUser } from '@/lib/actions/staff-running-portal-member'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
import {
  isMissingShoeSchema,
  shoeWear,
  type MemberShoe,
  type MemberShoeLog,
  type MemberShoeView,
} from '@/lib/member-shoes/mileage'

export type MemberShoeBoard = {
  tableReady: boolean
  shoes: MemberShoeView[]
  logs: MemberShoeLog[]
}

const EMPTY_BOARD: MemberShoeBoard = { tableReady: false, shoes: [], logs: [] }

function revalidateShoePaths() {
  revalidatePath('/dashboard/my')
  revalidatePath('/dashboard/running-portal')
  revalidatePath('/dashboard/running-portal/league')
}

async function resolveOwnMemberId(): Promise<string | null> {
  const member = await getMemberForCurrentUser()
  if (member?.id) return member.id
  const portal = await getRunningPortalMemberForCurrentUser().catch(() => null)
  return portal?.id ?? null
}

async function resolveShoeMemberId(
  memberId?: string | null,
): Promise<{ ok: true; memberId: string; canWrite: boolean } | { ok: false; error: string }> {
  const ownId = await resolveOwnMemberId()
  const targetId = memberId?.trim() || ownId
  if (!targetId) return { ok: false, error: '로그인이 필요합니다.' }

  if (ownId && ownId === targetId) {
    return { ok: true, memberId: targetId, canWrite: true }
  }

  const profile = await getDashboardProfile()
  const role = String(profile?.role ?? '')
  const staff = role === 'admin' || role === 'instructor' || role === 'coach'
  if (!staff) return { ok: false, error: '러닝화를 확인할 권한이 없습니다.' }
  return { ok: true, memberId: targetId, canWrite: true }
}

function mapShoe(row: Record<string, unknown>): MemberShoe {
  return {
    id: String(row.id),
    member_id: String(row.member_id),
    name: String(row.name ?? ''),
    brand: row.brand ? String(row.brand) : null,
    target_km: Number(row.target_km ?? 600),
    initial_km: Number(row.initial_km ?? 0),
    is_default: Boolean(row.is_default),
    is_retired: Boolean(row.is_retired),
    created_at: String(row.created_at ?? ''),
  }
}

function roundKm(value: number): number {
  return Math.round(value * 100) / 100
}

async function loadBoard(memberId: string): Promise<MemberShoeBoard> {
  const supabase = createServiceRoleClient()
  const { data: shoeRows, error: shoeError } = await supabase
    .from('member_shoes')
    .select('id, member_id, name, brand, target_km, initial_km, is_default, is_retired, created_at')
    .eq('member_id', memberId)
    .order('is_retired', { ascending: true })
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false })

  if (shoeError) {
    if (isMissingShoeSchema(shoeError)) return EMPTY_BOARD
    console.error('loadBoard.shoes', shoeError)
    return EMPTY_BOARD
  }

  const { data: logRows, error: logError } = await supabase
    .from('running_league_mileage_logs')
    .select('id, logged_at, distance_km, shoe_id, notes, source, duration')
    .eq('member_id', memberId)
    .order('logged_at', { ascending: false })
    .order('created_at', { ascending: false })

  if (logError) {
    if (isMissingShoeSchema(logError)) return EMPTY_BOARD
    console.error('loadBoard.logs', logError)
    return { tableReady: true, shoes: [], logs: [] }
  }

  const loggedByShoe = new Map<string, number>()
  const logs: MemberShoeLog[] = []

  for (const row of logRows ?? []) {
    const notes = String(row.notes ?? '')
    if (notes.trim() === OFFLINE_CLASS_ATTENDANCE_NOTE) continue
    const shoeId = row.shoe_id ? String(row.shoe_id) : null
    const distance = Number(row.distance_km ?? 0)
    if (shoeId && Number.isFinite(distance)) {
      loggedByShoe.set(shoeId, (loggedByShoe.get(shoeId) ?? 0) + distance)
    }
    logs.push({
      id: String(row.id),
      logged_at: String(row.logged_at),
      distance_km: distance,
      shoe_id: shoeId,
      notes,
      source: String(row.source ?? 'manual'),
      duration: row.duration ? String(row.duration) : null,
    })
  }

  const shoes = (shoeRows ?? []).map((row) => {
    const shoe = mapShoe(row as Record<string, unknown>)
    const loggedKm = roundKm(loggedByShoe.get(shoe.id) ?? 0)
    const totalKm = roundKm(shoe.initial_km + loggedKm)
    return {
      ...shoe,
      logged_km: loggedKm,
      total_km: totalKm,
      wear: shoeWear(totalKm, shoe.target_km),
    }
  })

  return { tableReady: true, shoes, logs }
}

export async function getMemberShoeBoard(memberId?: string | null): Promise<MemberShoeBoard | null> {
  const resolved = await resolveShoeMemberId(memberId)
  if (!resolved.ok) return null
  try {
    return await loadBoard(resolved.memberId)
  } catch (error) {
    console.error('getMemberShoeBoard', error)
    return EMPTY_BOARD
  }
}

function parseKm(value: unknown, fallback: number): number | null {
  if (value == null || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return null
  return roundKm(parsed)
}

export async function createMemberShoe(input: {
  memberId?: string | null
  name: string
  brand?: string | null
  targetKm?: number | string | null
  initialKm?: number | string | null
  isDefault?: boolean
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved
  if (!resolved.canWrite) return { ok: false, error: '러닝화를 등록할 권한이 없습니다.' }

  const name = input.name.trim()
  if (!name) return { ok: false, error: '러닝화 이름을 입력해 주세요.' }

  const targetKm = parseKm(input.targetKm, 600)
  const initialKm = parseKm(input.initialKm, 0)
  if (targetKm == null || targetKm <= 0) return { ok: false, error: '목표 수명은 0보다 커야 합니다.' }
  if (initialKm == null || initialKm < 0) return { ok: false, error: '초기 누적 거리는 0 이상이어야 합니다.' }

  const supabase = createServiceRoleClient()
  const existing = await loadBoard(resolved.memberId)
  if (!existing.tableReady) {
    return { ok: false, error: '러닝화 테이블이 없습니다. supabase/add-member-shoes.sql 을 실행해 주세요.' }
  }

  const makeDefault = Boolean(input.isDefault) || existing.shoes.every((shoe) => shoe.is_retired)
  const { error } = await supabase.from('member_shoes').insert({
    member_id: resolved.memberId,
    name,
    brand: input.brand?.trim() || null,
    target_km: targetKm,
    initial_km: initialKm,
    is_default: makeDefault,
    is_retired: false,
  })

  if (error) {
    if (isMissingShoeSchema(error)) {
      return { ok: false, error: '러닝화 테이블이 없습니다. supabase/add-member-shoes.sql 을 실행해 주세요.' }
    }
    return { ok: false, error: error.message }
  }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}

async function promoteDefaultShoe(
  supabase: ReturnType<typeof createServiceRoleClient>,
  memberId: string,
  exceptShoeId?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let query = supabase
    .from('member_shoes')
    .select('id')
    .eq('member_id', memberId)
    .eq('is_retired', false)
    .order('created_at', { ascending: false })
    .limit(1)

  if (exceptShoeId) query = query.neq('id', exceptShoeId)

  const { data, error } = await query.maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!data?.id) return { ok: true }

  const { error: updateError } = await supabase
    .from('member_shoes')
    .update({ is_default: true, is_retired: false })
    .eq('id', data.id)
    .eq('member_id', memberId)

  if (updateError) return { ok: false, error: updateError.message }
  return { ok: true }
}

export async function updateMemberShoe(input: {
  memberId?: string | null
  shoeId: string
  name: string
  brand?: string | null
  targetKm?: number | string | null
  initialKm?: number | string | null
  isDefault?: boolean
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved

  const name = input.name.trim()
  if (!name) return { ok: false, error: '러닝화 이름을 입력해 주세요.' }
  const targetKm = parseKm(input.targetKm, 600)
  const initialKm = parseKm(input.initialKm, 0)
  if (targetKm == null || targetKm <= 0) return { ok: false, error: '목표 수명은 0보다 커야 합니다.' }
  if (initialKm == null || initialKm < 0) return { ok: false, error: '초기 누적 거리는 0 이상이어야 합니다.' }

  const supabase = createServiceRoleClient()
  const { data: current, error: currentError } = await supabase
    .from('member_shoes')
    .select('id, is_default, is_retired')
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .maybeSingle()

  if (currentError) return { ok: false, error: currentError.message }
  if (!current) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }

  const patch: Record<string, string | number | boolean | null> = {
    name,
    brand: input.brand?.trim() || null,
    target_km: targetKm,
    initial_km: initialKm,
  }

  if (input.isDefault === true) {
    patch.is_retired = false
    patch.is_default = true
  } else if (input.isDefault === false && current.is_default) {
    patch.is_default = false
  }

  const { data, error } = await supabase
    .from('member_shoes')
    .update(patch)
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }

  if (input.isDefault === false && current.is_default) {
    const promoted = await promoteDefaultShoe(supabase, resolved.memberId, input.shoeId)
    if (!promoted.ok) return promoted
  }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}

export async function setDefaultMemberShoe(input: {
  memberId?: string | null
  shoeId: string
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved

  const supabase = createServiceRoleClient()
  const { data: shoe, error: shoeError } = await supabase
    .from('member_shoes')
    .select('id, is_retired')
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .maybeSingle()

  if (shoeError) return { ok: false, error: shoeError.message }
  if (!shoe) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }
  if (shoe.is_retired) return { ok: false, error: '은퇴한 러닝화는 기본 신발로 지정할 수 없습니다.' }

  const { error: clearError } = await supabase
    .from('member_shoes')
    .update({ is_default: false })
    .eq('member_id', resolved.memberId)
    .eq('is_default', true)
    .neq('id', input.shoeId)

  if (clearError) return { ok: false, error: clearError.message }

  const { error } = await supabase
    .from('member_shoes')
    .update({ is_default: true, is_retired: false })
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)

  if (error) return { ok: false, error: error.message }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}

export async function retireMemberShoe(input: {
  memberId?: string | null
  shoeId: string
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved

  const supabase = createServiceRoleClient()
  const { data, error } = await supabase
    .from('member_shoes')
    .update({ is_retired: true, is_default: false })
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}

export async function restoreMemberShoe(input: {
  memberId?: string | null
  shoeId: string
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved

  const supabase = createServiceRoleClient()
  const { data: shoe, error: shoeError } = await supabase
    .from('member_shoes')
    .select('id, is_retired')
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .maybeSingle()

  if (shoeError) return { ok: false, error: shoeError.message }
  if (!shoe) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }
  if (!shoe.is_retired) {
    return { ok: true, board: await loadBoard(resolved.memberId) }
  }

  const { count, error: countError } = await supabase
    .from('member_shoes')
    .select('id', { count: 'exact', head: true })
    .eq('member_id', resolved.memberId)
    .eq('is_retired', false)

  if (countError) return { ok: false, error: countError.message }

  const makeDefault = (count ?? 0) === 0
  const { data, error } = await supabase
    .from('member_shoes')
    .update({ is_retired: false, is_default: makeDefault })
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .select('id')
    .maybeSingle()

  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }

  if (!makeDefault) {
    const { data: currentDefault, error: defaultError } = await supabase
      .from('member_shoes')
      .select('id')
      .eq('member_id', resolved.memberId)
      .eq('is_default', true)
      .eq('is_retired', false)
      .maybeSingle()
    if (defaultError) return { ok: false, error: defaultError.message }
    if (!currentDefault) {
      const promoted = await promoteDefaultShoe(supabase, resolved.memberId)
      if (!promoted.ok) return promoted
    }
  }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}

export async function deleteMemberShoe(input: {
  memberId?: string | null
  shoeId: string
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved

  const supabase = createServiceRoleClient()
  const { data: shoe, error: shoeError } = await supabase
    .from('member_shoes')
    .select('id, is_default, is_retired')
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)
    .maybeSingle()

  if (shoeError) return { ok: false, error: shoeError.message }
  if (!shoe) return { ok: false, error: '러닝화를 찾을 수 없습니다.' }

  const { error: unlinkError } = await supabase
    .from('running_league_mileage_logs')
    .update({ shoe_id: null, updated_at: new Date().toISOString() })
    .eq('member_id', resolved.memberId)
    .eq('shoe_id', input.shoeId)

  if (unlinkError) {
    if (isMissingShoeSchema(unlinkError)) {
      return { ok: false, error: '러닝화 컬럼이 없습니다. supabase/add-member-shoes.sql 을 실행해 주세요.' }
    }
    return { ok: false, error: unlinkError.message }
  }

  const { error } = await supabase
    .from('member_shoes')
    .delete()
    .eq('id', input.shoeId)
    .eq('member_id', resolved.memberId)

  if (error) return { ok: false, error: error.message }

  if (shoe.is_default && !shoe.is_retired) {
    const promoted = await promoteDefaultShoe(supabase, resolved.memberId)
    if (!promoted.ok) return promoted
  }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}

async function assertOwnedShoe(
  supabase: ReturnType<typeof createServiceRoleClient>,
  memberId: string,
  shoeId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!shoeId) return { ok: true }
  const { data, error } = await supabase
    .from('member_shoes')
    .select('id')
    .eq('id', shoeId)
    .eq('member_id', memberId)
    .maybeSingle()
  if (error) return { ok: false, error: error.message }
  if (!data) return { ok: false, error: '선택한 러닝화를 찾을 수 없습니다.' }
  return { ok: true }
}

export async function reassignMileageLogShoes(input: {
  memberId?: string | null
  logIds: string[]
  shoeId: string | null
}): Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }> {
  const resolved = await resolveShoeMemberId(input.memberId)
  if (!resolved.ok) return resolved

  const logIds = [...new Set(input.logIds.map((id) => id.trim()).filter(Boolean))]
  if (logIds.length === 0) return { ok: false, error: '변경할 기록을 선택해 주세요.' }

  const supabase = createServiceRoleClient()
  const owned = await assertOwnedShoe(supabase, resolved.memberId, input.shoeId)
  if (!owned.ok) return owned

  const { data: logs, error: logError } = await supabase
    .from('running_league_mileage_logs')
    .select('id, member_id, notes')
    .in('id', logIds)

  if (logError) {
    if (isMissingShoeSchema(logError)) {
      return { ok: false, error: '러닝화 컬럼이 없습니다. supabase/add-member-shoes.sql 을 실행해 주세요.' }
    }
    return { ok: false, error: logError.message }
  }

  const ownedIds = (logs ?? [])
    .filter(
      (row) =>
        String(row.member_id) === resolved.memberId &&
        String(row.notes ?? '').trim() !== OFFLINE_CLASS_ATTENDANCE_NOTE,
    )
    .map((row) => String(row.id))

  if (ownedIds.length === 0) return { ok: false, error: '변경할 기록을 찾을 수 없습니다.' }

  const { error } = await supabase
    .from('running_league_mileage_logs')
    .update({ shoe_id: input.shoeId, updated_at: new Date().toISOString() })
    .in('id', ownedIds)
    .eq('member_id', resolved.memberId)

  if (error) return { ok: false, error: error.message }

  revalidateShoePaths()
  return { ok: true, board: await loadBoard(resolved.memberId) }
}
