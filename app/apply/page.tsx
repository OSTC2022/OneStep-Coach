import { ApplyPageClient } from '@/components/apply/apply-page-client'
import {
  parseApplicationProgram,
  type ApplicationProgramType,
} from '@/lib/public-applications'
import { parseRaceDistanceParam, RACE_DISTANCES } from '@/lib/vdot'

export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{
    program?: string
    record?: string
    vdot?: string
    target?: string
  }>
}) {
  const params = await searchParams
  const vdot = Number(params.vdot)
  const target = parseRaceDistanceParam(params.target)
  const fromPace = Number.isFinite(vdot) && vdot > 0 && Boolean(target)
  const targetLabel = target ? RACE_DISTANCES[target].label : null
  const parsedProgram = parseApplicationProgram(params.program)
  const initialProgram: ApplicationProgramType | null =
    parsedProgram === 'marathon_full'
      ? 'trial_lesson'
      : parsedProgram ?? (fromPace ? 'trial_lesson' : null)

  const paceSummary =
    fromPace && targetLabel ? `VDOT ${Math.round(vdot)} · ${targetLabel}`.slice(0, 80) : ''

  return (
    <ApplyPageClient
      initialProgram={initialProgram}
      initialRecord={paceSummary || (params.record ?? '')}
      initialExperience={
        fromPace && targetLabel
          ? `관심: ${targetLabel} 페이스 존 · VDOT ${Math.round(vdot)}`
          : ''
      }
    />
  )
}
