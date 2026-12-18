'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  updatePublicApplication,
} from '@/lib/actions/public-applications'
import {
  APPLICATION_STATUSES,
  applicationProgramLabel,
  applicationStatusLabel,
  type ApplicationStatus,
  type PublicApplication,
} from '@/lib/public-applications'
import { cn } from '@/lib/utils'

const NEXT_STATUS: Partial<Record<ApplicationStatus, ApplicationStatus>> = {
  new: 'contacted',
  contacted: 'paid',
  paid: 'enrolled',
}

export function PublicApplicationsAdmin({
  initialRows,
  tableReady,
}: {
  initialRows: PublicApplication[]
  tableReady: boolean
}) {
  const [rows, setRows] = useState(initialRows)
  const [filter, setFilter] = useState<ApplicationStatus | 'all'>('all')
  const [openId, setOpenId] = useState<string | null>(initialRows[0]?.id ?? null)
  const [savingId, setSavingId] = useState<string | null>(null)

  const visible = useMemo(
    () => (filter === 'all' ? rows : rows.filter((row) => row.status === filter)),
    [filter, rows],
  )
  const newCount = rows.filter((row) => row.status === 'new').length

  async function save(id: string, patch: { status?: ApplicationStatus; adminMemo?: string }) {
    setSavingId(id)
    const result = await updatePublicApplication({ id, ...patch })
    setSavingId(null)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setRows((current) =>
      current.map((row) =>
        row.id === id
          ? {
              ...row,
              status: patch.status ?? row.status,
              admin_memo: patch.adminMemo !== undefined ? patch.adminMemo : row.admin_memo,
            }
          : row,
      ),
    )
    toast.success('저장했습니다.')
  }

  if (!tableReady) {
    return (
      <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-4 text-sm">
        신청 테이블이 아직 없습니다. Supabase에서 `supabase/add-public-applications.sql`을 실행해 주세요.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={cn(
            'rounded-full border px-3 py-1 text-xs font-semibold',
            filter === 'all' ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
          )}
        >
          전체 {rows.length}
        </button>
        {APPLICATION_STATUSES.map((status) => (
          <button
            key={status.id}
            type="button"
            onClick={() => setFilter(status.id)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-semibold',
              filter === status.id
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border',
            )}
          >
            {status.label}
            {status.id === 'new' && newCount > 0 ? ` ${newCount}` : ''}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-border px-4 py-8 text-center text-sm text-muted-foreground">
          해당하는 신청이 없습니다.
        </p>
      ) : (
        <ul className="space-y-2">
          {visible.map((row) => {
            const open = openId === row.id
            const next = NEXT_STATUS[row.status]
            return (
              <li key={row.id} className="rounded-xl border border-border bg-card">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : row.id)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {row.name}
                      <span className="ml-2 text-xs font-medium text-muted-foreground">
                        {applicationStatusLabel(row.status)}
                      </span>
                    </p>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {applicationProgramLabel(row.program_type)} · {row.phone}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(row.created_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
                  </span>
                </button>
                {open ? (
                  <div className="space-y-3 border-t border-border px-4 py-3 text-sm">
                    <p>출생연도·나이: {row.birth_year_or_age || '—'}</p>
                    <p>성별: {row.gender === 'male' ? '남' : row.gender === 'female' ? '여' : '—'}</p>
                    <p>러닝 경험: {row.running_experience || '—'}</p>
                    <p>최근 기록: {row.recent_record || '—'}</p>
                    <p>희망 시간: {row.preferred_time || '—'}</p>
                    <p className="whitespace-pre-wrap">부상·건강: {row.injury_history || '—'}</p>
                    <label className="block space-y-1">
                      <span className="text-xs text-muted-foreground">관리자 메모</span>
                      <Textarea
                        defaultValue={row.admin_memo ?? ''}
                        rows={3}
                        onBlur={(event) => {
                          const nextMemo = event.target.value
                          if (nextMemo === (row.admin_memo ?? '')) return
                          void save(row.id, { adminMemo: nextMemo })
                        }}
                      />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {next ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingId === row.id}
                          onClick={() => void save(row.id, { status: next })}
                        >
                          {applicationStatusLabel(next)}로 변경
                        </Button>
                      ) : null}
                      {row.status !== 'cancelled' && row.status !== 'enrolled' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={savingId === row.id}
                          onClick={() => void save(row.id, { status: 'cancelled' })}
                        >
                          취소
                        </Button>
                      ) : null}
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/dashboard/members/new?application=${row.id}`}>
                          원클릭 회원 등록
                        </Link>
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
