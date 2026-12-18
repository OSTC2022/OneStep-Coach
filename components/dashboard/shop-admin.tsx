'use client'

import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  saveShopProduct,
  saveShopSettings,
  setShopProductSoldOut,
  updateShopOrder,
  uploadShopProductImage,
} from '@/lib/actions/shop-admin'
import { formatShopPrice, productStockTotal } from '@/lib/shop/catalog'
import {
  SHOP_BADGES,
  SHOP_CATEGORIES,
  SHOP_ORDER_STATUSES,
  type ShopOrder,
  type ShopOrderStatus,
  type ShopProduct,
  type ShopSettings,
  type ShopVariant,
} from '@/lib/shop/types'
import { cn } from '@/lib/utils'

const EMPTY_VARIANTS: ShopVariant[] = [
  { size: 'S', color: '블랙', stock: 0 },
  { size: 'M', color: '블랙', stock: 0 },
  { size: 'L', color: '블랙', stock: 0 },
  { size: 'XL', color: '블랙', stock: 0 },
]

export function ShopAdmin({
  initialProducts,
  initialOrders,
  initialSettings,
  tableReady,
  initialTab = 'products',
}: {
  initialProducts: ShopProduct[]
  initialOrders: ShopOrder[]
  initialSettings: ShopSettings
  tableReady: boolean
  initialTab?: 'products' | 'orders' | 'settings'
}) {
  const [tab, setTab] = useState<'products' | 'orders' | 'settings'>(initialTab)
  const [products, setProducts] = useState(initialProducts)
  const [orders, setOrders] = useState(initialOrders)
  const [settings, setSettings] = useState(initialSettings)
  const [editing, setEditing] = useState<ShopProduct | null>(null)
  const [creating, setCreating] = useState(false)

  if (!tableReady) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        쇼핑몰 테이블이 아직 없습니다. Supabase SQL Editor에서{' '}
        <code>supabase/add-onestep-shop.sql</code>을 실행해 주세요.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['products', '상품 관리'],
            ['orders', '주문 관리'],
            ['settings', '입금·배송 설정'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'rounded-full border px-3 py-1.5 text-xs font-semibold',
              tab === id ? 'border-lime-400 bg-lime-400 text-black' : 'border-border',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'products' ? (
        <div className="space-y-3">
          <div className="flex justify-end">
            <Button type="button" onClick={() => setCreating(true)}>
              상품 등록
            </Button>
          </div>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">등록된 상품이 없습니다.</p>
          ) : (
            products.map((product) => (
              <div key={product.id} className="rounded-xl border border-border bg-card p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {product.category} · {formatShopPrice(product.price)} · 재고 {productStockTotal(product)}
                      {product.is_active ? '' : ' · 숨김'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => setEditing(product)}>
                      수정
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const result = await setShopProductSoldOut(product.id)
                        if (!result.ok) {
                          toast.error(result.error)
                          return
                        }
                        setProducts((rows) =>
                          rows.map((row) =>
                            row.id === product.id
                              ? {
                                  ...row,
                                  options: {
                                    variants: row.options.variants.map((variant) => ({
                                      ...variant,
                                      stock: 0,
                                    })),
                                  },
                                }
                              : row,
                          ),
                        )
                        toast.success('품절 처리했습니다.')
                      }}
                    >
                      품절
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : null}

      {tab === 'orders' ? (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <p className="text-sm text-muted-foreground">주문이 없습니다.</p>
          ) : (
            orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onUpdated={(next) =>
                  setOrders((rows) => rows.map((row) => (row.id === next.id ? next : row)))
                }
              />
            ))
          )}
        </div>
      ) : null}

      {tab === 'settings' ? (
        <form
          className="space-y-3 rounded-xl border border-border bg-card p-4"
          onSubmit={async (event) => {
            event.preventDefault()
            const result = await saveShopSettings(settings)
            if (!result.ok) {
              toast.error(result.error)
              return
            }
            toast.success('설정을 저장했습니다.')
          }}
        >
          <label className="block text-sm">
            은행명
            <Input
              className="mt-1"
              value={settings.bank_name}
              onChange={(event) => setSettings({ ...settings, bank_name: event.target.value })}
            />
          </label>
          <label className="block text-sm">
            계좌번호
            <Input
              className="mt-1"
              value={settings.bank_account}
              onChange={(event) => setSettings({ ...settings, bank_account: event.target.value })}
            />
          </label>
          <label className="block text-sm">
            예금주
            <Input
              className="mt-1"
              value={settings.bank_holder}
              onChange={(event) => setSettings({ ...settings, bank_holder: event.target.value })}
            />
          </label>
          <label className="block text-sm">
            택배 배송비(원)
            <Input
              className="mt-1"
              type="number"
              min={0}
              value={settings.shipping_fee}
              onChange={(event) =>
                setSettings({ ...settings, shipping_fee: Number(event.target.value) || 0 })
              }
            />
          </label>
          <Button type="submit">설정 저장</Button>
        </form>
      ) : null}

      {creating || editing ? (
        <ProductEditor
          product={editing}
          onClose={() => {
            setCreating(false)
            setEditing(null)
          }}
          onSaved={(product) => {
            setProducts((rows) => {
              const exists = rows.some((row) => row.id === product.id)
              return exists
                ? rows.map((row) => (row.id === product.id ? product : row))
                : [product, ...rows]
            })
            setCreating(false)
            setEditing(null)
          }}
        />
      ) : null}
    </div>
  )
}

