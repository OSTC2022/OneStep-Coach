'use client'

import { useState } from 'react'
import { MessageCirclePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LessonAftercareDialog } from '@/components/lesson-aftercare/lesson-aftercare-dialog'

export function LessonAftercareLauncher() {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        <MessageCirclePlus className="h-4 w-4" />
        새 카톡 피드백 만들기
      </Button>
      <LessonAftercareDialog open={open} onOpenChange={setOpen} target={null} allowMemberPick />
    </>
  )
}
