import Link from 'next/link'

export default function ShopNotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-[#0A0F14] px-4 text-center text-white">
      <p className="text-sm text-[#A3E635]">ONE STEP SHOP</p>
      <h1 className="mt-2 text-2xl font-black">상품을 찾을 수 없습니다</h1>
      <Link href="/shop" className="mt-4 text-sm text-white/70 underline">
        굿즈 샵으로 돌아가기
      </Link>
    </main>
  )
}
