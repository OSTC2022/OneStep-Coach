export default function ShopLoading() {
  return (
    <main className="min-h-svh bg-[#0A0F14] px-4 py-8 text-white">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="aspect-[3/4] animate-pulse rounded-2xl bg-white/5" />
        ))}
      </div>
    </main>
  )
}
