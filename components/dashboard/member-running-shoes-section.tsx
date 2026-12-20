'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  createMemberShoe,
  deleteMemberShoe,
  getMemberShoeBoard,
  restoreMemberShoe,
  retireMemberShoe,
  setDefaultMemberShoe,
  updateMemberShoe,
  type MemberShoeBoard,
} from '@/lib/actions/member-shoes'
import {
  formatShoeKm,
  shoeLabel,
  type MemberShoeLog,
  type MemberShoeView,
} from '@/lib/member-shoes/mileage'
import {
  changeLogShoe,
  MEMBER_SHOES_REFRESH_EVENT,
  MileageShoeBulkBar,
  notifyMemberShoesRefresh,
  ShoeAssignSelect,
} from '@/components/dashboard/mileage-shoe-controls'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { VisibleViewportModal } from '@/components/dashboard/visible-viewport-modal'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

type ShoeFormState = {
  name: string
  brand: string
  initialKm: string
  targetKm: string
  isDefault: boolean
}

const EMPTY_FORM: ShoeFormState = {
  name: '',
  brand: '',
  initialKm: '0',
  targetKm: '600',
  isDefault: true,
}

function formatLogDate(value: string): string {
  return value.slice(5, 10).replace('-', '/')
}

function WearBadge({ shoe }: { shoe: MemberShoeView }) {
  if (shoe.wear === 'replace') {
    return (
      <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-300">
        교체 권장 🔥
      </span>
    )
  }
  if (shoe.wear === 'soon') {
    return (
      <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
        교체 준비
      </span>
    )
  }
  return null
}

