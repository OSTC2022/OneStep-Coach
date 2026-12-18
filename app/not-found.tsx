import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-[#070d18] px-4 text-center text-white">
      <p className="text-sm font-semibold tracking-wide text-[#AAFF00]">ONE STEP</p>
      <h1 className="mt-3 text-2xl font-bold">페이지를 찾을 수 없습니다</h1>
      <p className="mt-2 max-w-md text-sm text-white/65">
        요청하신 주소가 없거나 이동되었습니다.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex h-10 items-center rounded-md bg-[#AAFF00] px-4 text-sm font-semibold text-[#0A0A0A]"
      >
        홈으로 돌아가기
      </Link>
    </main>
  )
}
