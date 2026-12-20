import type { Metadata } from 'next'
import { CarbCalculator } from '@/components/carb-calculator/carb-calculator'

export const metadata: Metadata = {
  title: '체중관리',
  description: '원스텝 트레이닝센터 체중관리와 AI 다이어트 코치',
}

export default function CarbCalculatorPage() {
  return (
    <main className="min-h-dvh bg-[#070d18] px-3 py-6 text-foreground sm:px-4 sm:py-10">
      <CarbCalculator />
    </main>
  )
}
