import type { ReactNode } from 'react'
import Link from 'next/link'
import { BRAND } from '@/lib/brand-site/content'
import './brand-site.css'

function PolicySection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold tracking-tight text-[color:var(--bs-off)] sm:text-lg">
        {title}
      </h2>
      <div className="space-y-3 text-sm leading-relaxed text-white/75 sm:text-[15px]">
        {children}
      </div>
    </section>
  )
}

function BulletList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-[color:var(--bs-lime)]">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  )
}

const CONTACT_EMAIL = 'contact@onesteptc.com'
const CONTACT_EMAIL_LINK_CLASS =
  'text-[color:var(--bs-lime)] underline underline-offset-2 hover:opacity-80'

export function PrivacyPolicyPage() {
  return (
    <div className="brand-site min-h-[100dvh]">
      <header className="border-b border-white/10">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link
            href="/"
            className="bs-display text-sm tracking-[0.18em] text-[color:var(--bs-lime)] no-underline"
          >
            {BRAND.name}
          </Link>
          <nav className="flex items-center gap-3 text-xs text-white/60">
            <a href="#english" className="hover:text-[color:var(--bs-lime)]">
              English
            </a>
            <span aria-hidden className="text-white/25">
              |
            </span>
            <a href="#korean" className="hover:text-[color:var(--bs-lime)]">
              한국어
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="bs-display mb-3 text-[11px] tracking-[0.28em] text-[color:var(--bs-lime)]">
          LEGAL
        </p>
        <h1 className="bs-ko-display text-[clamp(1.75rem,5vw,2.5rem)] text-[color:var(--bs-off)]">
          Privacy Policy
          <span className="mt-2 block text-[clamp(1.15rem,3.5vw,1.5rem)] text-white/80">
            개인정보처리방침
          </span>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-white/60">
          OneStep Coach / ONE STEP TRAINING CENTER — public policy for members and
          third-party app reviewers (including Garmin Connect API).
        </p>

        <article
          id="english"
          className="mt-10 scroll-mt-8 space-y-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-8"
        >
          <header className="space-y-2 border-b border-white/10 pb-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[color:var(--bs-lime)]">
              English Version
            </p>
            <h2 className="text-xl font-semibold text-[color:var(--bs-off)] sm:text-2xl">
              Privacy Policy – OneStep Coach (One Step Training Center)
            </h2>
            <p className="text-sm text-white/55">Effective Date: December 16, 2026</p>
          </header>

          <p>
            One Step Training Center (&quot;we&quot;, &quot;our&quot;, or &quot;the Center&quot;)
            operates the OneStep Coach web application (https://onesteptc.com). This Privacy
            Policy explains how we collect, use, store, and protect personal information and
            fitness data—including data obtained through the Garmin Connect API—when you use
            our service.
          </p>

          <PolicySection title="1. Information We Collect">
            <p>
              We collect only the minimum information necessary to provide coaching and
              mileage challenge features:
            </p>
            <BulletList
              items={[
                'Account Information: Name, email address, phone number, and training program membership details.',
                'Garmin Connect Data (Optional, with User Consent): When you voluntarily connect your Garmin account via OAuth2, we receive running and workout activity data (such as activity type, start time, duration, distance, and pace) from Garmin Connect.',
              ]}
            />
          </PolicySection>

          <PolicySection title="2. How We Use Your Information">
            <BulletList
              items={[
                'Tracking attendance, training progress, and personal best records.',
                'Automatically updating your running mileage challenge progress and member rankings within OneStep Coach.',
                'Providing personalized coaching feedback by One Step Training Center coaches.',
              ]}
            />
          </PolicySection>

          <PolicySection title="3. Data Sharing and Third Parties">
            <p>
              We do not sell, rent, or trade your personal information or Garmin data to any
              third parties. Data is stored securely using encrypted infrastructure (HTTPS/TLS
              in transit and access-controlled database storage) solely for operating OneStep
              Coach.
            </p>
            <p>
              To operate the service we use the following data processors (sub-processors). They
              process data only under our instructions and applicable contracts:
            </p>
            <BulletList
              items={[
                'Vercel Inc. — web application hosting and edge delivery for https://onesteptc.com.',
                'Supabase (Postgres database and authentication) — account credentials, membership records, and stored fitness/activity data.',
              ]}
            />
          </PolicySection>

          <PolicySection title="4. Data Retention and Deletion (Disconnecting Garmin)">
            <BulletList
              items={[
                'We retain your activity data only while your OneStep Coach membership is active or until you request deletion.',
                'You may disconnect your Garmin account at any time through your OneStep Coach account settings or via your Garmin Connect account settings (Account Information > Manage Connected Apps).',
                'Upon disconnection or deletion request, we immediately stop receiving new data from Garmin and delete stored OAuth tokens and synced activity records upon request.',
              ]}
            />
          </PolicySection>

          <PolicySection title="5. Your Rights (Access, Correction, Deletion, Export, Withdraw Consent)">
            <p>
              Subject to applicable law, you may request to access, correct, delete, or export
              your personal data, and to withdraw consent for optional processing (including
              Garmin Connect linking), by contacting us using the details below. We will respond
              within a reasonable period. You may also disconnect Garmin at any time from OneStep
              Coach or Garmin Connect settings, which stops further data collection from Garmin.
            </p>
          </PolicySection>

          <PolicySection title="6. Contact Us">
            <BulletList
              items={[
                'Organization: One Step Training Center',
                'Representative: Kyojik Lee',
                'Address: 3F, 393 Osan-ro, Osan-si, Gyeonggi-do, 18115, Republic of Korea',
                'Phone: +82-31-375-6163',
                <>
                  Email:{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className={CONTACT_EMAIL_LINK_CLASS}>
                    {CONTACT_EMAIL}
                  </a>
                </>,
              ]}
            />
          </PolicySection>
        </article>

        <article
          id="korean"
          className="mt-8 scroll-mt-8 space-y-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-8"
        >
          <header className="space-y-2 border-b border-white/10 pb-5">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[color:var(--bs-lime)]">
              국문 버전
            </p>
            <h2 className="text-xl font-semibold text-[color:var(--bs-off)] sm:text-2xl">
              개인정보처리방침 – 원스텝 코치 (원스텝 트레이닝 센터)
            </h2>
            <p className="text-sm text-white/55">시행일: 2026년 12월 16일</p>
          </header>

          <p>
            원스텝 트레이닝 센터(이하 &quot;센터&quot;)는 원스텝 코치 웹앱(https://onesteptc.com)
            이용자의 개인정보 및 운동 기록(Garmin Connect API 연동 데이터 포함)을 안전하게
            보호하기 위해 다음과 같이 개인정보처리방침을 공개합니다.
          </p>

          <PolicySection title="1. 수집하는 항목">
            <BulletList
              items={[
                '회원 기본 정보: 이름, 이메일, 연락처, 수강 프로그램 및 출석 정보',
                '가민 커넥트(Garmin Connect) 연동 정보(선택): 회원이 직접 가민 계정 연동을 동의(OAuth2)한 경우에 한해 러닝·운동 활동 요약 데이터(운동 종목, 시작 시각, 운동 시간, 거리, 페이스 등)를 수집합니다.',
              ]}
            />
          </PolicySection>

          <PolicySection title="2. 이용 목적">
            <BulletList
              items={[
                '수업 출석 및 개인 운동 기록 관리',
                '원스텝 러닝 마일리지 챌린지 자동 집계 및 회원 랭킹 반영',
                '담당 코치의 맞춤형 훈련 피드백 제공',
              ]}
            />
          </PolicySection>

          <PolicySection title="3. 제3자 제공 및 보관">
            <p>
              센터는 회원의 개인정보 및 가민 운동 데이터를 외부에 판매하거나 제3자에게
              제공하지 않습니다. 모든 데이터는 암호화된 통신(HTTPS) 및 접근 제어가 적용된
              보안 환경에서 보관됩니다.
            </p>
            <p>
              서비스 운영을 위해 아래 데이터 처리 업체(수탁자)를 이용하며, 이들은 센터의
              지시와 계약 범위 내에서만 처리합니다.
            </p>
            <BulletList
              items={[
                'Vercel Inc. — 웹 애플리케이션 호스팅 및 https://onesteptc.com 제공',
                'Supabase — 데이터베이스·인증 (회원 계정, 수강·출석, 운동 기록 등 저장)',
              ]}
            />
          </PolicySection>

          <PolicySection title="4. 연동 해제 및 데이터 삭제">
            <BulletList
              items={[
                '회원은 언제든지 원스텝 코치 설정 또는 가민 커넥트 계정 설정(연결된 앱 관리)에서 연동을 해제할 수 있습니다.',
                '연동 해제 또는 삭제 요청 시 추가 데이터 수신을 즉시 중단하며, 보관된 연동 토큰 및 기록은 지체 없이 파기합니다.',
              ]}
            />
          </PolicySection>

          <PolicySection title="5. 정보주체 권리 (열람·정정·삭제·내보내기·동의 철회)">
            <p>
              회원은 관련 법령에 따라 본인 개인정보의 열람, 정정, 삭제, 데이터 내보내기(access,
              correct, delete, export) 및 선택적 처리(가민 연동 포함)에 대한 동의 철회를
              아래 문의처로 요청할 수 있습니다. 센터는 합리적인 기간 내에 처리합니다. 가민
              연동은 원스텝 코치 또는 가민 커넥트 설정에서 언제든지 해제할 수 있으며, 해제 시
              가민으로부터의 추가 수집이 중단됩니다.
            </p>
          </PolicySection>

          <PolicySection title="6. 개인정보 보호책임자 및 문의처">
            <BulletList
              items={[
                '상호: 원스텝 트레이닝 센터',
                '대표자: 이교직',
                '주소: 경기도 오산시 오산로 393, 3층 (우편번호 18115)',
                '전화: 031-375-6163',
                <>
                  이메일:{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className={CONTACT_EMAIL_LINK_CLASS}>
                    {CONTACT_EMAIL}
                  </a>
                </>,
              ]}
            />
          </PolicySection>
        </article>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-sm text-white/50">
          <p>© {new Date().getFullYear()} {BRAND.fullName}</p>
          <Link href="/" className="text-[color:var(--bs-lime)] hover:underline">
            홈으로 돌아가기
          </Link>
        </footer>
      </main>
    </div>
  )
}
