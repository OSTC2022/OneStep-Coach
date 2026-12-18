'use client'

import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { LessonAftercareDialog } from '@/components/lesson-aftercare/lesson-aftercare-dialog'
import { cn } from '@/lib/utils'

type Props = {
  memberId: string
  memberName: string
  lessonId: string
  lessonDate: string
  lessonType: string
  startTime: string | null
  sport?: string | null
  compact?: boolean
}

export function LessonAftercareButton({
  memberId,
  memberName,
  lessonId,
  lessonDate,
  lessonType,
  startTime,
  sport,
  compact = false,
}: Props) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'mt-1 inline-flex w-full items-center justify-center gap-1 rounded-md border border-primary/40 bg-primary/10 font-semibold text-primary hover:bg-primary/20',
          compact ? 'px-1 py-1 text-[10px]' : 'px-2 py-1.5 text-xs',
        )}
        title={`${memberName} 카톡 피드백`}
      >
        <MessageCircle className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        카톡 피드백
      </button>
      <LessonAftercareDialog
        open={open}
        onOpenChange={setOpen}
        target={{
          memberId,
          memberName,
          lessonId,
          lessonDate,
          lessonType,
          startTime,
          sport,
        }}
      />
    </>
  )
}
