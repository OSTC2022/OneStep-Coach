import { redirect } from 'next/navigation'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import { getShopAdminData } from '@/lib/actions/shop-admin'
import { ShopAdmin } from '@/components/dashboard/shop-admin'

export default async function ShopAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const profile = await requireDashboardProfile()
  if (profile.role !== 'admin') redirect('/dashboard')

  const [data, params] = await Promise.all([getShopAdminData(), searchParams])
  const initialTab =
    params.tab === 'orders' || params.tab === 'settings' ? params.tab : 'products'

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">굿즈/주문 관리</h1>
        <p className="text-sm text-muted-foreground">
          원스텝 굿즈 상품, 재고, 주문 상태를 관리합니다.
        </p>
      </div>
      <ShopAdmin
        initialProducts={data.products}
        initialOrders={data.orders}
        initialSettings={data.settings}
        tableReady={data.tableReady}
        initialTab={initialTab}
      />
    </div>
  )
}
