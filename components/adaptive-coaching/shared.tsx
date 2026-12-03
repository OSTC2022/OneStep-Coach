'use client'

import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { cn } from '@/lib/utils'
import { formatDuration, parseDuration } from '@/lib/adaptive-coaching/format'
import { HEALTH_LABELS } from '@/lib/adaptive-coaching/health'
import type { MemberHealth } from '@/lib/adaptive-coaching/types'

const STORAGE_PREFIX = 'onestep-ac:v1:'

/** localStorage 에만 저장되는 테스트용 상태 (서버/DB 저장 없음) */
export function usePersistentState<T>(
  key: string,
  initial: T | (() => T),
  enabled = true,
): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [value, setValue] = useState<T>(initial)
  const loaded = useRef(false)

  useEffect(() => {
    if (!enabled) return
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key)
      if (raw) setValue(JSON.parse(raw) as T)
    } catch {
      /* 저장값이 깨졌으면 기본값 유지 */
    }
    loaded.current = true
  }, [key, enabled])

  useEffect(() => {
    if (!enabled || !loaded.current) return
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value))
    } catch {
      /* 용량 초과 등은 무시 */
    }
  }, [key, value, enabled])

  const reset = () => {
    try {
      window.localStorage.removeItem(STORAGE_PREFIX + key)
    } catch {
      /* noop */
    }
  }
  return [value, setValue, reset]
}

export type SyncStatus = { state: 'idle' | 'saving' | 'saved' | 'error'; message?: string }

/**
 * DB 모드: 값이 바뀌면 잠시 뒤 "바뀐 항목만" 서버에 저장한다.
 * 실패하면 저장된 것으로 치지 않으므로 다음 변경/재시도 때 다시 보낸다.
 */
export function useDbSyncList<T>({
  enabled,
  items,
  initial,
  keyOf,
  save,
  onStatus,
  retryTick,
}: {
  enabled: boolean
  items: T[]
  initial: T[]
  keyOf: (item: T) => string
  save: (changed: T[], removedKeys: string[]) => Promise<{ ok: true } | { ok: false; error: string }>
  onStatus: (s: SyncStatus) => void
  retryTick: number
}) {
  const saved = useRef<Map<string, string> | null>(null)
  if (saved.current === null) {
    saved.current = new Map(initial.map((i) => [keyOf(i), JSON.stringify(i)]))
  }
  const saveRef = useRef(save)
  saveRef.current = save
  const statusRef = useRef(onStatus)
  statusRef.current = onStatus

  useEffect(() => {
    if (!enabled) return
    const map = saved.current!
    const timer = window.setTimeout(async () => {
      const changed = items.filter((i) => map.get(keyOf(i)) !== JSON.stringify(i))
      const currentKeys = new Set(items.map(keyOf))
      const removed = [...map.keys()].filter((k) => !currentKeys.has(k))
      if (changed.length === 0 && removed.length === 0) return
      statusRef.current({ state: 'saving' })
      try {
        const res = await saveRef.current(changed, removed)
        if (!res.ok) {
          statusRef.current({ state: 'error', message: res.error })
          return
        }
        for (const i of changed) map.set(keyOf(i), JSON.stringify(i))
        for (const k of removed) map.delete(k)
        statusRef.current({ state: 'saved' })
      } catch (e) {
        statusRef.current({ state: 'error', message: e instanceof Error ? e.message : '저장 실패' })
      }
    }, 700)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, items, retryTick])

  /** 서버에서 방금 만든 항목 등, 이미 저장된 것으로 표시 */
  return (item: T) => saved.current!.set(keyOf(item), JSON.stringify(item))
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('rounded-xl border border-border bg-card p-4 space-y-3', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h3 className="text-base font-semibold">{title}</h3>}
            {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  )
}

export function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: 'default' | 'warn' | 'danger' | 'good'
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-border bg-card p-3',
        tone === 'danger' && 'border-red-500/40',
        tone === 'warn' && 'border-yellow-500/40',
        tone === 'good' && 'border-primary/40',
      )}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  )
}

const HEALTH_CLASS: Record<MemberHealth, string> = {
  green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  yellow: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/40',
  red: 'bg-red-500/15 text-red-300 border-red-500/40',
  gray: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/40',
}
const HEALTH_DOT: Record<MemberHealth, string> = {
  green: 'bg-emerald-400',
  yellow: 'bg-yellow-400',
  red: 'bg-red-500',
  gray: 'bg-zinc-400',
}

export function HealthBadge({ health }: { health: MemberHealth }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        HEALTH_CLASS[health],
      )}
    >
      <span className={cn('size-1.5 rounded-full', HEALTH_DOT[health])} />
      {HEALTH_LABELS[health]}
    </span>
  )
}

