'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { reassignMileageLogShoes, type MemberShoeBoard } from '@/lib/actions/member-shoes'
import { shoeLabel, type MemberShoeView } from '@/lib/member-shoes/mileage'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const MEMBER_SHOES_REFRESH_EVENT = 'onestep-shoes-refresh'

export function notifyMemberShoesRefresh() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(MEMBER_SHOES_REFRESH_EVENT))
  }
}

export function shoeOptionLabel(shoe: MemberShoeView): string {
  return `${shoeLabel(shoe)}${shoe.is_retired ? ' · 은퇴' : ''}${shoe.is_default ? ' · 기본' : ''}`
}

export function ShoeAssignSelect({
  shoes,
  value,
  disabled,
  onChange,
  className,
  ariaLabel = '러닝화 선택',
}: {
  shoes: MemberShoeView[]
  value: string | null
  disabled?: boolean
  onChange: (shoeId: string | null) => void
  className?: string
  ariaLabel?: string
}) {
  return (
    <select
      aria-label={ariaLabel}
      disabled={disabled}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}
      className={cn(
        'h-7 max-w-[11rem] rounded-md border border-white/15 bg-[#0A0F14] px-1.5 text-[11px] text-white',
        className,
      )}
    >
      <option value="">신발 미지정</option>
      {shoes.map((shoe) => (
        <option key={shoe.id} value={shoe.id}>
          {shoeOptionLabel(shoe)}
        </option>
      ))}
    </select>
  )
}

export function MileageShoeBulkBar({
  shoes,
  selectedIds,
  memberId,
  disabled,
  onDone,
}: {
  shoes: MemberShoeView[]
  selectedIds: string[]
  memberId?: string | null
  disabled?: boolean
  onDone?: (board: MemberShoeBoard) => void
}) {
  const router = useRouter()
  const [target, setTarget] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const count = selectedIds.length

  const activeShoes = useMemo(
    () => shoes.filter((shoe) => !shoe.is_retired || shoe.id === target),
    [shoes, target],
  )

  if (count === 0) return null

  const apply = async () => {
    setSaving(true)
    try {
      const result = await reassignMileageLogShoes({
        memberId,
        logIds: selectedIds,
        shoeId: target,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(`${count}건의 러닝화를 변경했습니다.`)
      notifyMemberShoesRefresh()
      onDone?.(result.board)
      router.refresh()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#A3E635]/25 bg-[#A3E635]/8 px-2 py-2">
      <p className="text-[11px] text-white/80">{count}건 선택</p>
      <ShoeAssignSelect
        shoes={activeShoes}
        value={target}
        disabled={disabled || saving}
        onChange={setTarget}
        ariaLabel="일괄 변경할 러닝화"
      />
      <Button
        type="button"
        size="sm"
        className="h-7 bg-[#A3E635] px-2 text-[11px] text-[#0A0F14] hover:bg-[#A3E635]/90"
        disabled={disabled || saving}
        onClick={() => void apply()}
      >
        {saving ? '변경 중…' : '선택한 기록 신발 일괄 변경'}
      </Button>
    </div>
  )
}

export async function changeLogShoe(input: {
  memberId?: string | null
  logId: string
  shoeId: string | null
}): Promise<MemberShoeBoard | null> {
  const result = await reassignMileageLogShoes({
    memberId: input.memberId,
    logIds: [input.logId],
    shoeId: input.shoeId,
  })
  if (!result.ok) {
    toast.error(result.error)
    return null
  }
  toast.success('기록의 러닝화를 변경했습니다.')
  notifyMemberShoesRefresh()
  return result.board
}
