'use client'

import { Suspense, useActionState, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { setPasswordAfterInvite } from '@/lib/actions/auth'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { BrandPulseAppIcon } from '@/components/brand/brand-pulse-mark'

const PASSWORD_OTP_TYPES = ['recovery', 'invite', 'magiclink', 'email', 'signup'] as const
type PasswordOtpType = (typeof PASSWORD_OTP_TYPES)[number]

function isPasswordOtpType(value: string | null): value is PasswordOtpType {
  return Boolean(value && (PASSWORD_OTP_TYPES as readonly string[]).includes(value))
}

function SetPasswordShell({
  children,
}: {
  children: ReactNode
}) {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-primary/10 via-background to-background" />

      <Card className="w-full max-w-md relative z-10 border-border/50 bg-card/80 backdrop-blur-sm">
        <CardHeader className="space-y-4 text-center">
          <BrandPulseAppIcon className="mx-auto h-20 w-20 translate-y-2" />
          <div>
            <CardTitle className="text-2xl font-bold">비밀번호 설정</CardTitle>
            <CardDescription className="text-muted-foreground">
              앱 로그인에 사용할 비밀번호를 입력해주세요.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  )
}

function PasswordFields({
  password,
  passwordConfirm,
  disabled,
  onPasswordChange,
  onPasswordConfirmChange,
}: {
  password?: string
  passwordConfirm?: string
  disabled: boolean
  onPasswordChange?: (value: string) => void
  onPasswordConfirmChange?: (value: string) => void
}) {
  const controlled = onPasswordChange != null

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="password">
          새 비밀번호 <span className="text-destructive">*</span>
        </Label>
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="8자 이상"
          minLength={8}
          required
          disabled={disabled}
          className="bg-input border-border"
          {...(controlled
            ? {
                value: password ?? '',
                onChange: (event) => onPasswordChange(event.target.value),
              }
            : {})}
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
          minLength={8}
          required
          disabled={disabled}
          className="bg-input border-border"
          {...(controlled
            ? {
                value: passwordConfirm ?? '',
                onChange: (event) => onPasswordConfirmChange?.(event.target.value),
              }
            : {})}
        />
      </div>
    </>
  )
}

function SessionSetPasswordForm() {
  const [state, formAction, isPending] = useActionState(setPasswordAfterInvite, null)

  useEffect(() => {
    if (state?.error) {
      toast.error('비밀번호 설정 실패', { description: state.error })
    }
  }, [state])

  return (
    <form action={formAction} className="space-y-4">
      <PasswordFields disabled={isPending} />
      <Button
        type="submit"
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
        disabled={isPending}
      >
        {isPending ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            저장 중...
          </>
        ) : (
          '비밀번호 저장'
        )}
      </Button>
    </form>
  )
}

function TokenSetPasswordForm({
  tokenHash,
  type,
}: {
  tokenHash: string
  type: PasswordOtpType
}) {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (password.length < 8) {
      setError('비밀번호는 8자 이상이어야 합니다.')
      return
    }
    if (password !== passwordConfirm) {
      setError('비밀번호가 일치하지 않습니다.')
      return
    }

    setIsPending(true)
    try {
      const supabase = createClient()
      // 페이지 로드 시에는 호출하지 않는다. 제출 시에만 1회용 토큰을 검증한다.
      const { error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type,
      })
      if (verifyError) {
        setError('링크가 만료되었거나 유효하지 않습니다. 관리자에게 새 링크를 요청해주세요.')
        return
      }

      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        setError(updateError.message)
        return
      }

      toast.success('비밀번호를 저장했습니다. 새 비밀번호로 로그인해주세요.')
      await supabase.auth.signOut()
      router.replace('/auth/login')
      router.refresh()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '비밀번호 저장에 실패했습니다.'
      setError(message)
    } finally {
      setIsPending(false)
    }
  }

  useEffect(() => {
    if (error) {
      toast.error('비밀번호 설정 실패', { description: error })
    }
  }, [error])

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
      <PasswordFields
        password={password}
        passwordConfirm={passwordConfirm}
        disabled={isPending}
        onPasswordChange={setPassword}
        onPasswordConfirmChange={setPasswordConfirm}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button
        type="submit"
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
        disabled={isPending}
      >
        {isPending ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            저장 중...
          </>
        ) : (
          '비밀번호 저장'
        )}
      </Button>
    </form>
  )
}

function SetPasswordPageInner() {
  const searchParams = useSearchParams()
  const tokenHash = searchParams.get('token_hash')?.trim() ?? ''
  const typeParam = searchParams.get('type')
  const type = isPasswordOtpType(typeParam) ? typeParam : 'recovery'

  return (
    <SetPasswordShell>
      {tokenHash ? (
        <TokenSetPasswordForm tokenHash={tokenHash} type={type} />
      ) : (
        <SessionSetPasswordForm />
      )}
    </SetPasswordShell>
  )
}

export default function SetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center p-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <SetPasswordPageInner />
    </Suspense>
  )
}
