import { runningBadgeSvgMarkup } from '@/lib/running-badges/emblem-svg'
import { runningBadgeDefinition, type RunningBadgeCode } from '@/lib/running-badges/catalog'
import { cn } from '@/lib/utils'

export function RunningBadgeEmblem({
  code,
  locked = false,
  className,
  glow = false,
}: {
  code: RunningBadgeCode
  locked?: boolean
  className?: string
  glow?: boolean
}) {
  const accent = runningBadgeDefinition(code).accent
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center [&_svg]:h-full [&_svg]:w-full',
        locked && 'opacity-80',
        className,
      )}
      style={
        glow && !locked
          ? { filter: `drop-shadow(0 0 12px ${accent}aa)` }
          : undefined
      }
      aria-hidden
      dangerouslySetInnerHTML={{ __html: runningBadgeSvgMarkup(code, { locked }) }}
    />
  )
}
