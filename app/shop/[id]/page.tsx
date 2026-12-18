import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ShopApp } from '@/components/shop/shop-app'
import { getShopProduct } from '@/lib/actions/shop'

export const metadata: Metadata = {
  title: { absolute: '상품 상세 | 원스텝 굿즈 샵' },
}

export default async function ShopProductPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const data = await getShopProduct(id)
  if (data.tableReady && !data.product) notFound()

  return (
    <ShopApp
      products={data.product ? [data.product] : []}
      settings={data.settings}
      tableReady={data.tableReady}
      member={data.member}
      focusProductId={id}
    />
  )
}
