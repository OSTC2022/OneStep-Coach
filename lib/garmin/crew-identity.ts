/**
 * 원스텝 가민 연동 회원 ↔ 크루원 회원 동일인 판정 — 웹훅 자동 팬아웃용 (순수 모듈 · 외부 의존성 0)
 *
 *  · 크루원에서 직접 가민 연동(crew_garmin_connections)을 하지 않았어도,
 *    원스텝(garmin_connections)에만 가민이 연결된 회원이 크루원 회원과 "동일인"으로
 *    확실히 확인되면 새 가민 활동을 크루원에도 자동으로 쌓이게 하기 위한 매칭 규칙이다.
 *  · 규칙은 크루원 `osa-crewone/booster-crew/lib/garmin-onestep-import.ts` 의
 *    `resolveOneStepCrewMatch`(이메일+이름 · 전화번호+이름)와 같은 기준을 미러링한다.
 *    한쪽을 고치면 다른 쪽도 함께 고칠 것.
 *  · 애매하면(같은 이메일 후보 여러 명 · 이름/전화 불일치 등) 절대 합치지 않는다.
 *  · 같은 가민 계정(garmin_user_id)으로 크루원에 이미 연동된 회원은 이 함수를 부르기 전에
 *    crew_garmin_connections 로 먼저 매칭한다(booster-bridge.ts).
 */

export type OneStepMemberIdentity = {
  id?: string | null
  name: string | null
  phone: string | null
  invite_email: string | null
}

export type CrewMemberIdentity = {
  id: string
  name: string | null
  email: string | null
  phone: string | null
  join_status?: string | null
}

export type CrewIdentityMatchResult =
  | { status: 'matched'; crewMemberId: string; method: 'email+name' | 'phone+name' }
  | { status: 'ambiguous' | 'mismatch' | 'no_member'; reason: string }

function clean(v: unknown): string {
  return String(v ?? '').trim()
}

/** 전화번호 숫자만 — +82 국가번호는 국내 0으로 되돌린다 (크루원 import 규칙과 동일) */
export function normalizePhoneDigits(value: string | null | undefined): string {
  let digits = String(value ?? '').replace(/\D/g, '')
  if (digits.startsWith('82') && digits.length >= 12) digits = `0${digits.slice(2)}`
  return digits
}

function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = clean(a).toLowerCase()
  const y = clean(b).toLowerCase()
  return Boolean(x && y && x === y)
}

function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = clean(a).replace(/\s+/g, '')
  const y = clean(b).replace(/\s+/g, '')
  return Boolean(x && y && x === y)
}

function phonesCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizePhoneDigits(a)
  const y = normalizePhoneDigits(b)
  if (!x || !y) return true // 한쪽에 없으면 전화번호로 불일치 판단을 하지 않는다
  return x === y
}

/**
 * 원스텝 가민 연동 회원 1명 ↔ 승인된 크루원 회원 목록을 비교해 동일인 1명을 찾는다.
 *  ① 이메일 + 이름 일치 (+ 전화번호가 양쪽에 있으면 일치)
 *  ② ①이 없을 때만: 이름 + 전화번호(숫자만) 일치
 */
export function matchOneStepMemberToCrewMember(input: {
  oneStep: OneStepMemberIdentity
  crewMembers: CrewMemberIdentity[]
}): CrewIdentityMatchResult {
  const { oneStep } = input
  const crewMembers = input.crewMembers.filter(
    (m) => !m.join_status || m.join_status === 'approved',
  )

  // ① 이메일 + 이름 일치
  const email = clean(oneStep.invite_email).toLowerCase()
  if (email) {
    const byEmail = crewMembers.filter((m) => sameEmail(m.email, email))
    if (byEmail.length > 1) {
      return {
        status: 'ambiguous',
        reason: `같은 이메일의 크루원 계정이 ${byEmail.length}개라 자동으로 합치지 않았습니다.`,
      }
    }
    if (byEmail.length === 1) {
      const crew = byEmail[0]
      if (!sameName(oneStep.name, crew.name)) {
        return {
          status: 'mismatch',
          reason: `이메일은 같지만 이름이 다릅니다 (원스텝 ${oneStep.name ?? '-'} ↔ 크루원 ${crew.name ?? '-'}).`,
        }
      }
      if (!phonesCompatible(oneStep.phone, crew.phone)) {
        return { status: 'mismatch', reason: '이메일·이름은 같지만 전화번호가 달라 자동으로 합치지 않았습니다.' }
      }
      return { status: 'matched', crewMemberId: crew.id, method: 'email+name' }
    }
  }

  // ② 이름 + 전화번호 일치
  const onePhone = normalizePhoneDigits(oneStep.phone)
  if (onePhone.length >= 10 && clean(oneStep.name)) {
    const byPhone = crewMembers.filter(
      (m) => sameName(m.name, oneStep.name) && normalizePhoneDigits(m.phone) === onePhone,
    )
    if (byPhone.length > 1) {
      return { status: 'ambiguous', reason: '이름·전화번호가 같은 크루원 계정이 여러 개입니다.' }
    }
    if (byPhone.length === 1) {
      return { status: 'matched', crewMemberId: byPhone[0].id, method: 'phone+name' }
    }
  }

  return { status: 'no_member', reason: '크루원 회원 중 이메일·전화번호·이름이 일치하는 계정이 없습니다.' }
}
