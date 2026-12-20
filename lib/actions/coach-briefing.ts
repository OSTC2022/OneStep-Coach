'use server'

import { revalidatePath } from 'next/cache'
import { getDashboardProfile } from '@/lib/auth/dashboard-user'
import { getKstDateKey, shiftDateKey } from '@/lib/date'
import { buildMemberPortalSessionStatus } from '@/lib/member-portal-session-status'
import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
import { loadUnmatchedGarminMileageLogs } from '@/lib/garmin/mileage-merge'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import type { Member, SessionPackage } from '@/lib/types'

export type CoachBriefing = {
  memberId: string
  memberName: string
  weekKm: number
  weekRuns: number
  latestDate: string | null
  latestKm: number | null
  latestPace: string | null
  sessionLabel: string
  note: string
}

async function requireStaff() {
  const profile = await getDashboardProfile()
  if (!profile || (profile.role !== 'admin' && profile.role !== 'instructor' && profile.role !== 'coach')) {
    return null
  }
  return profile
}

function isRunLog(notes: string | null, km: number): boolean {
  if ((notes ?? '').trim() === OFFLINE_CLASS_ATTENDANCE_NOTE) return false
  return Number.isFinite(km) && km > 0
}

function parseDurationSeconds(raw: string | null | undefined): number | null {
  const value = (raw ?? '').trim()
  if (!value) return null
  const parts = value.split(':').map((part) => Number(part))
  if (parts.some((part) => !Number.isFinite(part))) return null
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return null
}

function resolvePace(
  pace: string | null | undefined,
  duration: string | null | undefined,
  km: number,
): string | null {
  const stored = (pace ?? '').trim()
  if (stored) return stored
  const seconds = parseDurationSeconds(duration)
  if (!seconds || !Number.isFinite(km) || km <= 0) return null
  const secPerKm = Math.round(seconds / km)
  const minutes = Math.floor(secPerKm / 60)
  const rest = secPerKm % 60
  return `${minutes}'${String(rest).padStart(2, '0')}"/km`
}

function sessionLabel(member: Member, packages: SessionPackage[]): string {
  const status = buildMemberPortalSessionStatus(member, packages)
  if (status.kind === 'monthly') {
    const expiry = status.expiresAt ? ` · 만료 ${status.expiresAt}` : ''
    return `${status.planLabel} · ${status.remainingPeriodLabel}${expiry}`
  }
  const expiry = packages.find((pkg) => pkg.expires_at)?.expires_at
  return expiry
    ? `잔여 ${status.remainingSessions}회 · 만료 ${expiry}`
    : `잔여 ${status.remainingSessions}회`
}

export async function getCoachBriefing(memberId: string): Promise<CoachBriefing | null> {
  if (!memberId || !(await requireStaff())) return null
  const db = createServiceRoleClient()
  const today = getKstDateKey()
  const weekStart = shiftDateKey(today, -6)

  const [memberRes, logsRes, packagesRes] = await Promise.all([
    db
      .from('members')
      .select('id, name, memo, injury_history, remaining_sessions')
      .eq('id', memberId)
      .maybeSingle(),
    db
      .from('running_league_mileage_logs')
      .select('distance_km, logged_at, pace, duration, notes, created_at')
      .eq('member_id', memberId)
      .gte('logged_at', weekStart)
      .lte('logged_at', today)
      .order('logged_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(200),
    db
      .from('session_packages')
      .select('*')
      .eq('member_id', memberId)
      .eq('is_active', true),
  ])

  if (!memberRes.data) return null

  const latestRes = await db
    .from('running_league_mileage_logs')
    .select('distance_km, logged_at, pace, duration, notes, created_at')
    .eq('member_id', memberId)
    .lte('logged_at', today)
    .order('logged_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(40)

  const storedWeekLogs = logsRes.data ?? []
  const garminWeekLogs = await loadUnmatchedGarminMileageLogs(db, {
    memberIds: [memberId],
    start: weekStart,
    end: today,
    existingLogs: storedWeekLogs.map((row) => ({
      member_id: memberId,
      notes: row.notes ? String(row.notes) : null,
      logged_at: row.logged_at ? String(row.logged_at) : null,
    })),
  })
  const weekLogs = [...storedWeekLogs, ...garminWeekLogs].filter((row) =>
    isRunLog(row.notes ? String(row.notes) : null, Number(row.distance_km ?? 0)),
  )
  const weekKm = Math.round(weekLogs.reduce((sum, row) => sum + Number(row.distance_km ?? 0), 0) * 10) / 10
  const latest = (latestRes.data ?? []).find((row) =>
    isRunLog(row.notes ? String(row.notes) : null, Number(row.distance_km ?? 0)),
  )

  const member = {
    id: String(memberRes.data.id),
    name: String(memberRes.data.name ?? '회원'),
    remaining_sessions: Number(memberRes.data.remaining_sessions ?? 0),
  } as Member

  const note =
    String(memberRes.data.memo ?? '').trim() || String(memberRes.data.injury_history ?? '').trim()

  return {
    memberId,
    memberName: member.name,
    weekKm,
    weekRuns: weekLogs.length,
    latestDate: latest ? String(latest.logged_at ?? '').slice(0, 10) : null,
    latestKm: latest ? Number(latest.distance_km ?? 0) : null,
    latestPace: latest ? resolvePace(latest.pace, latest.duration, Number(latest.distance_km ?? 0)) : null,
    sessionLabel: sessionLabel(member, (packagesRes.data ?? []) as SessionPackage[]),
    note,
  }
}

export async function saveCoachBriefingNote(
  memberId: string,
  note: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!memberId || !(await requireStaff())) {
    return { ok: false, message: '메모를 저장할 권한이 없습니다.' }
  }
  const db = createServiceRoleClient()
  const { error } = await db
    .from('members')
    .update({ memo: note.trim() || null })
    .eq('id', memberId)
  if (error) return { ok: false, message: '메모를 저장하지 못했습니다.' }
  revalidatePath('/dashboard/lesson-status')
  revalidatePath('/dashboard/calendar')
  return { ok: true }
}
