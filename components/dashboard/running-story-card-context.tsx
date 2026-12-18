'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { RunningBadgeCode } from '@/lib/running-badges/catalog'
import { RunningStoryCardDialog } from '@/components/dashboard/running-story-card-dialog'

export type StoryRunSource = {
  distanceKm: number
  pace: string | null
  duration: string | null
  heartRate?: number | null
  dateKey: string
}

export type StoryBadgeSource = {
  code: RunningBadgeCode
  title: string
  earnedAt: string | null
  distanceKm: number | null
  pace: string | null
  duration: string | null
  heartRate?: number | null
  dateKey: string | null
  recordLabel?: string | null
}

type StoryRequest =
  | { kind: 'run'; run: StoryRunSource }
  | { kind: 'badge'; badge: StoryBadgeSource }

type StoryContextValue = {
  openRunStory: (run: StoryRunSource) => void
  openBadgeStory: (badge: StoryBadgeSource) => void
}

const StoryContext = createContext<StoryContextValue | null>(null)

export function useRunningStoryCard(): StoryContextValue | null {
  return useContext(StoryContext)
}

export function RunningStoryCardProvider({
  memberId,
  memberName,
  children,
}: {
  memberId: string
  memberName: string
  children: ReactNode
}) {
  const [request, setRequest] = useState<StoryRequest | null>(null)

  const openRunStory = useCallback((run: StoryRunSource) => {
    setRequest({ kind: 'run', run })
  }, [])
  const openBadgeStory = useCallback((badge: StoryBadgeSource) => {
    setRequest({ kind: 'badge', badge })
  }, [])

  const value = useMemo(() => ({ openRunStory, openBadgeStory }), [openBadgeStory, openRunStory])

  return (
    <StoryContext.Provider value={value}>
      {children}
      <RunningStoryCardDialog
        memberId={memberId}
        memberName={memberName}
        request={request}
        onClose={() => setRequest(null)}
      />
    </StoryContext.Provider>
  )
}