function OrderCard({
  order,
  onUpdated,
}: {
  order: ShopOrder
  onUpdated: (order: ShopOrder) => void
}) {
  const [tracking, setTracking] = useState(order.tracking_number ?? '')
  const [saving, setSaving] = useState(false)

  async function patch(input: {
    status?: ShopOrderStatus
    trackingNumber?: string
    pickupChecked?: boolean
  }) {
    setSaving(true)
    const result = await updateShopOrder({ orderId: order.id, ...input })
    setSaving(false)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    onUpdated(result.order)
    toast.success('주문을 업데이트했습니다.')
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{order.order_no}</p>
          <p className="text-xs text-muted-foreground">
            {order.customer_name} · {order.phone} · {order.fulfillment === 'pickup' ? '현장 수령' : '택배'}
          </p>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{order.status}</span>
      </div>
      <p className="text-sm">
        {order.items.map((item) => `${item.name} ${item.size}/${item.color}×${item.quantity}`).join(', ')}
      </p>
      <p className="text-sm font-semibold">{formatShopPrice(order.total_amount)}</p>
      {order.fulfillment === 'delivery' ? (
        <p className="text-xs text-muted-foreground">
          {order.address} {order.address_detail}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {SHOP_ORDER_STATUSES.map((status) => (
          <Button
            key={status}
            type="button"
            size="sm"
            variant={order.status === status ? 'default' : 'outline'}
            disabled={saving}
            onClick={() => void patch({ status })}
          >
            {status}
          </Button>
        ))}
      </div>
      {order.fulfillment === 'delivery' ? (
        <div className="flex gap-2">
          <Input
            value={tracking}
            onChange={(event) => setTracking(event.target.value)}
            placeholder="송장번호"
          />
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => void patch({ trackingNumber: tracking, status: '준비/발송완료' })}
          >
            송장 저장
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={saving || order.pickup_checked}
          onClick={() => void patch({ pickupChecked: true, status: '수령완료' })}
        >
          {order.pickup_checked ? '현장 수령 완료' : '현장 수령 체크'}
        </Button>
      )}
    </div>
  )
}

function ProductEditor({
  product,
  onClose,
  onSaved,
}: {
  product: ShopProduct | null
  onClose: () => void
  onSaved: (product: ShopProduct) => void
}) {
  const [name, setName] = useState(product?.name ?? '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [price, setPrice] = useState(String(product?.price ?? ''))
  const [originalPrice, setOriginalPrice] = useState(
    product?.original_price != null ? String(product.original_price) : '',
  )
  const [category, setCategory] = useState(product?.category ?? '상의')
  const [badge, setBadge] = useState(product?.badge ?? '')
  const [isActive, setIsActive] = useState(product?.is_active ?? true)
  const [sortOrder, setSortOrder] = useState(String(product?.sort_order ?? 0))
  const [images, setImages] = useState<string[]>(product?.images ?? [])
  const [variants, setVariants] = useState<ShopVariant[]>(
    product?.options.variants.length ? product.options.variants : EMPTY_VARIANTS,
  )
  const [saving, setSaving] = useState(false)

  const sizes = useMemo(() => [...new Set(variants.map((variant) => variant.size))], [variants])

  async function handleUpload(file: File) {
    const formData = new FormData()
    formData.set('file', file)
    const result = await uploadShopProductImage(formData)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setImages((rows) => [...rows, result.url].slice(0, 8))
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center">
      <div className="max-h-[90svh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-background p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{product ? '상품 수정' : '상품 등록'}</h2>
          <Button type="button" variant="ghost" onClick={onClose}>
            닫기
          </Button>
        </div>
        <div className="space-y-3">
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="상품명" />
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="상품 설명"
          />
          <div className="grid grid-cols-2 gap-2">
            <Input value={price} onChange={(event) => setPrice(event.target.value)} placeholder="판매가" />
            <Input
              value={originalPrice}
              onChange={(event) => setOriginalPrice(event.target.value)}
              placeholder="정가(선택)"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={category}
              onChange={(event) => setCategory(event.target.value as typeof category)}
            >
              {SHOP_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
              value={badge}
              onChange={(event) => setBadge(event.target.value)}
            >
              <option value="">배지 없음</option>
              {SHOP_BADGES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value)}
              placeholder="정렬 순서"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
              />
              판매 중
            </label>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">이미지</p>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void handleUpload(file)
                event.target.value = ''
              }}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {images.map((src) => (
                <button
                  key={src}
                  type="button"
                  className="relative h-16 w-16 overflow-hidden rounded-md border"
                  onClick={() => setImages((rows) => rows.filter((item) => item !== src))}
                >
                  <img src={src} alt="" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">옵션별 재고</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setVariants((rows) => [...rows, { size: 'FREE', color: '기본', stock: 0 }])
                }
              >
                옵션 추가
              </Button>
            </div>
            <div className="space-y-2">
              {variants.map((variant, index) => (
                <div key={`${variant.size}-${variant.color}-${index}`} className="grid grid-cols-3 gap-2">
                  <Input
                    value={variant.size}
                    onChange={(event) =>
                      setVariants((rows) =>
                        rows.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, size: event.target.value } : row,
                        ),
                      )
                    }
                    placeholder="사이즈"
                  />
                  <Input
                    value={variant.color}
                    onChange={(event) =>
                      setVariants((rows) =>
                        rows.map((row, rowIndex) =>
                          rowIndex === index ? { ...row, color: event.target.value } : row,
                        ),
                      )
                    }
                    placeholder="컬러"
                  />
                  <Input
                    type="number"
                    min={0}
                    value={variant.stock}
                    onChange={(event) =>
                      setVariants((rows) =>
                        rows.map((row, rowIndex) =>
                          rowIndex === index
                            ? { ...row, stock: Math.max(0, Number(event.target.value) || 0) }
                            : row,
                        ),
                      )
                    }
                    placeholder="재고"
                  />
                </div>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">사이즈 예: {sizes.join(', ') || 'S/M/L/XL'}</p>
          </div>

          <Button
            type="button"
            className="w-full"
            disabled={saving}
            onClick={async () => {
              setSaving(true)
              const result = await saveShopProduct({
                id: product?.id,
                name,
                description,
                price: Number(price) || 0,
                originalPrice: originalPrice ? Number(originalPrice) : null,
                images,
                category,
                variants,
                badge: badge || null,
                isActive,
                sortOrder: Number(sortOrder) || 0,
              })
              setSaving(false)
              if (!result.ok) {
                toast.error(result.error)
                return
              }
              toast.success('상품을 저장했습니다.')
              onSaved(result.product)
            }}
          >
            {saving ? '저장 중...' : '저장'}
          </Button>
        </div>
      </div>
    </div>
  )
}