function ShoeCard({
  shoe,
  readOnly,
  onDefault,
  onRetire,
  onRestore,
  onEdit,
  onDelete,
  busy,
}: {
  shoe: MemberShoeView
  readOnly: boolean
  onDefault: () => void
  onRetire: () => void
  onRestore: () => void
  onEdit: () => void
  onDelete: () => void
  busy: boolean
}) {
  const ratio = shoe.target_km > 0 ? Math.min(100, (shoe.total_km / shoe.target_km) * 100) : 0
  const barClass =
    shoe.wear === 'replace' ? 'bg-red-400' : shoe.wear === 'soon' ? 'bg-amber-300' : 'bg-[#A3E635]'

  return (
    <article
      className={cn(
        'rounded-xl border px-3 py-3',
        shoe.is_retired ? 'border-white/10 bg-white/[0.02] opacity-80' : 'border-[#A3E635]/20 bg-white/[0.03]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-white">{shoeLabel(shoe)}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {shoe.is_default ? (
              <span className="rounded-full bg-[#A3E635] px-2 py-0.5 text-[10px] font-bold text-[#0A0F14]">
                기본 신발
              </span>
            ) : null}
            {shoe.is_retired ? (
              <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white/60">
                은퇴/보관
              </span>
            ) : null}
            <WearBadge shoe={shoe} />
          </div>
        </div>
        <p className="shrink-0 text-right text-xs font-semibold text-[#A3E635]">
          {formatShoeKm(shoe.total_km)}
          <span className="block text-[10px] font-medium text-white/50">
            / {formatShoeKm(shoe.target_km)}
          </span>
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
        <div className={cn('h-full rounded-full', barClass)} style={{ width: `${ratio}%` }} />
      </div>
      <p className="mt-1 text-[10px] text-white/45">
        초기 {formatShoeKm(shoe.initial_km)} + 기록 {formatShoeKm(shoe.logged_km)}
      </p>
      {!readOnly ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {shoe.is_retired ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 border-[#A3E635]/40 bg-transparent px-2 text-[11px] text-[#A3E635] hover:bg-[#A3E635]/10 hover:text-[#A3E635]"
              disabled={busy}
              onClick={onRestore}
            >
              다시 사용
            </Button>
          ) : !shoe.is_default ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 border-white/15 bg-transparent px-2 text-[11px] text-white hover:bg-white/10 hover:text-white"
              disabled={busy}
              onClick={onDefault}
            >
              기본 신발로 설정
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 border-white/15 bg-transparent px-2 text-[11px] text-white hover:bg-white/10 hover:text-white"
            disabled={busy}
            onClick={onEdit}
          >
            수정
          </Button>
          {!shoe.is_retired ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-[11px] text-white/70 hover:bg-white/10 hover:text-white"
              disabled={busy}
              onClick={onRetire}
            >
              은퇴/보관
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[11px] text-red-300 hover:bg-red-500/10 hover:text-red-200"
            disabled={busy}
            onClick={onDelete}
          >
            삭제
          </Button>
        </div>
      ) : null}
    </article>
  )
}

export function MemberRunningShoesSection({
  memberId,
  readOnly = false,
}: {
  memberId: string
  readOnly?: boolean
}) {
  const router = useRouter()
  const [board, setBoard] = useState<MemberShoeBoard | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<MemberShoeView | null>(null)
  const [form, setForm] = useState<ShoeFormState>(EMPTY_FORM)
  const [busy, setBusy] = useState(false)
  const [retiredOpen, setRetiredOpen] = useState(false)
  const [logsOpen, setLogsOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [deleting, setDeleting] = useState<MemberShoeView | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = () => {
      void getMemberShoeBoard(memberId).then((next) => {
        if (!cancelled && next) setBoard(next)
      })
    }
    load()
    window.addEventListener(MEMBER_SHOES_REFRESH_EVENT, load)
    return () => {
      cancelled = true
      window.removeEventListener(MEMBER_SHOES_REFRESH_EVENT, load)
    }
  }, [memberId])

  const activeShoes = useMemo(
    () => (board?.shoes ?? []).filter((shoe) => !shoe.is_retired),
    [board],
  )
  const retiredShoes = useMemo(
    () => (board?.shoes ?? []).filter((shoe) => shoe.is_retired),
    [board],
  )

  const openCreate = () => {
    setEditing(null)
    setForm({
      ...EMPTY_FORM,
      isDefault: activeShoes.length === 0,
    })
    setDialogOpen(true)
  }

  const openEdit = (shoe: MemberShoeView) => {
    setEditing(shoe)
    setForm({
      name: shoe.name,
      brand: shoe.brand ?? '',
      initialKm: String(shoe.initial_km),
      targetKm: String(shoe.target_km),
      isDefault: shoe.is_default,
    })
    setDialogOpen(true)
  }

  const applyBoard = (next: MemberShoeBoard) => {
    setBoard(next)
    setSelectedIds([])
    notifyMemberShoesRefresh()
    router.refresh()
  }

  const closeDialog = useCallback(() => {
    setDialogOpen(false)
  }, [])

  useEffect(() => {
    if (!dialogOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeDialog()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialogOpen, closeDialog])

  const shoeForm = (
      <div className="space-y-3">
        <div className="space-y-1">
          <Label className="text-xs text-white/70">이름/모델명</Label>
          <Input
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            placeholder="알파플라이 3"
            className="border-white/15 bg-[#0A0F14] text-white"
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-white/70">브랜드 (선택)</Label>
          <Input
            value={form.brand}
            onChange={(event) => setForm((current) => ({ ...current, brand: event.target.value }))}
            placeholder="나이키"
            className="border-white/15 bg-[#0A0F14] text-white"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label className="text-xs text-white/70">초기 누적 거리 (km)</Label>
            <Input
              type="number"
              min="0"
              step="0.1"
              value={form.initialKm}
              onChange={(event) =>
                setForm((current) => ({ ...current, initialKm: event.target.value }))
              }
              className="border-white/15 bg-[#0A0F14] text-white"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-white/70">목표 수명 (km)</Label>
            <Input
              type="number"
              min="1"
              step="1"
              value={form.targetKm}
              onChange={(event) =>
                setForm((current) => ({ ...current, targetKm: event.target.value }))
              }
              className="border-white/15 bg-[#0A0F14] text-white"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-white/80">
          <input
            type="checkbox"
            checked={form.isDefault}
            onChange={(event) =>
              setForm((current) => ({ ...current, isDefault: event.target.checked }))
            }
            className="accent-[#A3E635]"
          />
          기본 신발로 지정
        </label>
        {editing ? (
          <Button
            type="button"
            variant="ghost"
            className="w-full text-red-300 hover:bg-red-500/10 hover:text-red-200"
            disabled={busy}
            onClick={() => setDeleting(editing)}
          >
            삭제
          </Button>
        ) : null}
        <Button
          type="button"
          className="w-full bg-[#A3E635] text-[#0A0F14] hover:bg-[#A3E635]/90"
          disabled={busy}
          onClick={() => void submitShoe()}
        >
          {busy ? '저장 중…' : editing ? '수정 저장' : '러닝화 등록'}
        </Button>
      </div>
  )

  const submitShoe = async () => {
    setBusy(true)
    try {
      const result = editing
        ? await updateMemberShoe({
            memberId,
            shoeId: editing.id,
            name: form.name,
            brand: form.brand,
            targetKm: form.targetKm,
            initialKm: form.initialKm,
            isDefault: form.isDefault,
          })
        : await createMemberShoe({
            memberId,
            name: form.name,
            brand: form.brand,
            targetKm: form.targetKm,
            initialKm: form.initialKm,
            isDefault: form.isDefault,
          })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(editing ? '러닝화를 수정했습니다.' : '러닝화를 등록했습니다.')
      setDialogOpen(false)
      applyBoard(result.board)
    } finally {
      setBusy(false)
    }
  }

  const runShoeAction = async (
    action: () => Promise<{ ok: true; board: MemberShoeBoard } | { ok: false; error: string }>,
    success: string,
  ) => {
    setBusy(true)
    try {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return false
      }
      toast.success(success)
      applyBoard(result.board)
      return true
    } finally {
      setBusy(false)
    }
  }

  const toggleLog = (logId: string) => {
    setSelectedIds((current) =>
      current.includes(logId) ? current.filter((id) => id !== logId) : [...current, logId],
    )
  }

  const onLogShoeChange = async (log: MemberShoeLog, shoeId: string | null) => {
    setBusy(true)
    try {
      const next = await changeLogShoe({ memberId, logId: log.id, shoeId })
      if (next) applyBoard(next)
    } finally {
      setBusy(false)
    }
  }

  if (!board) {
    return (
      <section className="rounded-2xl border border-[#A3E635]/20 bg-[#0A0F14] px-4 py-5">
        <p className="text-xs text-white/50">러닝화를 불러오는 중…</p>
      </section>
    )
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-[#A3E635]/25 bg-[#0A0F14]">
      <div className="flex items-end justify-between gap-3 border-b border-white/10 px-4 py-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-[#A3E635]">
            Shoe Mileage
          </p>
          <h2 className="mt-1 text-lg font-bold text-white">내 러닝화</h2>
        </div>
        {!readOnly && board.tableReady ? (
          <Button
            type="button"
            size="sm"
            className="h-8 bg-[#A3E635] text-[#0A0F14] hover:bg-[#A3E635]/90"
            onClick={openCreate}
          >
            + 러닝화 추가
          </Button>
        ) : null}
      </div>

      {!board.tableReady ? (
        <p className="px-4 py-4 text-xs leading-relaxed text-white/60">
          러닝화 저장 테이블이 아직 없습니다. Supabase SQL Editor에서 supabase/add-member-shoes.sql 을
          실행하면 마일리지가 신발별로 쌓입니다.
        </p>
      ) : (
        <div className="space-y-3 p-3">
          {activeShoes.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-xs text-white/55">
              등록된 러닝화가 없습니다. 기본 신발을 추가하면 새 기록이 자동으로 연결됩니다.
            </p>
          ) : (
            <div className="space-y-2">
              {activeShoes.map((shoe) => (
                <ShoeCard
                  key={shoe.id}
                  shoe={shoe}
                  readOnly={readOnly}
                  busy={busy}
                  onDefault={() =>
                    void runShoeAction(
                      () => setDefaultMemberShoe({ memberId, shoeId: shoe.id }),
                      '기본 신발로 설정했습니다.',
                    )
                  }
                  onRetire={() =>
                    void runShoeAction(
                      () => retireMemberShoe({ memberId, shoeId: shoe.id }),
                      '러닝화를 은퇴/보관 처리했습니다.',
                    )
                  }
                  onEdit={() => openEdit(shoe)}
                  onRestore={() => undefined}
                  onDelete={() => setDeleting(shoe)}
                />
              ))}
            </div>
          )}

          {retiredShoes.length > 0 ? (
            <div>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-xs text-white/60"
                onClick={() => setRetiredOpen((value) => !value)}
              >
                <span>은퇴/보관 러닝화 ({retiredShoes.length})</span>
                <span>{retiredOpen ? '접기' : '펼치기'}</span>
              </button>
              {retiredOpen ? (
                <div className="mt-2 space-y-2">
                  {retiredShoes.map((shoe) => (
                    <ShoeCard
                      key={shoe.id}
                      shoe={shoe}
                      readOnly={readOnly}
                      busy={busy}
                      onDefault={() => undefined}
                      onRetire={() => undefined}
                      onRestore={() =>
                        void runShoeAction(
                          () => restoreMemberShoe({ memberId, shoeId: shoe.id }),
                          '러닝화를 다시 사용하도록 복구했습니다.',
                        )
                      }
                      onEdit={() => openEdit(shoe)}
                      onDelete={() => setDeleting(shoe)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div>
            <button
              type="button"
              className="flex w-full items-center justify-between rounded-lg px-1 py-1 text-xs text-white/70"
              onClick={() => setLogsOpen((value) => !value)}
            >
              <span>전체 기록 리스트 ({board.logs.length}건)</span>
              <span>{logsOpen ? '접기' : '펼치기'}</span>
            </button>
            {logsOpen ? (
              <div className="mt-2 space-y-2">
                {!readOnly ? (
                  <MileageShoeBulkBar
                    shoes={board.shoes}
                    selectedIds={selectedIds}
                    memberId={memberId}
                    disabled={busy}
                    onDone={applyBoard}
                  />
                ) : null}
                {board.logs.length === 0 ? (
                  <p className="text-xs text-white/50">연결된 러닝 기록이 없습니다.</p>
                ) : (
                  <ul className="max-h-72 space-y-1 overflow-y-auto">
                    {board.logs.map((log) => (
                      <li
                        key={log.id}
                        className="flex items-center gap-2 rounded-lg border border-white/10 px-2 py-1.5"
                      >
                        {!readOnly ? (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(log.id)}
                            onChange={() => toggleLog(log.id)}
                            aria-label="기록 선택"
                            className="size-3.5 accent-[#A3E635]"
                          />
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white">
                            {formatLogDate(log.logged_at)} · {Number(log.distance_km).toFixed(1)}km
                          </p>
                        </div>
                        {readOnly ? (
                          <span className="text-[10px] text-white/55">
                            {board.shoes.find((shoe) => shoe.id === log.shoe_id)
                              ? shoeLabel(board.shoes.find((shoe) => shoe.id === log.shoe_id)!)
                              : '신발 미지정'}
                          </span>
                        ) : (
                          <ShoeAssignSelect
                            shoes={board.shoes}
                            value={log.shoe_id}
                            disabled={busy}
                            onChange={(shoeId) => void onLogShoeChange(log, shoeId)}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      <VisibleViewportModal
        open={dialogOpen}
        title={editing ? '러닝화 수정' : '러닝화 추가'}
        onClose={closeDialog}
      >
        {shoeForm}
      </VisibleViewportModal>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>러닝화 삭제</AlertDialogTitle>
            <AlertDialogDescription>
              이 러닝화를 삭제할까요? 연결된 러닝 기록은 유지됩니다.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>취소</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy || !deleting}
              className="bg-red-600 text-white hover:bg-red-600/90"
              onClick={(event) => {
                event.preventDefault()
                if (!deleting) return
                const shoeId = deleting.id
                void runShoeAction(
                  () => deleteMemberShoe({ memberId, shoeId }),
                  '러닝화를 삭제했습니다.',
                ).then((ok) => {
                  if (!ok) return
                  setDeleting(null)
                  setDialogOpen(false)
                  setEditing(null)
                })
              }}
            >
              삭제
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
