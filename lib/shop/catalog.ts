import {
  SHOP_BADGES,
  SHOP_CATEGORIES,
  SHOP_ORDER_STATUSES,
  type ShopBadge,
  type ShopCategory,
  type ShopOrder,
  type ShopOrderItem,
  type ShopOrderStatus,
  type ShopProduct,
  type ShopProductOptions,
  type ShopSettings,
  type ShopVariant,
} from '@/lib/shop/types'

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  bank_name: '',
  bank_account: '',
  bank_holder: '',
  shipping_fee: 3000,
}

export function formatShopPrice(value: number): string {
  return `${Math.max(0, Math.round(value)).toLocaleString('ko-KR')}원`
}

export function isShopCategory(value: string): value is ShopCategory {
  return (SHOP_CATEGORIES as readonly string[]).includes(value)
}

export function isShopBadge(value: string): value is ShopBadge {
  return (SHOP_BADGES as readonly string[]).includes(value)
}

export function isShopOrderStatus(value: string): value is ShopOrderStatus {
  return (SHOP_ORDER_STATUSES as readonly string[]).includes(value)
}

export function parseShopVariants(raw: unknown): ShopVariant[] {
  const source =
    raw && typeof raw === 'object' && Array.isArray((raw as ShopProductOptions).variants)
      ? (raw as ShopProductOptions).variants
      : Array.isArray(raw)
        ? raw
        : []

  const variants: ShopVariant[] = []
  for (const item of source) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const size = String(row.size ?? '').trim() || 'FREE'
    const color = String(row.color ?? '').trim() || '기본'
    const stock = Number(row.stock)
    variants.push({
      size,
      color,
      stock: Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0,
    })
  }
  return variants
}

export function parseShopProduct(row: Record<string, unknown>): ShopProduct | null {
  const id = String(row.id ?? '')
  const name = String(row.name ?? '').trim()
  const category = String(row.category ?? '')
  if (!id || !name || !isShopCategory(category)) return null

  const badgeRaw = row.badge == null ? null : String(row.badge)
  const images = Array.isArray(row.images)
    ? row.images.map((item) => String(item)).filter(Boolean)
    : []

  return {
    id,
    name,
    description: String(row.description ?? ''),
    price: Math.max(0, Math.round(Number(row.price) || 0)),
    original_price:
      row.original_price == null || row.original_price === ''
        ? null
        : Math.max(0, Math.round(Number(row.original_price) || 0)),
    images,
    category,
    options: { variants: parseShopVariants(row.options) },
    badge: badgeRaw && isShopBadge(badgeRaw) ? badgeRaw : null,
    is_active: row.is_active !== false,
    sort_order: Math.round(Number(row.sort_order) || 0),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  }
}

export function parseShopSettings(row: Record<string, unknown> | null): ShopSettings {
  if (!row) return DEFAULT_SHOP_SETTINGS
  return {
    bank_name: String(row.bank_name ?? '').trim(),
    bank_account: String(row.bank_account ?? '').trim(),
    bank_holder: String(row.bank_holder ?? '').trim(),
    shipping_fee: Math.max(0, Math.round(Number(row.shipping_fee) || 0)),
  }
}

export function parseShopOrderItems(raw: unknown): ShopOrderItem[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    const productId = String(row.productId ?? row.product_id ?? '')
    const name = String(row.name ?? '').trim()
    const quantity = Math.max(0, Math.floor(Number(row.quantity) || 0))
    if (!productId || !name || quantity <= 0) return []
    return [
      {
        productId,
        name,
        image: row.image ? String(row.image) : null,
        size: String(row.size ?? 'FREE'),
        color: String(row.color ?? '기본'),
        quantity,
        unitPrice: Math.max(0, Math.round(Number(row.unitPrice ?? row.unit_price) || 0)),
      },
    ]
  })
}

export function parseShopOrder(row: Record<string, unknown>): ShopOrder | null {
  const id = String(row.id ?? '')
  const status = String(row.status ?? '')
  const fulfillment = String(row.fulfillment ?? '')
  if (!id || !isShopOrderStatus(status)) return null
  if (fulfillment !== 'pickup' && fulfillment !== 'delivery') return null

  return {
    id,
    order_no: String(row.order_no ?? ''),
    user_id: row.user_id ? String(row.user_id) : null,
    member_id: row.member_id ? String(row.member_id) : null,
    lookup_token: String(row.lookup_token ?? ''),
    customer_name: String(row.customer_name ?? ''),
    phone: String(row.phone ?? ''),
    depositor_name: String(row.depositor_name ?? ''),
    request_note: row.request_note ? String(row.request_note) : null,
    fulfillment,
    address: row.address ? String(row.address) : null,
    address_detail: row.address_detail ? String(row.address_detail) : null,
    shipping_fee: Math.max(0, Math.round(Number(row.shipping_fee) || 0)),
    items: parseShopOrderItems(row.items),
    subtotal: Math.max(0, Math.round(Number(row.subtotal) || 0)),
    total_amount: Math.max(0, Math.round(Number(row.total_amount) || 0)),
    status,
    tracking_number: row.tracking_number ? String(row.tracking_number) : null,
    pickup_checked: Boolean(row.pickup_checked),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  }
}

export function variantKey(size: string, color: string): string {
  return `${size}::${color}`
}

export function findVariant(
  product: ShopProduct,
  size: string,
  color: string,
): ShopVariant | null {
  return (
    product.options.variants.find(
      (variant) => variant.size === size && variant.color === color,
    ) ?? null
  )
}

export function productStockTotal(product: ShopProduct): number {
  return product.options.variants.reduce((sum, variant) => sum + variant.stock, 0)
}

export function isProductSoldOut(product: ShopProduct): boolean {
  return productStockTotal(product) <= 0
}

export function uniqueSizes(product: ShopProduct): string[] {
  return [...new Set(product.options.variants.map((variant) => variant.size))]
}

export function uniqueColors(product: ShopProduct, size?: string): string[] {
  return [
    ...new Set(
      product.options.variants
        .filter((variant) => (size ? variant.size === size : true))
        .map((variant) => variant.color),
    ),
  ]
}

export function discountPercent(product: ShopProduct): number | null {
  if (!product.original_price || product.original_price <= product.price) return null
  return Math.round((1 - product.price / product.original_price) * 100)
}

export function missingShopTable(message: string | undefined): boolean {
  const text = message ?? ''
  return (
    text.includes('shop_products') ||
    text.includes('shop_orders') ||
    text.includes('shop_settings') ||
    text.includes('schema cache') ||
    text.includes('does not exist')
  )
}
