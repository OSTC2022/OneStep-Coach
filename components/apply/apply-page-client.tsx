'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { submitPublicApplication } from '@/lib/actions/public-applications'
import {
  PUBLIC_APPLICATION_PROGRAMS,
  isPaidProgram,
  type ApplicationProgramType,
} from '@/lib/public-applications'
import { formatKoreanPhoneInput } from '@/lib/phone-format'
import { cn } from '@/lib/utils'

const GENDERS = [
  { id: 'male', label: '남' },
  { id: 'female', label: '여' },
] as const

export function ApplyPageClient({
  initialProgram,
  initialRecord,
  initialExperience = '',
}: {
  initialProgram: ApplicationProgramType | null
  initialRecord: string
  initialExperience?: string
}) {
  const [program, setProgram] = useState<ApplicationProgramType | null>(initialProgram)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [birthYearOrAge, setBirthYearOrAge] = useState('')
  const [gender, setGender] = useState('')
  const [runningExperience, setRunningExperience] = useState(initialExperience)
  const [recentRecord, setRecentRecord] = useState(initialRecord)
  const [injuryHistory, setInjuryHistory] = useState('')
  const [preferredTime, setPreferredTime] = useState('')
  const [agreedPrivacy, setAgreedPrivacy] = useState(false)
  const [agreedWaiver, setAgreedWaiver] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [doneProgram, setDoneProgram] = useState<ApplicationProgramType | null>(null)

  const selected = useMemo(
    () => PUBLIC_APPLICATION_PROGRAMS.find((item) => item.id === program) ?? null,
    [program],
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!program) {
      setError('신청 프로그램을 선택해 주세요.')
      return
    }
    setSubmitting(true)
    setError('')
    const result = await submitPublicApplication({
      programType: program,
      name,
      phone,
      birthYearOrAge,
      gender,
      runningExperience,
      recentRecord,
      injuryHistory,
      preferredTime,
      agreedPrivacy,
      agreedWaiver,
    })
    setSubmitting(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setDoneProgram(program)
  }

  return (
    <main className="min-h-svh bg-[#0A0F14] text-white">
      <div className="mx-auto w-full max-w-xl px-4 py-8 pb-32 max-sm:pr-16 sm:py-12 sm:pb-28">
        <p className="text-xs font-semibold tracking-[0.18em] text-[#A3E635]">ONE STEP TRAINING CENTER</p>
        <h1 className="mt-2 text-3xl font-black leading-tight">수강 및 체험 신청</h1>
        <p className="mt-3 text-sm leading-relaxed text-white/75">
          전 국가대표 이교직 코치가 직접 상담하고 훈련 방향을 안내합니다.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-white/65">
          경기도 오산시 오산로 393, 3층 · 오산·동탄 여울공원 야외 훈련
        </p>

        {doneProgram ? (
          <section className="mt-8 rounded-2xl border border-[#A3E635]/40 bg-[#A3E635]/10 px-4 py-6">
            <h2 className="text-xl font-black text-[#A3E635]">신청이 접수되었습니다!</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/85">
              이교직 코치가 확인 후 문자로 안내드릴게요.
            </p>
            {isPaidProgram(doneProgram) ? (
              <p className="mt-3 text-sm leading-relaxed text-white/75">
                마라톤 대비반과 체험 레슨은 입금이 확인되면 최종 확정됩니다. 안내 문자를 받은 뒤 입금해 주세요.
              </p>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-white/75">
                상담 신청은 확인 후 가능한 시간으로 연락드립니다.
              </p>
            )}
          </section>
        ) : (
          <form className="mt-8 space-y-6" onSubmit={(event) => void handleSubmit(event)}>
            <section className="space-y-2">
              <h2 className="text-sm font-bold text-[#A3E635]">신청 프로그램</h2>
              <div className="grid gap-2">
                {PUBLIC_APPLICATION_PROGRAMS.map((item) => {
                  const active = program === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setProgram(item.id)}
                      className={cn(
                        'rounded-2xl border px-4 py-3 text-left transition-colors',
                        active
                          ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                          : 'border-white/15 bg-white/[0.03] hover:border-[#A3E635]/50',
                      )}
                    >
                      <p className="text-sm font-black">{item.title}</p>
                      <p className={cn('mt-1 text-xs leading-relaxed', active ? 'text-[#0A0F14]/80' : 'text-white/65')}>
                        {item.detail}
                      </p>
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="space-y-3">
              <Field label="이름" value={name} onChange={setName} required />
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-white/70">연락처</span>
                <input
                  value={phone}
                  onChange={(event) => setPhone(formatKoreanPhoneInput(event.target.value))}
                  inputMode="tel"
                  required
                  className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm outline-none focus:border-[#A3E635]"
                  placeholder="010-0000-0000"
                />
              </label>
              <Field
                label="출생연도 또는 나이"
                value={birthYearOrAge}
                onChange={setBirthYearOrAge}
                placeholder="예: 1994 또는 32"
              />
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-white/70">성별</span>
                <div className="grid grid-cols-2 gap-2">
                  {GENDERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setGender(item.id)}
                      className={cn(
                        'h-11 rounded-xl border text-sm font-semibold',
                        gender === item.id
                          ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0F14]'
                          : 'border-white/15 bg-white/5',
                      )}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              <Field
                label="러닝 경험"
                value={runningExperience}
                onChange={setRunningExperience}
                placeholder="예: 주 2회, 처음 시작"
              />
              <Field
                label="최근 기록 (선택)"
                value={recentRecord}
                onChange={setRecentRecord}
                placeholder="예: 10K 50:00"
              />
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-white/70">부상 부위 및 건강 주의사항</span>
                <textarea
                  value={injuryHistory}
                  onChange={(event) => setInjuryHistory(event.target.value)}
                  rows={3}
                  className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-[#A3E635]"
                  placeholder="없으면 없음이라고 적어 주세요"
                />
              </label>
              <Field
                label="상담·체험 희망 시간대"
                value={preferredTime}
                onChange={setPreferredTime}
                placeholder="예: 평일 저녁, 토요일 오전"
              />
            </section>

            <section className="space-y-3 rounded-2xl border border-white/10 px-4 py-4">
              <label className="flex items-start gap-2 text-sm leading-relaxed">
                <input
                  type="checkbox"
                  checked={agreedPrivacy}
                  onChange={(event) => setAgreedPrivacy(event.target.checked)}
                  className="mt-1"
                  required
                />
                <span>
                  개인정보 수집·이용에 동의합니다.{' '}
                  <Link href="/privacy" className="font-semibold text-[#A3E635] underline">
                    개인정보처리방침
                  </Link>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm leading-relaxed">
                <input
                  type="checkbox"
                  checked={agreedWaiver}
                  onChange={(event) => setAgreedWaiver(event.target.checked)}
                  className="mt-1"
                  required
                />
                <span>
                  훈련 중 안전수칙을 지키고, 기존 질환·부상을 알리지 않아 생긴 문제에 대한 책임 면책에 동의합니다.
                </span>
              </label>
            </section>

            {selected ? (
              <p className="text-xs text-white/55">선택: {selected.title}</p>
            ) : null}
            {error ? <p className="text-sm font-semibold text-red-300">{error}</p> : null}

            <button
              type="submit"
              disabled={submitting}
              className="h-12 w-full rounded-full bg-[#A3E635] text-sm font-black text-[#0A0F14] disabled:opacity-60"
            >
              {submitting ? '접수 중…' : '신청하기'}
            </button>
          </form>
        )}
      </div>
    </main>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  required?: boolean
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-white/70">{label}</span>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required={required}
        placeholder={placeholder}
        className="h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm outline-none focus:border-[#A3E635]"
      />
    </label>
  )
}
