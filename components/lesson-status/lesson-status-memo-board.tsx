'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { format, parseISO } from 'date-fns'
import { ko } from 'date-fns/locale'
import {
  Loader2,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  createStaffMemoNote,
  deleteStaffMemoNote,
  listStaffMemoNotes,
  updateStaffMemoNote,
  type StaffMemoNote,
} from '@/lib/actions/staff-memo-notes'
import {
  searchMembersForPickerCached,
  type MemberPickerOption,
} from '@/lib/actions/members'
import {
  filterSortMembersForPicker,
  matchKoreanNameSearch,
} from '@/lib/korean-search'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

const EMPTY_NOTES: StaffMemoNote[] = []

interface LessonStatusMemoBoardProps {
  initialNotes?: StaffMemoNote[]
  migrationWarning?: string
  triggerClassName?: string
  triggerLabel?: string
  onNotesChange?: (notes: StaffMemoNote[]) => void
  /** @deprecated 자동 재오픈이 페이지 끊김을 유발해 무시됨 */
  persistOpen?: boolean
  /** 마운트 시 바로 열기 (헤더 → 수업현황 진입용) */
  defaultOpen?: boolean
}

function formatNoteTime(value: string) {
  try {
    return format(parseISO(value), 'M/d HH:mm', { locale: ko })
  } catch {
    return ''
  }
}

