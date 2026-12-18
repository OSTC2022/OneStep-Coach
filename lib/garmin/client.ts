import 'server-only'

import {
  GARMIN_DEREGISTER_URL,
  GARMIN_PERMISSIONS_URL,
  GARMIN_USER_ID_URL,
} from '@/lib/garmin/config'

export async function fetchGarminUserId(accessToken: string): Promise<string> {
  const response = await fetch(GARMIN_USER_ID_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const text = await response.text()
  if (!response.ok) {
    throw new Error(`Garmin userId 조회 실패 (${response.status}): ${text.slice(0, 200)}`)
  }
  const json = JSON.parse(text) as { userId?: string | number }
  const userId = String(json.userId ?? '').trim()
  if (!userId) throw new Error('Garmin userId가 비어 있습니다.')
  return userId
}

export async function fetchGarminPermissions(
  accessToken: string,
): Promise<string[]> {
  const response = await fetch(GARMIN_PERMISSIONS_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: 'no-store',
  })
  const text = await response.text()
  if (!response.ok) {
    console.warn('[garmin] permissions fetch failed', response.status, text.slice(0, 200))
    return []
  }

  try {
    const json = JSON.parse(text) as unknown
    if (Array.isArray(json)) return json.map(String)
    if (json && typeof json === 'object') {
      const record = json as Record<string, unknown>
      const permissions = record.permissions
      if (Array.isArray(permissions)) return permissions.map(String)
      if (typeof permissions === 'string') {
        return permissions.split(/[,\s]+/).filter(Boolean)
      }
      const userPermissions = record.userPermissions
      if (Array.isArray(userPermissions)) return userPermissions.map(String)
    }
  } catch {
    /* ignore */
  }
  return []
}

/** 가민 쪽 앱 등록 해제 (실패해도 로컬 삭제는 진행) */
export async function deregisterGarminUser(
  accessToken: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(GARMIN_DEREGISTER_URL, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    })
    if (!response.ok && response.status !== 404) {
      const text = await response.text()
      return { ok: false, error: `Garmin deregister ${response.status}: ${text.slice(0, 200)}` }
    }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Garmin deregister failed',
    }
  }
}
