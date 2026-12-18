import 'server-only'

import { OFFLINE_CLASS_ATTENDANCE_NOTE } from '@/lib/running-league/attendance-king'
import { isMissingShoeSchema } from '@/lib/member-shoes/mileage'

type ShoeDb = {
  from: (table: string) => any
}

export async function resolveShoeIdForNewLog(
  supabase: ShoeDb,
  memberId: string,
  requested: string | null | undefined,
  notes?: string | null,
): Promise<{ schemaReady: boolean; shoeId: string | null; error?: string }> {
  if ((notes ?? '').trim() === OFFLINE_CLASS_ATTENDANCE_NOTE) {
    return { schemaReady: true, shoeId: null }
  }

  if (requested === null) {
    return { schemaReady: true, shoeId: null }
  }

  if (typeof requested === 'string' && requested.trim()) {
    const shoeId = requested.trim()
    const { data, error } = await supabase
      .from('member_shoes')
      .select('id')
      .eq('id', shoeId)
      .eq('member_id', memberId)
      .maybeSingle()

    if (error) {
      if (isMissingShoeSchema(error)) return { schemaReady: false, shoeId: null }
      return { schemaReady: true, shoeId: null, error: error.message }
    }
    if (!data) return { schemaReady: true, shoeId: null, error: '선택한 러닝화를 찾을 수 없습니다.' }
    return { schemaReady: true, shoeId }
  }

  const { data, error } = await supabase
    .from('member_shoes')
    .select('id')
    .eq('member_id', memberId)
    .eq('is_default', true)
    .eq('is_retired', false)
    .maybeSingle()

  if (error) {
    if (isMissingShoeSchema(error)) return { schemaReady: false, shoeId: null }
    return { schemaReady: true, shoeId: null, error: error.message }
  }

  return { schemaReady: true, shoeId: data?.id ? String(data.id) : null }
}
