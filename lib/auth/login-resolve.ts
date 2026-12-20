import 'server-only'

import { isInternalAuthEmail } from '@/lib/auth-email'
import { createServiceRoleClient } from '@/lib/supabase/admin'

const NO_REGISTERED_EMAIL =
  '등록된 이메일이 없습니다. 센터에 임시 비밀번호 발급을 요청해주세요.'

type MemberLookupRow = {
  id: string
  name: string | null
  invite_email: string | null
  auth_user_id: string | null
  user_id: string | null
}

function isDeliverableEmail(email: string | null | undefined): boolean {
  const normalized = email?.trim().toLowerCase() ?? ''
  if (!normalized || !normalized.includes('@')) return false
  if (isInternalAuthEmail(normalized) || normalized.endsWith('.local')) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)
}

/** 로그인 입력(이메일·로그인 ID·이름) → Supabase Auth 이메일 */
export async function resolveLoginAuthEmail(
  loginInput: string,
): Promise<{ email: string; error?: string }> {
  const trimmed = loginInput.trim()
  if (!trimmed) {
    return { email: '', error: '이메일 또는 로그인 ID를 입력해주세요.' }
  }

  const normalized = trimmed.toLowerCase()
  if (trimmed.includes('@')) {
    return { email: normalized }
  }

  try {
    const admin = createServiceRoleClient()

    const { data: byEmail } = await admin
      .from('profiles')
      .select('email')
      .eq('email', normalized)
      .maybeSingle()

    if (byEmail?.email) {
      return { email: byEmail.email.toLowerCase() }
    }

    const { data: byName } = await admin
      .from('profiles')
      .select('email, full_name')
      .eq('full_name', trimmed)

    const nameMatches = (byName ?? []).filter((row) => row.email)
    if (nameMatches.length === 1) {
      return { email: nameMatches[0].email!.toLowerCase() }
    }
    if (nameMatches.length > 1) {
      return {
        email: normalized,
        error:
          '같은 이름의 계정이 여러 개입니다. 발급된 로그인 ID(이메일)로 로그인해주세요.',
      }
    }

    const { data: byPrefix } = await admin
      .from('profiles')
      .select('email')
      .ilike('email', `${normalized}@%`)

    const prefixMatches = (byPrefix ?? []).filter((row) => row.email)
    if (prefixMatches.length === 1) {
      return { email: prefixMatches[0].email!.toLowerCase() }
    }
    if (prefixMatches.length > 1) {
      return {
        email: normalized,
        error:
          '입력하신 ID와 일치하는 계정이 여러 개입니다. 전체 이메일 주소로 로그인해주세요.',
      }
    }
  } catch {
    /* service role 없으면 입력값 그대로 시도 */
  }

  return { email: normalized }
}

async function lookupMembers(
  admin: ReturnType<typeof createServiceRoleClient>,
  loginInput: string,
  profileId?: string | null,
): Promise<{ members: MemberLookupRow[]; error?: string }> {
  const trimmed = loginInput.trim()
  const normalized = trimmed.toLowerCase()
  const found = new Map<string, MemberLookupRow>()

  const addRows = (rows: MemberLookupRow[] | null) => {
    for (const row of rows ?? []) {
      if (row?.id) found.set(row.id, row)
    }
  }

  if (profileId) {
    const { data } = await admin
      .from('members')
      .select('id, name, invite_email, auth_user_id, user_id')
      .or(`auth_user_id.eq.${profileId},user_id.eq.${profileId}`)
    addRows((data ?? []) as MemberLookupRow[])
  }

  if (normalized.includes('@')) {
    const { data } = await admin
      .from('members')
      .select('id, name, invite_email, auth_user_id, user_id')
      .ilike('invite_email', normalized)
    addRows((data ?? []) as MemberLookupRow[])
  } else {
    const { data: byPrefix } = await admin
      .from('members')
      .select('id, name, invite_email, auth_user_id, user_id')
      .ilike('invite_email', `${normalized}@%`)
    addRows((byPrefix ?? []) as MemberLookupRow[])

    const { data: byName } = await admin
      .from('members')
      .select('id, name, invite_email, auth_user_id, user_id')
      .eq('name', trimmed)
    const nameRows = (byName ?? []) as MemberLookupRow[]
    if (nameRows.length > 1 && found.size === 0) {
      return {
        members: [],
        error:
          '같은 이름의 계정이 여러 개입니다. 발급된 로그인 ID(이메일)로 로그인해주세요.',
      }
    }
    addRows(nameRows)
  }

  return { members: [...found.values()] }
}

async function authEmailForMember(
  admin: ReturnType<typeof createServiceRoleClient>,
  member: MemberLookupRow,
): Promise<string | null> {
  const linkedId = member.auth_user_id ?? member.user_id
  if (!linkedId) return null
  const { data } = await admin.auth.admin.getUserById(linkedId)
  return data.user?.email?.trim().toLowerCase() ?? null
}

/** 비밀번호 찾기 — 로그인 ID로도 실제 수신 가능한 이메일을 찾는다. */
export async function resolvePasswordResetEmail(
  loginInput: string,
): Promise<{ email: string; authEmail: string; error?: string }> {
  const resolved = await resolveLoginAuthEmail(loginInput)
  if (resolved.error) {
    return { email: '', authEmail: '', error: resolved.error }
  }

  let authEmail = resolved.email.includes('@') ? resolved.email.toLowerCase() : ''
  const deliverable = new Set<string>()
  if (isDeliverableEmail(authEmail)) deliverable.add(authEmail)

  try {
    const admin = createServiceRoleClient()
    let profileId: string | null = null

    if (authEmail) {
      const { data: profile } = await admin
        .from('profiles')
        .select('id, email')
        .eq('email', authEmail)
        .maybeSingle()
      profileId = profile?.id ?? null
      if (profile?.email && isDeliverableEmail(profile.email)) {
        deliverable.add(profile.email.trim().toLowerCase())
      }
    }

    const memberLookup = await lookupMembers(admin, loginInput, profileId)
    if (memberLookup.error) {
      return { email: '', authEmail: '', error: memberLookup.error }
    }

    if (memberLookup.members.length > 1 && !profileId) {
      const emails = new Set(
        memberLookup.members
          .map((member) => member.invite_email?.trim().toLowerCase())
          .filter((email): email is string => Boolean(email)),
      )
      if (emails.size > 1) {
        return {
          email: '',
          authEmail: '',
          error:
            '입력하신 ID와 일치하는 계정이 여러 개입니다. 전체 이메일 주소로 로그인해주세요.',
        }
      }
    }

    for (const member of memberLookup.members) {
      const inviteEmail = member.invite_email?.trim().toLowerCase()
      if (inviteEmail && isDeliverableEmail(inviteEmail)) {
        deliverable.add(inviteEmail)
      }
      if (!authEmail) {
        const linkedEmail = await authEmailForMember(admin, member)
        if (linkedEmail) authEmail = linkedEmail
      }
    }

    if (!authEmail && profileId) {
      const { data } = await admin.auth.admin.getUserById(profileId)
      const linkedEmail = data.user?.email?.trim().toLowerCase()
      if (linkedEmail) authEmail = linkedEmail
    }
  } catch {
    // 조회 실패 시 로그인 해석 결과만 사용한다.
  }

  const email = [...deliverable][0] ?? ''
  if (!email) {
    return { email: '', authEmail, error: NO_REGISTERED_EMAIL }
  }

  return {
    email,
    authEmail: authEmail || email,
  }
}
