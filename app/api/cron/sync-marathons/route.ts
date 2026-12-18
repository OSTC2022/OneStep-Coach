import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { syncMarathonEvents } from '@/lib/marathon-sync'
import { createClient } from '@/lib/supabase/server'

export const maxDuration = 60

function hasCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret) return false
  return request.headers.get('authorization') === `Bearer ${secret}`
}

async function isAdminRequest(): Promise<boolean> {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return false
    const { data } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()
    return data?.role === 'admin'
  } catch {
    return false
  }
}

export async function GET(request: Request) {
  const authorized = hasCronSecret(request) || (await isAdminRequest())
  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const result = await syncMarathonEvents()
  if (result.ok) {
    revalidatePath('/dashboard/my')
    revalidatePath('/dashboard/running-portal')
    revalidatePath('/dashboard/settings/marathon-schedule')
  }
  return NextResponse.json(result, { status: result.ok ? 200 : 500 })
}