export function LessonStatusMemoBoard({
  initialNotes = EMPTY_NOTES,
  migrationWarning,
  triggerClassName,
  triggerLabel = '알림장',
  onNotesChange,
  defaultOpen = false,
}: LessonStatusMemoBoardProps) {
  // 마운트 즉시 open=true 하면 Radix Dialog가 트리거 교체 클릭과 경합해 터질 수 있음
  const [open, setOpen] = useState(false)
  const [notes, setNotes] = useState<StaffMemoNote[]>(initialNotes)
  const [search, setSearch] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [bodyInput, setBodyInput] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [remoteMatches, setRemoteMatches] = useState<MemberPickerOption[]>([])
  const [searchOpen, setSearchOpen] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [isPending, startTransition] = useTransition()
  const didAutoOpenRef = useRef(false)

  function replaceNotes(next: StaffMemoNote[], syncParent = true) {
    setNotes(next)
    // 열기 새로고침 때는 부모(수업현황 전체) 리렌더를 피한다
    if (syncParent) onNotesChange?.(next)
  }

  useEffect(() => {
    setNotes(initialNotes)
  }, [initialNotes])

  useEffect(() => {
    if (migrationWarning) {
      toast.warning('DB 마이그레이션 필요', { description: migrationWarning })
    }
  }, [migrationWarning])

  useEffect(() => {
    if (!defaultOpen || didAutoOpenRef.current) return
    didAutoOpenRef.current = true
    const timer = window.setTimeout(() => {
      setOpen(true)
      refreshNotesQuietly()
    }, 60)
    return () => window.clearTimeout(timer)
    // refreshNotesQuietly는 매 렌더 재생성 — defaultOpen 최초 1회만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultOpen])

  useEffect(() => {
    const q = nameInput.trim()
    if (q.length < 1) {
      setRemoteMatches([])
      setIsSearching(false)
      return
    }

    let cancelled = false
    setIsSearching(true)
    const timer = window.setTimeout(() => {
      void searchMembersForPickerCached(q)
        .then((rows) => {
          if (cancelled) return
          setRemoteMatches(rows)
          setIsSearching(false)
        })
        .catch(() => {
          if (!cancelled) setIsSearching(false)
        })
    }, 120)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [nameInput])

  const suggestions = useMemo(() => {
    const q = nameInput.trim()
    if (!q) return []
    return filterSortMembersForPicker(remoteMatches, q, { limit: 10 })
  }, [remoteMatches, nameInput])

  const filteredNotes = useMemo(() => {
    const q = search.trim()
    if (!q) return notes
    return notes.filter(
      (note) =>
        matchKoreanNameSearch(note.member_name, q) ||
        note.body.toLowerCase().includes(q.toLowerCase()),
    )
  }, [notes, search])

  function resetForm() {
    setEditingId(null)
    setNameInput('')
    setBodyInput('')
    setSelectedMemberId(null)
    setRemoteMatches([])
    setSearchOpen(false)
  }

  function startEdit(note: StaffMemoNote) {
    setEditingId(note.id)
    setNameInput(note.member_name)
    setBodyInput(note.body)
    setSelectedMemberId(note.member_id)
    setSearchOpen(false)
  }

  function pickMember(member: MemberPickerOption) {
    setSelectedMemberId(member.id)
    setNameInput(member.name)
    setSearchOpen(false)
  }

  function handleSubmit() {
    const memberName = nameInput.trim()
    const body = bodyInput.trim()
    if (!memberName) {
      toast.error('이름을 입력해주세요.')
      return
    }
    if (!body) {
      toast.error('메모 내용을 입력해주세요.')
      return
    }

    startTransition(async () => {
      if (editingId) {
        const result = await updateStaffMemoNote(editingId, {
          memberId: selectedMemberId,
          memberName,
          body,
        })
        if (result.error) {
          toast.error('메모 수정 실패', { description: result.error })
          return
        }
        if (result.data) {
          replaceNotes(
            notes
              .map((item) => (item.id === result.data!.id ? result.data! : item))
              .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
          )
        }
        toast.success('메모를 수정했습니다.')
      } else {
        const result = await createStaffMemoNote({
          memberId: selectedMemberId,
          memberName,
          body,
        })
        if (result.error) {
          toast.error('메모 등록 실패', { description: result.error })
          return
        }
        if (result.data) {
          replaceNotes([result.data, ...notes])
        }
        toast.success('알림장에 추가했습니다.')
      }
      resetForm()
    })
  }

  function handleDelete(id: string) {
    if (!window.confirm('이 메모를 삭제할까요?')) return
    startTransition(async () => {
      const result = await deleteStaffMemoNote(id)
      if (result.error) {
        toast.error('메모 삭제 실패', { description: result.error })
        return
      }
      replaceNotes(notes.filter((item) => item.id !== id))
      if (editingId === id) resetForm()
      toast.success('메모를 삭제했습니다.')
    })
  }

  function refreshNotesQuietly() {
    // 이미 서버에서 받은 initialNotes가 있으면 재조회하지 않음 (깜박임·끊김 방지)
    if (initialNotes.length > 0) return
    startTransition(async () => {
      try {
        const result = await listStaffMemoNotes()
        if (result.error) {
          toast.error('알림장 불러오기 실패', { description: result.error })
          return
        }
        replaceNotes(result.data, false)
        if (result.warning) {
          toast.warning('DB 마이그레이션 필요', { description: result.warning })
        }
      } catch (error) {
        console.error('refreshNotesQuietly:', error)
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) refreshNotesQuietly()
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn('h-8 text-xs', triggerClassName)}
        >
          <NotebookPen className="mr-1 h-3.5 w-3.5" aria-hidden />
          {triggerLabel}
          {notes.length > 0 ? (
            <span className="ml-1 rounded-sm bg-muted px-1 text-[10px] tabular-nums text-foreground">
              {notes.length}
            </span>
          ) : null}
        </Button>
      </DialogTrigger>

      <DialogContent
        mobileSheet
        className="flex max-h-[min(90dvh,720px)] w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden bg-background p-0 sm:max-w-md"
      >
        <DialogHeader className="shrink-0 border-b border-border/70 bg-muted/25 px-4 py-3 text-left">
          <DialogTitle className="flex items-center gap-2 text-base">
            <NotebookPen className="h-4 w-4 text-primary" aria-hidden />
            스태프 알림장
          </DialogTitle>
          <DialogDescription className="text-[11px]">
            초성으로 이름 검색 · 예: ㅇㅎ → 이현
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="메모 검색"
              className="h-9 pl-8 text-sm"
            />
          </div>

          <div className="space-y-2 rounded-md border border-border/70 p-3">
            <div className="relative">
              <Input
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value)
                  setSelectedMemberId(null)
                  setSearchOpen(true)
                }}
                onFocus={() => setSearchOpen(true)}
                placeholder="이름"
                className="h-9 text-sm"
              />
              {searchOpen && (suggestions.length > 0 || isSearching) ? (
                <div className="absolute z-20 mt-1 max-h-40 w-full overflow-y-auto rounded-md border bg-popover shadow-md">
                  {isSearching ? (
                    <p className="px-3 py-2 text-xs text-muted-foreground">
                      검색 중…
                    </p>
                  ) : (
                    suggestions.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        className="flex w-full px-3 py-2 text-left text-sm hover:bg-muted"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => pickMember(member)}
                      >
                        {member.name}
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
            <Textarea
              value={bodyInput}
              onChange={(e) => setBodyInput(e.target.value)}
              placeholder="메모 내용"
              className="min-h-[72px] text-sm"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                className="h-8"
                disabled={isPending}
                onClick={handleSubmit}
              >
                {isPending ? (
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
                ) : editingId ? (
                  <Pencil className="mr-1 h-3.5 w-3.5" />
                ) : (
                  <Plus className="mr-1 h-3.5 w-3.5" />
                )}
                {editingId ? '수정' : '추가'}
              </Button>
              {editingId ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8"
                  onClick={resetForm}
                >
                  취소
                </Button>
              ) : null}
            </div>
          </div>

          <ul className="space-y-2">
            {filteredNotes.length === 0 ? (
              <li className="rounded-md border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                등록된 메모가 없습니다.
              </li>
            ) : (
              filteredNotes.map((note) => (
                <li
                  key={note.id}
                  className="rounded-md border border-border/70 px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {note.member_name}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-foreground/90">
                        {note.body}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatNoteTime(note.updated_at)}
                      </p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => startEdit(note)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        onClick={() => handleDelete(note.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  )
}
