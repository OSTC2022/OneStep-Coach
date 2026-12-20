'use client'

import { useEffect } from 'react'
import {
  captureInstallPrompt,
  registerPwaServiceWorker,
} from '@/lib/pwa/install-prompt'

/** 설치 프롬프트 캡처 + 네트워크 전용 서비스 워커 등록 */
export function PwaBootstrap() {
  useEffect(() => {
    const stopCapture = captureInstallPrompt()
    void registerPwaServiceWorker()
    return () => {
      stopCapture()
    }
  }, [])

  return null
}
