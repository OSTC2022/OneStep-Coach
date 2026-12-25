/**
 * 원스텝(onesteptc) 가민 연결 해제·권한변경 웹훅에서
 * 크루원(CrewOne, crew_garmin_connections) 가민 연결을 지키기 위한 순수 판단 로직.
 *
 * · 외부 의존성 0 (server-only / supabase / next 없음)
 *   → scripts/garmin-connection-protection.test.mjs 에서 그대로 import 해 단위 테스트한다.
 * · 여기에는 어떤 "연결 삭제" 함수도 두지 않는다.
 *   - 원스텝 연동 해제(disconnect)는 크루원 연결이 살아 있으면 가민 소비자 전역 해제(deregister)를 호출하지 않는다.
 *   - userPermissionsChange 웹훅은 연결을 삭제하지 않는다(권한 배열 갱신만). 실제 완전 해제는
 *     가민 커넥트에서 권한을 모두 끊었을 때만 오는 deregistrations 웹훅이 담당한다.
 */

export type CrewGarminLinkState = 'exists' | 'none' | 'unknown'

/**
 * 가민 소비자 전역 해제(deregisterGarminUser)를 호출해도 되는지.
 *  · 'none'    : 같은 가민 계정으로 크루원 연결이 없음 → 원스텝 단독 사용자 → 기존처럼 전역 해제.
 *  · 'exists'  : 크루원 연결이 살아 있음 → 가민 쪽 권한은 크루원을 위해 유지(전역 해제 금지).
 *  · 'unknown' : 조회 실패 등으로 확인 불가 → 크루원 연결을 잃지 않도록 fail-safe 로 전역 해제 금지.
 */
export function shouldDeregisterGarminConsumer(state: CrewGarminLinkState): boolean {
  return state === 'none'
}

export type GarminPermissionChangeDecision =
  | {
      kind: 'ignore'
      userId: string
      reason: 'missing_user_id' | 'permissions_missing' | 'permissions_invalid'
    }
  | {
      kind: 'update'
      userId: string
      permissions: string[]
      /** 가민이 명시적으로 빈 배열(permissions: [])을 보낸 경우 — 연결은 절대 삭제하지 않는다 */
      emptyExplicit: boolean
      /** ACTIVITY_EXPORT 권한이 목록에서 빠졌는지 */
      activityExportRemoved: boolean
    }

const ACTIVITY_EXPORT = 'ACTIVITY_EXPORT'

/**
 * 가민 userPermissionsChange 의 permissions 값을 정규화한다.
 *  · 배열(문자/숫자 원소) → trim 후 빈 문자열 제거
 *  · 문자열 → 쉼표/공백 구분
 *  · 그 외(없음·null·객체·빈 문자열·"[]" 같은 모양) → null (알 수 없는 페이로드)
 */
export function normalizeGarminPermissions(raw: unknown): string[] | null {
  if (Array.isArray(raw)) {
    if (raw.some((item) => typeof item !== 'string' && typeof item !== 'number')) return null
    const cleaned = raw.map((item) => String(item).trim()).filter(Boolean)
    // ["", " "] 처럼 비어 있는 원소만 있는 배열은 명시적 빈 권한이 아니라 이상한 페이로드로 본다
    if (raw.length > 0 && cleaned.length === 0) return null
    return cleaned
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return null
    // "[]" 같은 직렬화된 배열/객체 모양의 문자열은 권한 목록으로 보지 않는다
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) return null
    const parts = trimmed.split(/[,\s]+/).filter(Boolean)
    return parts.length > 0 ? parts : null
  }
  return null
}

/** userPermissionsChange 항목 하나를 해석한다. 알 수 없거나 비어 있는 페이로드는 'ignore'. */
export function classifyGarminPermissionChange(item: unknown): GarminPermissionChangeDecision {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return { kind: 'ignore', userId: '', reason: 'missing_user_id' }
  }
  const record = item as Record<string, unknown>
  const rawUserId = record.userId
  const userId =
    typeof rawUserId === 'string' || typeof rawUserId === 'number' ? String(rawUserId).trim() : ''
  if (!userId) {
    return { kind: 'ignore', userId: '', reason: 'missing_user_id' }
  }

  const rawPermissions = record.permissions
  if (rawPermissions === undefined || rawPermissions === null) {
    return { kind: 'ignore', userId, reason: 'permissions_missing' }
  }
  const permissions = normalizeGarminPermissions(rawPermissions)
  if (permissions === null) {
    return { kind: 'ignore', userId, reason: 'permissions_invalid' }
  }

  const emptyExplicit = permissions.length === 0
  const activityExportRemoved = !permissions.some((permission) =>
    permission.toUpperCase().includes(ACTIVITY_EXPORT),
  )
  return { kind: 'update', userId, permissions, emptyExplicit, activityExportRemoved }
}

export type GarminPermissionChangeHandlers = {
  updateOnestepPermissions: (userId: string, permissions: string[]) => Promise<void>
  updateCrewPermissions: (userId: string, permissions: string[]) => Promise<void>
  warn?: (message: string, detail?: Record<string, unknown>) => void
}

