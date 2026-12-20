'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'

/** 브라우저 Supabase 클라이언트를 한 번만 초기화한다. 토큰 갱신은 SDK에 맡긴다. */
export function AuthSessionBootstrap() {
  useEffect(() => {
    createClient()
  }, [])

  return null
}
