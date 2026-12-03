import type { ReactNode } from 'react'
import { MyLessonsBanner } from '@/components/lesson-review/my-lessons-banner'

export default function MemberPortalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="p-4 md:p-6">
      <MyLessonsBanner />
      {children}
    </div>
  )
}
