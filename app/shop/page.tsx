import type { Metadata } from 'next'
import { ShopApp } from '@/components/shop/shop-app'
import { getShopCatalog } from '@/lib/actions/shop'

const TITLE = '원스텝 굿즈 샵 | 원스텝 트레이닝 센터'
const DESCRIPTION = '원스텝 굿즈를 살펴보고 센터 수령 또는 택배 배송으로 주문합니다.'

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: '/shop' },
}

export default async function ShopPage() {
  const catalog = await getShopCatalog()
  return (
    <ShopApp
      products={catalog.products}
      settings={catalog.settings}
      tableReady={catalog.tableReady}
      member={catalog.member}
    />
  )
}
