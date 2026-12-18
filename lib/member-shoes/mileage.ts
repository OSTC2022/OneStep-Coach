export type MemberShoeWear = 'ok' | 'soon' | 'replace'

export type MemberShoe = {
  id: string
  member_id: string
  name: string
  brand: string | null
  target_km: number
  initial_km: number
  is_default: boolean
  is_retired: boolean
  created_at: string
}

export type MemberShoeView = MemberShoe & {
  logged_km: number
  total_km: number
  wear: MemberShoeWear
}

export type MemberShoeLog = {
  id: string
  logged_at: string
  distance_km: number
  shoe_id: string | null
  notes: string
  source: string
  duration: string | null
}

export function shoeWear(totalKm: number, targetKm: number): MemberShoeWear {
  if (!(targetKm > 0)) return 'ok'
  const ratio = totalKm / targetKm
  if (ratio >= 1) return 'replace'
  if (ratio >= 0.85) return 'soon'
  return 'ok'
}

export function shoeLabel(shoe: Pick<MemberShoe, 'name' | 'brand'>): string {
  const brand = shoe.brand?.trim()
  return brand ? `${brand} ${shoe.name}` : shoe.name
}

export function formatShoeKm(km: number): string {
  const rounded = Math.round(km * 10) / 10
  return `${rounded.toFixed(1)}km`
}

export function isMissingShoeSchema(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (error.code === '42P01' || error.code === '42703' || error.code === 'PGRST204' || error.code === 'PGRST205') {
    return true
  }
  const message = error.message ?? ''
  return message.includes('member_shoes') || message.includes('shoe_id')
}
