import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '강사 수업',
  robots: { index: false, follow: false },
}

export default function CoachDayLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className="min-h-[100dvh] bg-zinc-50 text-zinc-900">
      <div className="mx-auto w-full max-w-lg px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </div>
    </div>
  )
}
