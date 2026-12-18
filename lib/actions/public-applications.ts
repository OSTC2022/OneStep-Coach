'use server'

import { createClient } from '@/lib/supabase/server'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import {
  parseApplicationProgram,
  type ApplicationStatus,
  type PublicApplication,
} from '@/lib/public-applications'
import { extractPhoneDigits, formatKoreanPhoneInput } from '@/lib/phone-format'

export type PublicApplicationInput = {
  programType: string
  name: string
  phone: string
  birthYearOrAge: string
  gender: string
  runningExperience: string
  recentRecord: string
  injuryHistory: string
  preferredTime: string
  agreedPrivacy: boolean
  agreedWaiver: boolean
}

function missingTable(message: string | undefined) {
  const text = message ?? ''
  return (
    text.includes('public_applications') ||
    text.includes('schema cache') ||
    text.includes('does not exist')
  )
}

export async function submitPublicApplication(
  input: PublicApplicationInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const program = parseApplicationProgram(input.programType)
  const name = input.name.trim()
  const phoneDigits = extractPhoneDigits(input.phone)

  if (!program) return { ok: false, error: '신청 프로그램을 선택해 주세요.' }
  if (program === 'marathon_full') {
    return { ok: false, error: '마라톤 풀코스 대비반 신청은 잠시 받지 않습니다. 체험 수업 신청서를 이용해 주세요.' }
  }
  if (!name || name.length > 40) return { ok: false, error: '이름을 확인해 주세요.' }
  if (phoneDigits.length < 10) return { ok: false, error: '연락처를 확인해 주세요.' }
  if (!input.agreedPrivacy || !input.agreedWaiver) {
    return { ok: false, error: '필수 동의 항목을 모두 체크해 주세요.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('public_applications').insert({
    program_type: program,
    name,
    phone: formatKoreanPhoneInput(phoneDigits),
    birth_year_or_age: input.birthYearOrAge.trim() || null,
    gender: input.gender.trim() || null,
    running_experience: input.runningExperience.trim() || null,
    recent_record: input.recentRecord.trim().slice(0, 80) || null,
    injury_history: input.injuryHistory.trim().slice(0, 500) || null,
    preferred_time: input.preferredTime.trim().slice(0, 80) || null,
    agreed_privacy: true,
    agreed_waiver: true,
    status: 'new',
    admin_memo: null,
  })

  if (error) {
    if (missingTable(error.message)) {
      return { ok: false, error: '신청 접수가 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.' }
    }
    return { ok: false, error: '신청을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
  }

  return { ok: true }
}

async function requireAdmin() {
  const profile = await requireDashboardProfile()
  if (profile.role !== 'admin') {
    throw new Error('관리자만 확인할 수 있습니다.')
  }
}

export async function listPublicApplications(): Promise<{
  rows: PublicApplication[]
  tableReady: boolean
  newCount: number
}> {
  await requireAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('public_applications')
    .select(
      'id, program_type, name, phone, birth_year_or_age, gender, running_experience, recent_record, injury_history, preferred_time, agreed_privacy, agreed_waiver, status, admin_memo, created_at',
    )
    .order('created_at', { ascending: false })
    .limit(300)

  if (error) {
    if (!missingTable(error.message)) {
      console.error('listPublicApplications', error.message)
    }
    return { rows: [], tableReady: !missingTable(error.message), newCount: 0 }
  }

  const rows = (data ?? []) as PublicApplication[]
  return {
    rows,
    tableReady: true,
    newCount: rows.filter((row) => row.status === 'new').length,
  }
}

export async function countNewPublicApplications(): Promise<number> {
  const profile = await requireDashboardProfile().catch(() => null)
  if (!profile || profile.role !== 'admin') return 0
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('public_applications')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'new')

  if (error) {
    if (!missingTable(error.message)) console.error('countNewPublicApplications', error.message)
    return 0
  }
  return count ?? 0
}

export async function updatePublicApplication(input: {
  id: string
  status?: ApplicationStatus
  adminMemo?: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin()
  const patch: { status?: ApplicationStatus; admin_memo?: string | null } = {}
  if (input.status) patch.status = input.status
  if (input.adminMemo !== undefined) patch.admin_memo = input.adminMemo.trim() || null

  const supabase = await createClient()
  const { error } = await supabase.from('public_applications').update(patch).eq('id', input.id)
  if (error) {
    console.error('updatePublicApplication', error.message)
    return { ok: false, error: '신청 정보를 저장하지 못했습니다.' }
  }
  return { ok: true }
}

export async function getPublicApplicationForEnroll(id: string): Promise<PublicApplication | null> {
  await requireAdmin()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('public_applications')
    .select(
      'id, program_type, name, phone, birth_year_or_age, gender, running_experience, recent_record, injury_history, preferred_time, agreed_privacy, agreed_waiver, status, admin_memo, created_at',
    )
    .eq('id', id)
    .maybeSingle()

  if (error || !data) return null
  return data as PublicApplication
}

export async function markPublicApplicationEnrolled(id: string): Promise<void> {
  await requireAdmin()
  const supabase = await createClient()
  const { error } = await supabase
    .from('public_applications')
    .update({ status: 'enrolled' })
    .eq('id', id)
  if (error) console.error('markPublicApplicationEnrolled', error.message)
}
