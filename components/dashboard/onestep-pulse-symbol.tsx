'use client'

import { useId } from 'react'
import { onestepPulseSvgMarkup } from '@/lib/running-badges/onestep-pulse-symbol'
import { cn } from '@/lib/utils'

export function OnestepPulseSymbol({
  color = '#FFFFFF',
  className,
  title = '원스텝',
}: {
  color?: string
  className?: string
  title?: string
}) {
  const clipId = useId()

  return (
    <span
      role="img"
      aria-label={title}
      className={cn('inline-flex shrink-0 items-center justify-center [&_svg]:h-full [&_svg]:w-full', className)}
      dangerouslySetInnerHTML={{ __html: onestepPulseSvgMarkup({ color, clipId }) }}
    />
  )
}
