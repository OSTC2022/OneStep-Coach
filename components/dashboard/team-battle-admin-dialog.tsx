'use client'

import { useEffect, useState, useTransition } from 'react'
import { toast } from 'sonner'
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
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  closeTeamBattleSeason,
  deleteTeamBattleSeason,
  listTeamBattleCoachMembers,
  listTeamBattleSeasonsForAdmin,
  saveTeamBattleSeason,
  searchTeamBattleMembers,
  setTeamBattleCoachMember,
} from '@/lib/actions/team-battle'
import type { TeamBattleSeason, TeamBattleStatus } from '@/lib/team-battle/types'

const EMPTY = {
  title: '',
  startDate: '',
  endDate: '',
  status: 'active' as TeamBattleStatus,
  coachTeamName: '코치팀',
  memberTeamName: '회원팀',
  coachTargetKm: '400',
  memberTargetKm: '1200',
  pledgeText: '',
}

export function TeamBattleAdminDialog({
  open,
  onOpenChange,
  currentSeasonId,
  onChanged,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentSeasonId: string | null
  onChanged: () => void
}) {
  const [seasons, setSeasons] = useState<TeamBattleSeason[]>([])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [coachMembers, setCoachMembers] = useState<Array<{ memberId: string; name: string }>>([])
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Array<{ memberId: string; name: string }>>([])
  const [pending, startTransition] = useTransition()
  const [deleteOpen, setDeleteOpen] = useState(false)

  async function loadSeasons(preferId?: string | null) {
    const rows = await listTeamBattleSeasonsForAdmin()
    setSeasons(rows)
    const wanted = preferId === undefined ? currentSeasonId : preferId
    const target = rows.find((row) => row.id === wanted) ?? rows[0] ?? null
    if (target) fillForm(target)
    else {
      setEditingId(null)
      setForm(EMPTY)
      setCoachMembers([])
    }
  }

  function fillForm(season: TeamBattleSeason) {
    setEditingId(season.id)
    setForm({
      title: season.title,
      startDate: season.start_date,
      endDate: season.end_date,
      status: season.status,
      coachTeamName: season.coach_team_name,
      memberTeamName: season.member_team_name,
      coachTargetKm: String(season.coach_target_km),
      memberTargetKm: String(season.member_target_km),
      pledgeText: season.pledge_text,
    })
    void listTeamBattleCoachMembers(season.id).then(setCoachMembers)
  }

  useEffect(() => {
    if (!open) return
    void loadSeasons(currentSeasonId).catch((error) => {
      toast.error(error instanceof Error ? error.message : '회차를 불러오지 못했습니다.')
    })
  }, [open, currentSeasonId])

  useEffect(() => {
    if (!open || query.trim().length < 1) {
      setHits([])
      return
    }
    const timer = window.setTimeout(() => {
      void searchTeamBattleMembers(query).then(setHits).catch(() => setHits([]))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [open, query])

  function save() {
    startTransition(async () => {
      const result = await saveTeamBattleSeason({
        id: editingId ?? undefined,
        title: form.title,
        startDate: form.startDate,
        endDate: form.endDate,
        status: form.status,
        coachTeamName: form.coachTeamName,
        memberTeamName: form.memberTeamName,
        coachTargetKm: Number(form.coachTargetKm),
        memberTargetKm: Number(form.memberTargetKm),
        pledgeText: form.pledgeText,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(editingId ? '회차를 수정했습니다.' : '회차를 저장했습니다.')
      await loadSeasons(result.id)
      onChanged()
    })
  }

  function closeSeason() {
    if (!editingId) return
    startTransition(async () => {
      const result = await closeTeamBattleSeason(editingId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success('회차를 마감하고 우승팀을 확정했습니다.')
      await loadSeasons(editingId)
      onChanged()
    })
  }

  function removeSeason() {
    if (!editingId) return
    startTransition(async () => {
      const result = await deleteTeamBattleSeason(editingId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setDeleteOpen(false)
      toast.success('회차를 삭제했습니다.')
      await loadSeasons(null)
      onChanged()
    })
  }

  function toggleCoach(memberId: string, name: string, included: boolean) {
    if (!editingId) {
      toast.error('먼저 회차를 저장해 주세요.')
      return
    }
    startTransition(async () => {
      const result = await setTeamBattleCoachMember(editingId, memberId, included)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setCoachMembers((current) =>
        included
          ? current.some((row) => row.memberId === memberId)
            ? current
            : [...current, { memberId, name }]
          : current.filter((row) => row.memberId !== memberId),
      )
      onChanged()
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>이겨라 팀전 회차 설정</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          회차를 누른 뒤 내용을 바꾸고 저장하면 수정됩니다.
        </p>

        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 text-[11px]"
            onClick={() => {
              setEditingId(null)
              setForm(EMPTY)
              setCoachMembers([])
            }}
          >
            새 회차
          </Button>
          {seasons.map((season) => (
            <Button
              key={season.id}
              type="button"
              size="sm"
              variant={editingId === season.id ? 'default' : 'outline'}
              className="h-7 text-[11px]"
              onClick={() => fillForm(season)}
            >
              {season.title}
            </Button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label>회차명</Label>
            <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div>
            <Label>시작일</Label>
            <Input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </div>
          <div>
            <Label>종료일</Label>
            <Input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </div>
          <div>
            <Label>코치팀 목표 km</Label>
            <Input value={form.coachTargetKm} onChange={(e) => setForm({ ...form, coachTargetKm: e.target.value })} />
          </div>
          <div>
            <Label>회원팀 목표 km</Label>
            <Input value={form.memberTargetKm} onChange={(e) => setForm({ ...form, memberTargetKm: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <Label>승리 공약</Label>
            <Input
              value={form.pledgeText}
              placeholder="회원팀 승리면 커피 쏩니다"
              onChange={(e) => setForm({ ...form, pledgeText: e.target.value })}
            />
          </div>
          <div>
            <Label>상태</Label>
            <select
              className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as TeamBattleStatus })}
            >
              <option value="upcoming">예정</option>
              <option value="active">진행</option>
              <option value="ended">종료</option>
            </select>
          </div>
        </div>

        <div className="flex gap-2">
          <Button type="button" size="sm" disabled={pending} onClick={save}>
            {editingId ? '수정 저장' : '저장'}
          </Button>
          {editingId ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={closeSeason}>
              마감 · 우승 확정
            </Button>
          ) : null}
          {editingId ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="border-red-500/40 text-red-200 hover:bg-red-500/10"
              disabled={pending}
              onClick={() => setDeleteOpen(true)}
            >
              삭제
            </Button>
          ) : null}
        </div>

        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>이 회차를 삭제할까요?</AlertDialogTitle>
              <AlertDialogDescription>
                회차 정보와 코치편 명단이 삭제되고, 역대 전적에서도 사라집니다.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={pending}>취소</AlertDialogCancel>
              <AlertDialogAction
                disabled={pending}
                className="bg-red-600 text-white hover:bg-red-500"
                onClick={(event) => {
                  event.preventDefault()
                  removeSeason()
                }}
              >
                삭제
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-medium">코치편 멤버</p>
          <Input
            value={query}
            placeholder="회원 이름 검색"
            onChange={(e) => setQuery(e.target.value)}
          />
          {hits.length > 0 ? (
            <ul className="max-h-32 space-y-1 overflow-y-auto">
              {hits.map((hit) => {
                const included = coachMembers.some((row) => row.memberId === hit.memberId)
                return (
                  <li key={hit.memberId} className="flex items-center justify-between text-sm">
                    <span>{hit.name}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      disabled={pending}
                      onClick={() => toggleCoach(hit.memberId, hit.name, !included)}
                    >
                      {included ? '제외' : '추가'}
                    </Button>
                  </li>
                )
              })}
            </ul>
          ) : null}
          <ul className="space-y-1">
            {coachMembers.map((row) => (
              <li key={row.memberId} className="flex items-center justify-between text-sm">
                <span>{row.name}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-[11px]"
                  disabled={pending}
                  onClick={() => toggleCoach(row.memberId, row.name, false)}
                >
                  제외
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  )
}