export type GarminPermissionChangeEffect = 'ignored' | 'updated_onestep_only' | 'updated_both'

/**
 * 판단 결과를 실제 쓰기 동작으로 옮긴다.
 *  · ignore            → 아무것도 쓰지 않는다 (양쪽 연결 그대로)
 *  · emptyExplicit([]) → 원스텝 권한만 [] 로 갱신, 크루원 연결·권한은 건드리지 않는다
 *  · 그 외 목록        → 양쪽 권한 배열만 갱신 (ACTIVITY_EXPORT 가 빠졌으면 경고 로그)
 * 연결 삭제 핸들러 자체가 없다 → 어떤 권한 페이로드로도 연결이 지워지지 않는다.
 */
export async function applyGarminPermissionChange(
  decision: GarminPermissionChangeDecision,
  handlers: GarminPermissionChangeHandlers,
): Promise<GarminPermissionChangeEffect> {
  if (decision.kind === 'ignore') {
    if (decision.reason !== 'missing_user_id') {
      handlers.warn?.('[garmin] permissions change ignored — unknown payload, connections kept', {
        reason: decision.reason,
        userId: decision.userId || undefined,
      })
    }
    return 'ignored'
  }

  if (decision.emptyExplicit) {
    handlers.warn?.(
      '[garmin] permissions change had empty permissions — connections kept (deregistrations handles removal)',
      { userId: decision.userId },
    )
    await handlers.updateOnestepPermissions(decision.userId, [])
    return 'updated_onestep_only'
  }

  if (decision.activityExportRemoved) {
    handlers.warn?.(
      '[garmin] permissions change: ACTIVITY_EXPORT removed — connections kept, permissions updated',
      { userId: decision.userId, permissions: decision.permissions },
    )
  }
  await handlers.updateOnestepPermissions(decision.userId, decision.permissions)
  await handlers.updateCrewPermissions(decision.userId, decision.permissions)
  return 'updated_both'
}

export type OnestepGarminDisconnectDeps<
  TConnection extends { garmin_user_id: string } = { garmin_user_id: string },
> = {
  memberId: string
  getOnestepConnection: (memberId: string) => Promise<TConnection | null>
  /** 같은 garmin_user_id 로 크루원 연결이 살아 있는지 (exists / none / unknown) */
  checkCrewLink: (garminUserId: string) => Promise<CrewGarminLinkState>
  /** 가민 소비자 전역 해제 — 크루원 연결이 없을 때만 호출된다. 실패 시 throw */
  deregisterRemote: (connection: TConnection) => Promise<void>
  /** 원스텝 garmin_connections 행 삭제 */
  deleteOnestepConnection: (memberId: string) => Promise<void>
  onCrewProtected?: (state: CrewGarminLinkState, garminUserId: string) => void
  onRemoteDeregisterError?: (error: unknown) => void
}

export type OnestepGarminDisconnectOutcome = {
  ok: boolean
  disconnected: boolean
  remoteDeregistered: boolean
  crewProtected: boolean
  error?: string
}

/**
 * 원스텝 화면의 "가민 연동 해제" 처리.
 *  · 원스텝 연결이 없으면 아무것도 하지 않고 해제 완료로 응답한다.
 *  · 크루원 연결이 살아 있으면('exists'/'unknown') 가민 전역 해제를 호출하지 않고 원스텝 행만 삭제한다.
 *  · 크루원 연결이 없을 때('none')만 기존처럼 가민 전역 해제 후 원스텝 행을 삭제한다.
 */
export async function runOnestepGarminDisconnect<
  TConnection extends { garmin_user_id: string } = { garmin_user_id: string },
>(deps: OnestepGarminDisconnectDeps<TConnection>): Promise<OnestepGarminDisconnectOutcome> {
  const connection = await deps.getOnestepConnection(deps.memberId)
  if (!connection) {
    return { ok: true, disconnected: true, remoteDeregistered: false, crewProtected: false }
  }

  let crewState: CrewGarminLinkState
  try {
    crewState = await deps.checkCrewLink(connection.garmin_user_id)
  } catch {
    crewState = 'unknown'
  }
  const crewProtected = crewState !== 'none'

  let remoteDeregistered = false
  if (shouldDeregisterGarminConsumer(crewState)) {
    try {
      await deps.deregisterRemote(connection)
      remoteDeregistered = true
    } catch (error) {
      deps.onRemoteDeregisterError?.(error)
    }
  } else {
    deps.onCrewProtected?.(crewState, connection.garmin_user_id)
  }

  try {
    await deps.deleteOnestepConnection(deps.memberId)
  } catch (error) {
    return {
      ok: false,
      disconnected: false,
      remoteDeregistered,
      crewProtected,
      error: error instanceof Error ? error.message : '연동 해제에 실패했습니다.',
    }
  }

  return { ok: true, disconnected: true, remoteDeregistered, crewProtected }
}
