export const SHOP_CATEGORIES = ['상의', '양말', '모자/용품', '패키지'] as const
export type ShopCategory = (typeof SHOP_CATEGORIES)[number]

export const SHOP_BADGES = ['NEW', 'BEST', '한정판', '회원특가'] as const
export type ShopBadge = (typeof SHOP_BADGES)[number]

export const SHOP_ORDER_STATUSES = [
  '입금대기',
  '입금확인',
  '준비/발송완료',
  '수령완료',
  '취소',
] as const
export type ShopOrderStatus = (typeof SHOP_ORDER_STATUSES)[number]

export type ShopFulfillment = 'pickup' | 'delivery'

export type ShopVariant = {
  size: string
  color: string
  stock: number
}

export type ShopProductOptions = {
  variants: ShopVariant[]
}

export type ShopProduct = {
  id: string
  name: string
  description: string
  price: number
  original_price: number | null
  images: string[]
  category: ShopCategory
  options: ShopProductOptions
  badge: ShopBadge | null
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

export type ShopCartItem = {
  productId: string
  name: string
  image: string | null
  size: string
  color: string
  quantity: number
  unitPrice: number
}

export type ShopOrderItem = {
  productId: string
  name: string
  image: string | null
  size: string
  color: string
  quantity: number
  unitPrice: number
}

export type ShopOrder = {
  id: string
  order_no: string
  user_id: string | null
  member_id: string | null
  lookup_token: string
  customer_name: string
  phone: string
  depositor_name: string
  request_note: string | null
  fulfillment: ShopFulfillment
  address: string | null
  address_detail: string | null
  shipping_fee: number
  items: ShopOrderItem[]
  subtotal: number
  total_amount: number
  status: ShopOrderStatus
  tracking_number: string | null
  pickup_checked: boolean
  created_at: string
  updated_at: string
}

export type ShopSettings = {
  bank_name: string
  bank_account: string
  bank_holder: string
  shipping_fee: number
}

export type ShopCheckoutInput = {
  items: Array<{
    productId: string
    size: string
    color: string
    quantity: number
  }>
  customerName: string
  phone: string
  depositorName: string
  requestNote: string
  fulfillment: ShopFulfillment
  address: string
  addressDetail: string
}

export type ShopOrderConfirmation = {
  orderNo: string
  lookupToken: string
  totalAmount: number
  shippingFee: number
  fulfillment: ShopFulfillment
  status: ShopOrderStatus
  bankName: string
  bankAccount: string
  bankHolder: string
}
