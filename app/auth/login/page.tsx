'use client'

import { Suspense, useEffect, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import { requestPasswordReset, signIn } from '@/lib/actions/auth'
import {
  getSafeNextPath,
  isEventShareNextPath,
} from '@/lib/auth/safe-next-path'
import { BirthDateInput } from '@/components/members/birth-date-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { PhoneInput } from '@/components/ui/phone-input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Checkbox } from '@/components/ui/checkbox'
import { MemberGenderField } from '@/components/members/member-gender-field'
import { BrandPulseAppIcon } from '@/components/brand/brand-pulse-mark'
import {
  LOGIN_IDENTIFIER_STORAGE_KEY,
  REMEMBER_ME_STORAGE_KEY,
} from '@/lib/auth/remember-me'
import type { PublicSignUpMemberType } from '@/lib/auth/public-signup'
import type { MemberGender } from '@/lib/running-league/ranking-gender'

type SignUpResult = {
  error?: string
  success?: boolean
  loginIdentifier?: string
}

function LoginPageInner() {
  const searchParams = useSearchParams()
  const nextPath = getSafeNextPath(searchParams.get('next'), '')
  const fromEventShare = isEventShareNextPath(nextPath)
  const initialTab = searchParams.get('tab') === 'signup' ? 'signup' : 'login'
  const [tab, setTab] = useState(initialTab)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [signUpBirthDate, setSignUpBirthDate] = useState('')
  const [signUpMemberType, setSignUpMemberType] =
    useState<PublicSignUpMemberType>('student')
  const [signUpPhone, setSignUpPhone] = useState('')
  const [signUpParentPhone, setSignUpParentPhone] = useState('')
  const [signUpGender, setSignUpGender] = useState<MemberGender | null>(null)
  const [loginEmail, setLoginEmail] = useState('')
  const [rememberMe, setRememberMe] = useState(true)
  const [resetEmail, setResetEmail] = useState('')
  const [loginState, setLoginState] = useState<{
    error?: string
    redirectTo?: string
  } | null>(null)
  const [loginPending, setLoginPending] = useState(false)
  const [signUpPending, setSignUpPending] = useState(false)
  const [resetState, setResetState] = useState<{
    error?: string
    success?: boolean
    message?: string
  } | null>(null)
  const [resetPending, setResetPending] = useState(false)

  async function handleLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loginPending) return
    setLoginPending(true)
    setLoginState(null)

    const form = event.currentTarget
    const formData = new FormData(form)
    formData.set('remember_me', rememberMe ? 'on' : '')
    let navigating = false

    try {
      const result = await signIn(null, formData)
      if (result?.redirectTo) {
        try {
          if (rememberMe) {
            localStorage.setItem(REMEMBER_ME_STORAGE_KEY, '1')
            localStorage.setItem(LOGIN_IDENTIFIER_STORAGE_KEY, loginEmail.trim())
          } else {
            localStorage.setItem(REMEMBER_ME_STORAGE_KEY, '0')
            localStorage.removeItem(LOGIN_IDENTIFIER_STORAGE_KEY)
          }
        } catch {
          // ignore storage errors
        }
        navigating = true
        window.location.assign(result.redirectTo)
        return
      }
      if (result?.error) {
        setLoginState(result)
      }
    } catch (error) {
      if (isRedirectError(error)) {
        navigating = true
        window.location.assign('/dashboard')
        return
      }
      console.error('[login] signIn failed', error)
      setLoginState({
        error:
          '로그인 처리 중 오류가 발생했습니다. Wi-Fi 연결을 확인한 뒤 다시 시도해주세요.',
      })
    } finally {
      if (!navigating) {
        setLoginPending(false)
      }
    }
  }

  async function handleSignUpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (signUpPending) return

    const form = event.currentTarget
    const password = (form.elements.namedItem('password') as HTMLInputElement)
      ?.value
    const passwordConfirm = (
      form.elements.namedItem('password_confirm') as HTMLInputElement
    )?.value

    if (!signUpBirthDate) {
      toast.error('회원가입 실패', {
        description: '생년월일을 yymmdd 형식(6자리)으로 입력해주세요.',
      })
      return
    }
    if (!password || password.length < 8) {
      toast.error('회원가입 실패', {
        description: '비밀번호는 8자 이상이어야 합니다.',
      })
      return
    }
    if (password !== passwordConfirm) {
      toast.error('회원가입 실패', {
        description: '비밀번호가 일치하지 않습니다.',
      })
      return
    }
    if (signUpMemberType === 'adult' && !signUpGender) {
      toast.error('회원가입 실패', {
        description: '성별을 선택해주세요.',
      })
      return
    }

    setSignUpPending(true)
    try {
      const formData = new FormData(form)
      formData.set('birth_date', signUpBirthDate)
      formData.set('phone', signUpPhone)
      formData.set('parent_phone', signUpParentPhone)
      formData.set('member_type', signUpMemberType)
      if (signUpGender) {
        formData.set('gender', signUpGender)
      }
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        body: formData,
        credentials: 'same-origin',
      })

      let result: SignUpResult | null = null
      try {
        result = (await response.json()) as SignUpResult
      } catch {
        result = null
      }

      if (!response.ok || !result) {
        toast.error('회원가입 실패', {
          description:
            result?.error ?? '요청에 실패했습니다. 잠시 후 다시 시도해주세요.',
        })
        return
      }

      if (result.error) {
        toast.error('회원가입 실패', { description: result.error })
        return
      }

      if (result.success) {
        const loginId = result.loginIdentifier
        form.reset()
        setSignUpBirthDate('')
        setSignUpPhone('')
        setSignUpParentPhone('')
        setSignUpMemberType('student')
        setSignUpGender(null)
        setTab('login')
        toast.success('가입 신청이 완료되었습니다.', {
          description: loginId
            ? `관리자 승인 후 로그인하세요. 로그인 ID: ${loginId}`
            : '관리자 승인 후 로그인할 수 있습니다.',
          duration: 10000,
        })
      }
    } catch {
      toast.error('회원가입 실패', {
        description: '네트워크 오류가 발생했습니다. Wi-Fi 연결을 확인해주세요.',
      })
    } finally {
      setSignUpPending(false)
    }
  }

  async function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (resetPending) return
    setResetPending(true)
    setResetState(null)
    try {
      const formData = new FormData(event.currentTarget)
      const result = await requestPasswordReset(null, formData)
      setResetState(result)
    } catch {
      setResetState({ error: '요청 처리 중 오류가 발생했습니다.' })
    } finally {
      setResetPending(false)
    }
  }

  useEffect(() => {
    try {
      const savedRemember = localStorage.getItem(REMEMBER_ME_STORAGE_KEY)
      if (savedRemember === '0') {
        setRememberMe(false)
        return
      }
      if (savedRemember === '1') {
        setRememberMe(true)
        const savedLogin = localStorage.getItem(LOGIN_IDENTIFIER_STORAGE_KEY)
        if (savedLogin) {
          setLoginEmail(savedLogin)
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [])

  useEffect(() => {
    if (loginState?.error) {
      toast.error('로그인 실패', { description: loginState.error })
    }
  }, [loginState])

  useEffect(() => {
    if (resetState?.error) {
      toast.error('비밀번호 찾기 실패', { description: resetState.error })
    }
    if (resetState?.success) {
      toast.success('재설정 메일 발송', {
        description: resetState.message,
        duration: 10000,
      })
      setShowForgotPassword(false)
    }
  }, [resetState])

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#090909] p-4">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_70%_20%,rgba(181,255,0,0.12),transparent_55%),repeating-linear-gradient(-12deg,transparent,transparent_18px,rgba(181,255,0,0.035)_18px,rgba(181,255,0,0.035)_19px)]" />

      <Card className="relative z-10 w-full max-w-md gap-0 rounded-none border-0 bg-transparent py-0 shadow-none">
        <CardHeader className="space-y-5 px-0 pb-8 text-left">
          <BrandPulseAppIcon className="h-12 w-12" />
          <div className="space-y-3">
            <p
              className="text-[11px] tracking-[0.28em] text-[#b5ff00]"
              style={{ fontFamily: 'var(--font-geist-sans), sans-serif' }}
            >
              ONE STEP
            </p>
            <CardTitle
              className="text-[clamp(1.6rem,7vw,2.2rem)] font-extrabold uppercase leading-[0.98] tracking-tight text-[#f5f5f0]"
              style={{ fontFamily: 'var(--font-geist-sans), sans-serif' }}
            >
              Built to run.
              <br />
              Trained to grow.
            </CardTitle>
            <CardDescription className="text-sm text-white/55">
              원스텝 트레이닝 센터
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <Tabs
            value={tab}
            onValueChange={(value) => {
              setTab(value)
              setShowForgotPassword(false)
              setResetEmail('')
              if (value !== 'signup') {
                setSignUpBirthDate('')
                setSignUpPhone('')
                setSignUpParentPhone('')
                setSignUpMemberType('student')
              }
            }}
            className="w-full"
          >
            <TabsList className="mb-6 grid h-auto w-full grid-cols-2 rounded-none border-b border-white/15 bg-transparent p-0">
              {['login', 'signup'].map((value) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="rounded-none border-0 border-b-2 border-transparent bg-transparent py-2.5 text-white/50 shadow-none data-[state=active]:border-[#b5ff00] data-[state=active]:bg-transparent data-[state=active]:text-[#b5ff00] data-[state=active]:shadow-none dark:data-[state=active]:border-transparent dark:data-[state=active]:border-b-[#b5ff00] dark:data-[state=active]:bg-transparent dark:data-[state=active]:text-[#b5ff00]"
                >
                  {value === 'login' ? '로그인' : '회원가입'}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="login">
              {showForgotPassword ? (
                <form
                  key="password-reset-form"
                  onSubmit={handleResetSubmit}
                  className="space-y-4"
                  autoComplete="off"
                >
                  <p className="text-sm text-muted-foreground">
                    가입 시 등록한 이메일 또는 로그인 ID를 입력하면 비밀번호 재설정
                    링크를 보내드립니다.
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor="reset-email">이메일 또는 로그인 ID</Label>
                    <Input
                      id="reset-email"
                      name="identifier"
                      type="text"
                      inputMode="email"
                      placeholder="example@email.com"
                      value={resetEmail}
                      onChange={(event) => setResetEmail(event.target.value)}
                      required
                      disabled={resetPending}
                      className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                      autoComplete="email"
                    />
                  </div>
                  <Button
                    type="submit"
                    className="w-full"
                    variant="secondary"
                    disabled={resetPending}
                  >
                    {resetPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        발송 중...
                      </>
                    ) : (
                      '재설정 링크 보내기'
                    )}
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail('')
                      setShowForgotPassword(false)
                    }}
                    className="w-full text-center text-xs text-muted-foreground hover:text-foreground hover:underline"
                  >
                    로그인으로 돌아가기
                  </button>
                </form>
              ) : (
                <form key="login-form" onSubmit={handleLoginSubmit} className="space-y-4">
                  {nextPath ? (
                    <input type="hidden" name="next" value={nextPath} />
                  ) : null}
                  {fromEventShare ? (
                    <p className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                      이벤트 공유 링크로 들어왔습니다. 로그인하면 해당 화면으로 이동합니다.
                    </p>
                  ) : null}
                  <div className="space-y-2">
                    <Label htmlFor="login-email">이메일 또는 로그인 ID</Label>
                    <Input
                      id="login-email"
                      name="email"
                      type="text"
                      inputMode="email"
                      placeholder="admin@example.com"
                      value={loginEmail}
                      onChange={(event) => setLoginEmail(event.target.value)}
                      required
                      disabled={loginPending}
                      className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                      autoComplete="username"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="login-password">비밀번호</Label>
                      <button
                        type="button"
                        onClick={() => {
                          setResetEmail(loginEmail)
                          setShowForgotPassword(true)
                        }}
                        className="text-[11px] text-muted-foreground hover:text-primary hover:underline"
                      >
                        비밀번호를 잊으셨나요?
                      </button>
                    </div>
                    <Input
                      id="login-password"
                      name="password"
                      type="password"
                      placeholder="••••••••"
                      required
                      disabled={loginPending}
                      className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                      autoComplete="current-password"
                    />
                  </div>
                  <label
                    htmlFor="remember-me"
                    className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground"
                  >
                    <Checkbox
                      id="remember-me"
                      checked={rememberMe}
                      onCheckedChange={(checked) => setRememberMe(checked === true)}
                      disabled={loginPending}
                    />
                    <span>자동 로그인 (이 기기 최대 90일)</span>
                  </label>
                  <Button
                    type="submit"
                    className="h-11 w-full rounded-none bg-[#b5ff00] font-bold tracking-wide text-black hover:bg-[#b5ff00]/90"
                    disabled={loginPending}
                  >
                    {loginPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        로그인 중...
                      </>
                    ) : (
                      '로그인'
                    )}
                  </Button>
                </form>
              )}
            </TabsContent>

            <TabsContent value="signup" className="space-y-5">
              <section
                aria-label="일반 러너 안내"
                className="rounded-2xl border border-[#A3E635]/30 bg-[#0A0F14] p-4 text-left"
              >
                <p className="text-[10px] font-semibold tracking-[0.18em] text-[#A3E635]">
                  CREWONE
                </p>
                <p className="mt-1.5 text-sm font-bold leading-snug text-[#F5F5F0] break-keep">
                  원스텝 트레이닝 센터 회원 전용이에요
                </p>
                <p className="mt-1 text-xs leading-relaxed text-white/55 break-keep">
                  센터 회원이 아니신가요? 일반 러너라면 무료 러닝 커뮤니티
                  크루원에서 바로 시작하세요.
                </p>
                <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a
                    href="https://crewone.co.kr/?from=onestep-signup"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center justify-center rounded-xl bg-[#A3E635] px-3 text-xs font-bold text-black transition-colors hover:bg-[#A3E635]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A3E635]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0A0F14]"
                  >
                    크루원으로 무료 이동 →
                  </a>
                  <Link
                    href="/apply"
                    className="inline-flex h-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.03] px-3 text-xs font-semibold text-[#F5F5F0] transition-colors hover:border-[#A3E635]/40 hover:text-[#A3E635] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A3E635]/40"
                  >
                    체험·상담 신청
                  </Link>
                </div>
              </section>
              <div className="flex items-center gap-3 text-[11px] font-medium text-white/40">
                <span className="h-px flex-1 bg-white/10" />
                센터 회원 가입
                <span className="h-px flex-1 bg-white/10" />
              </div>
              <form onSubmit={handleSignUpSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="full_name">
                    이름 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="full_name"
                    name="full_name"
                    placeholder="홍길동"
                    required
                    minLength={2}
                    disabled={signUpPending}
                    className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                  />
                </div>
                <BirthDateInput
                  id="signup-birth_date"
                  value={signUpBirthDate}
                  onChange={setSignUpBirthDate}
                  required
                />
                <input type="hidden" name="birth_date" value={signUpBirthDate} />
                <input type="hidden" name="member_type" value={signUpMemberType} />
                <div className="space-y-2">
                  <Label>회원 유형</Label>
                  <RadioGroup
                    value={signUpMemberType}
                    onValueChange={(value) => {
                      setSignUpMemberType(value as PublicSignUpMemberType)
                      if (value === 'student') {
                        setSignUpGender(null)
                      }
                    }}
                    className="grid grid-cols-2 gap-2"
                    disabled={signUpPending}
                  >
                    <label
                      htmlFor="signup-type-student"
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
                    >
                      <RadioGroupItem value="student" id="signup-type-student" />
                      학생
                    </label>
                    <label
                      htmlFor="signup-type-adult"
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
                    >
                      <RadioGroupItem value="adult" id="signup-type-adult" />
                      성인
                    </label>
                  </RadioGroup>
                </div>
                {signUpMemberType === 'adult' ? (
                  <MemberGenderField
                    value={signUpGender}
                    onChange={setSignUpGender}
                    required
                    disabled={signUpPending}
                    name="gender"
                  />
                ) : null}
                <div className="space-y-2">
                  <Label htmlFor="signup-phone">
                    개인 연락처 <span className="text-destructive">*</span>
                  </Label>
                  <PhoneInput
                    id="signup-phone"
                    value={signUpPhone}
                    onChange={setSignUpPhone}
                    placeholder="010-1234-5678"
                    required
                    disabled={signUpPending}
                    className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signup-parent-phone">
                    보호자 연락처{' '}
                    {signUpMemberType === 'student' ? (
                      <span className="text-destructive">*</span>
                    ) : (
                      <span className="text-xs text-muted-foreground">(선택)</span>
                    )}
                  </Label>
                  <PhoneInput
                    id="signup-parent-phone"
                    value={signUpParentPhone}
                    onChange={setSignUpParentPhone}
                    placeholder="010-9876-5432"
                    required={signUpMemberType === 'student'}
                    disabled={signUpPending}
                    className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="signup-email">
                    이메일 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="signup-email"
                    name="email"
                    type="email"
                    placeholder="example@email.com"
                    required
                    disabled={signUpPending}
                    className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                    autoComplete="email"
                  />
                </div>
                <input type="hidden" name="role" value="member" />
                <div className="space-y-2">
                  <Label htmlFor="signup-password">
                    비밀번호 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="signup-password"
                    name="password"
                    type="password"
                    placeholder="8자 이상"
                    required
                    minLength={8}
                    disabled={signUpPending}
                    className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                    autoComplete="new-password"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password_confirm">
                    비밀번호 확인 <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="password_confirm"
                    name="password_confirm"
                    type="password"
                    placeholder="8자 이상"
                    required
                    minLength={8}
                    disabled={signUpPending}
                    className="h-11 rounded-none border-white/15 bg-white/[0.04] focus-visible:border-primary"
                    autoComplete="new-password"
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  가입 후 관리자 승인이 있어야 로그인할 수 있습니다.
                </p>
                <Button
                  type="submit"
                  className="h-11 w-full rounded-none bg-[#b5ff00] font-bold tracking-wide text-black hover:bg-[#b5ff00]/90"
                  disabled={signUpPending}
                >
                  {signUpPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      가입 신청 중...
                    </>
                  ) : (
                    '가입 신청'
                  )}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
      <p className="relative z-10 mt-6 text-center text-sm text-muted-foreground">
        <Link
          href="/home"
          className="underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          공식 홈페이지 보기
        </Link>
      </p>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center p-4">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      }
    >
      <LoginPageInner />
    </Suspense>
  )
}
