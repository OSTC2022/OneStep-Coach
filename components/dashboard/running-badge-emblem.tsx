import { runningBadgeSvgMarkup } from '@/lib/running-badges/emblem-svg'
import type { RunningBadgeCode } from '@/lib/running-badges/catalog'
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
  return (
    <span
      className={cn(
        'inline-flex items-center justify-center [&_svg]:h-full [&_svg]:w-full',
        glow && !locked && 'drop-shadow-[0_0_14px_rgba(163,230,53,0.55)]',
        locked && 'opacity-80',
        className,
      )}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: runningBadgeSvgMarkup(code, { locked }) }}
    />
  )
}