export function Tag({
  children,
  tone = 'default',
}: {
  children: ReactNode
  tone?: 'default' | 'good' | 'warn' | 'danger' | 'info'
}) {
  const cls = {
    default: 'border-border bg-muted/40 text-muted-foreground',
    good: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    warn: 'border-yellow-500/40 bg-yellow-500/10 text-yellow-300',
    danger: 'border-red-500/40 bg-red-500/10 text-red-300',
    info: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  }[tone]
  return (
    <span className={cn('inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px]', cls)}>
      {children}
    </span>
  )
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex flex-col gap-1 text-xs', className)}>
      <span className="text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="text-[10px] text-muted-foreground/70">{hint}</span>}
    </label>
  )
}

const inputCls =
  'h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/40 disabled:opacity-50'

export function TextInput({
  value,
  onChange,
  placeholder,
  type = 'text',
  disabled,
}: {
  value: string | undefined
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  disabled?: boolean
}) {
  return (
    <input
      type={type}
      className={inputCls}
      value={value ?? ''}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/** 빈 값은 undefined (0 으로 만들지 않음) */
export function NumInput({
  value,
  onChange,
  step,
  min,
  max,
  placeholder,
  disabled,
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  step?: number
  min?: number
  max?: number
  placeholder?: string
  disabled?: boolean
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      className={inputCls}
      disabled={disabled}
      value={value ?? ''}
      step={step}
      min={min}
      max={max}
      placeholder={placeholder}
      onChange={(e) => {
        const raw = e.target.value
        if (raw === '') return onChange(undefined)
        const n = Number(raw)
        onChange(Number.isFinite(n) ? n : undefined)
      }}
    />
  )
}

/** mm:ss / h:mm:ss 입력. 포커스를 잃을 때 값을 확정한다. */
export function DurationInput({
  value,
  onChange,
  placeholder = 'mm:ss',
}: {
  value: number | undefined
  onChange: (v: number | undefined) => void
  placeholder?: string
}) {
  const [text, setText] = useState(value ? formatDuration(value) : '')
  const [invalid, setInvalid] = useState(false)
  useEffect(() => {
    setText(value ? formatDuration(value) : '')
    setInvalid(false)
  }, [value])
  return (
    <input
      className={cn(inputCls, invalid && 'border-red-500')}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text.trim() === '') {
          setInvalid(false)
          return onChange(undefined)
        }
        const parsed = parseDuration(text)
        if (parsed == null) return setInvalid(true)
        setInvalid(false)
        onChange(parsed)
      }}
    />
  )
}

export function NativeSelect<T extends string>({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: T | undefined | ''
  onChange: (v: T | undefined) => void
  options: readonly { value: T; label: string }[] | readonly T[]
  placeholder?: string
}) {
  const opts = (options as readonly (string | { value: T; label: string })[]).map((o) =>
    typeof o === 'string' ? { value: o as T, label: o } : o,
  )
  return (
    <select
      className={inputCls}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? undefined : (e.target.value as T))}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function CheckRow({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: ReactNode
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs">
      <input
        type="checkbox"
        className="size-3.5 accent-[#AAFF00]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warn' | 'danger'
  children: ReactNode
}) {
  const cls = {
    info: 'border-sky-500/30 bg-sky-500/5 text-sky-200',
    warn: 'border-yellow-500/30 bg-yellow-500/5 text-yellow-200',
    danger: 'border-red-500/30 bg-red-500/5 text-red-200',
  }[tone]
  return <div className={cn('rounded-lg border px-3 py-2 text-xs leading-relaxed', cls)}>{children}</div>
}

export function SmallButton({
  children,
  onClick,
  variant = 'default',
  disabled,
  title,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'default' | 'primary' | 'danger' | 'ghost'
  disabled?: boolean
  title?: string
}) {
  const cls = {
    default: 'border-border bg-muted/40 hover:bg-muted text-foreground',
    primary: 'border-primary bg-primary text-primary-foreground hover:opacity-90',
    danger: 'border-red-500/50 bg-red-500/10 text-red-300 hover:bg-red-500/20',
    ghost: 'border-transparent hover:bg-muted/50 text-muted-foreground',
  }[variant]
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center justify-center rounded-md border px-3 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40',
        cls,
      )}
    >
      {children}
    </button>
  )
}

export function MemberSelect({
  members,
  value,
  onChange,
}: {
  members: { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <select className={cn(inputCls, 'max-w-xs')} value={value} onChange={(e) => onChange(e.target.value)}>
      {members.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name}
        </option>
      ))}
    </select>
  )
}
