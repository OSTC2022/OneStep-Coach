import { getInstructors } from '@/lib/actions/instructors'
import { getPublicApplicationForEnroll } from '@/lib/actions/public-applications'
import { requireMemberManager } from '@/lib/auth/member-access'
import { MemberForm } from '@/components/members/member-form'
import { applicationProgramLabel } from '@/lib/public-applications'

function ageFromApplication(value: string | null): number | undefined {
  const trimmed = value?.trim() ?? ''
  if (!/^\d{1,4}$/.test(trimmed)) return undefined
  const numeric = Number(trimmed)
  if (trimmed.length === 4 && numeric >= 1920 && numeric <= new Date().getFullYear()) {
    return new Date().getFullYear() - numeric
  }
  if (numeric > 0 && numeric < 120) return numeric
  return undefined
}

export default async function NewMemberPage({
  searchParams,
}: {
  searchParams: Promise<{ application?: string }>
}) {
  await requireMemberManager()
  const instructors = await getInstructors({ isActive: true })
  const params = await searchParams
  const application = params.application
    ? await getPublicApplicationForEnroll(params.application).catch(() => null)
    : null

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">회원 추가</h1>
        <p className="text-muted-foreground">
          {application
            ? `${application.name} 신청 정보를 불러왔습니다. 확인 후 등록해 주세요.`
            : '이름만 입력해도 등록할 수 있습니다.'}
        </p>
      </div>

      <MemberForm
        instructors={instructors}
        applicationId={application?.id ?? null}
        initial={
          application
            ? {
                name: application.name,
                phone: application.phone,
                age: ageFromApplication(application.birth_year_or_age),
                gender:
                  application.gender === 'male' || application.gender === 'female'
                    ? application.gender
                    : null,
                sport:
                  application.program_type === 'youth_athlete'
                    ? '육상'
                    : '성인 러닝',
                goal: applicationProgramLabel(application.program_type),
                injury_history: application.injury_history ?? '',
                memo: [
                  application.recent_record ? `최근 기록: ${application.recent_record}` : '',
                  application.running_experience
                    ? `러닝 경험: ${application.running_experience}`
                    : '',
                  application.preferred_time ? `희망 시간: ${application.preferred_time}` : '',
                ]
                  .filter(Boolean)
                  .join('\n'),
              }
            : undefined
        }
      />
    </div>
  )
}
