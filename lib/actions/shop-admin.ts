'use server'

import { revalidatePath } from 'next/cache'
import { requireDashboardProfile } from '@/lib/auth/dashboard-user'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import {
  isShopBadge,
  isShopCategory,
  isShopOrderStatus,
  missingShopTable,
  parseShopOrder,
  parseShopProduct,
  parseShopSettings,
  parseShopVariants,
} from '@/lib/shop/catalog'
import type {
  ShopOrder,
  ShopOrderStatus,
  ShopProduct,
  ShopSettings,
  ShopVariant,
} from '@/lib/shop/types'

async function requireAdmin() {
  const profile = await requireDashboardProfile()
  if (profile.role !== 'admin') {
    throw new Error('관리자만 관리할 수 있습니다.')
  }
}

function revalidateShop() {
  revalidatePath('/shop')
  revalidatePath('/dashboard/shop-admin')
}

export async function countPendingShopOrders(): Promise<number> {
  const profile = await requireDashboardProfile().catch(() => null)
  if (!profile || profile.role !== 'admin') return 0
  try {
    const admin = createServiceRoleClient()
    const { count, error } = await admin
      .from('shop_orders')
      .select('id', { count: 'exact', head: true })
      .eq('status', '입금대기')
    if (error) {
      if (!missingShopTable(error.message)) console.error('[shop-admin] countPendingShopOrders', error.message)
      return 0
    }
    return count ?? 0
  } catch (error) {
    console.error('[shop-admin] countPendingShopOrders', error)
    return 0
  }
}

export async function getShopAdminData(): Promise<{
  products: ShopProduct[]
  orders: ShopOrder[]
  settings: ShopSettings
  tableReady: boolean
}> {
  await requireAdmin()
  try {
    const admin = createServiceRoleClient()
    const [productsRes, ordersRes, settingsRes] = await Promise.all([
      admin.from('shop_products').select('*').order('sort_order', { ascending: true }),
      admin.from('shop_orders').select('*').order('created_at', { ascending: false }).limit(200),
      admin.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
    ])

    if (productsRes.error || ordersRes.error || settingsRes.error) {
      const message =
        productsRes.error?.message || ordersRes.error?.message || settingsRes.error?.message
      if (missingShopTable(message)) {
        return {
          products: [],
          orders: [],
          settings: parseShopSettings(null),
          tableReady: false,
        }
      }
      throw new Error(message)
    }

    return {
      products: (productsRes.data ?? [])
        .map((row) => parseShopProduct(row as Record<string, unknown>))
        .filter((row): row is ShopProduct => Boolean(row)),
      orders: (ordersRes.data ?? [])
        .map((row) => parseShopOrder(row as Record<string, unknown>))
        .filter((row): row is ShopOrder => Boolean(row)),
      settings: parseShopSettings(settingsRes.data as Record<string, unknown> | null),
      tableReady: true,
    }
  } catch (error) {
    console.error('[shop-admin] getShopAdminData', error)
    return {
      products: [],
      orders: [],
      settings: parseShopSettings(null),
      tableReady: false,
    }
  }
}

export type ShopProductInput = {
  id?: string
  name: string
  description: string
  price: number
  originalPrice: number | null
  images: string[]
  category: string
  variants: ShopVariant[]
  badge: string | null
  isActive: boolean
  sortOrder: number
}

export async function saveShopProduct(
  input: ShopProductInput,
): Promise<{ ok: true; product: ShopProduct } | { ok: false; error: string }> {
  await requireAdmin()
  const name = input.name.trim()
  if (!name || name.length > 80) return { ok: false, error: '상품명을 확인해 주세요.' }
  if (!isShopCategory(input.category)) return { ok: false, error: '카테고리를 선택해 주세요.' }
  if (input.badge && !isShopBadge(input.badge)) return { ok: false, error: '배지를 확인해 주세요.' }

  const price = Math.round(Number(input.price) || 0)
  if (price < 0) return { ok: false, error: '가격을 확인해 주세요.' }
  const originalPrice =
    input.originalPrice == null || input.originalPrice === 0
      ? null
      : Math.round(Number(input.originalPrice) || 0)

  const variants = parseShopVariants({ variants: input.variants })
  if (variants.length === 0) {
    return { ok: false, error: '사이즈·컬러 옵션을 하나 이상 넣어 주세요.' }
  }

  const payload = {
    name,
    description: input.description.trim().slice(0, 2000),
    price,
    original_price: originalPrice,
    images: input.images.filter(Boolean).slice(0, 8),
    category: input.category,
    options: { variants },
    badge: input.badge,
    is_active: input.isActive,
    sort_order: Math.round(Number(input.sortOrder) || 0),
    updated_at: new Date().toISOString(),
  }

  try {
    const admin = createServiceRoleClient()
    const query = input.id
      ? admin.from('shop_products').update(payload).eq('id', input.id).select('*').single()
      : admin.from('shop_products').insert(payload).select('*').single()
    const { data, error } = await query
    if (error || !data) {
      if (missingShopTable(error?.message)) {
        return { ok: false, error: '쇼핑몰 테이블이 없습니다. SQL을 먼저 실행해 주세요.' }
      }
      return { ok: false, error: '상품을 저장하지 못했습니다.' }
    }
    const product = parseShopProduct(data as Record<string, unknown>)
    if (!product) return { ok: false, error: '상품을 저장하지 못했습니다.' }
    revalidateShop()
    revalidatePath(`/shop/${product.id}`)
    return { ok: true, product }
  } catch (error) {
    console.error('[shop-admin] saveShopProduct', error)
    return { ok: false, error: '상품을 저장하지 못했습니다.' }
  }
}

export async function setShopProductSoldOut(
  productId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin()
  try {
    const admin = createServiceRoleClient()
    const { data, error } = await admin.from('shop_products').select('*').eq('id', productId).maybeSingle()
    if (error || !data) return { ok: false, error: '상품을 찾지 못했습니다.' }
    const product = parseShopProduct(data as Record<string, unknown>)
    if (!product) return { ok: false, error: '상품을 찾지 못했습니다.' }
    const variants = product.options.variants.map((variant) => ({ ...variant, stock: 0 }))
    const { error: updateError } = await admin
      .from('shop_products')
      .update({ options: { variants }, updated_at: new Date().toISOString() })
      .eq('id', productId)
    if (updateError) return { ok: false, error: '품절 처리에 실패했습니다.' }
    revalidateShop()
    revalidatePath(`/shop/${productId}`)
    return { ok: true }
  } catch (error) {
    console.error('[shop-admin] setShopProductSoldOut', error)
    return { ok: false, error: '품절 처리에 실패했습니다.' }
  }
}

export async function uploadShopProductImage(
  formData: FormData,
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  await requireAdmin()
  const file = formData.get('file')
  if (!(file instanceof File)) return { ok: false, error: '이미지 파일을 선택해 주세요.' }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    return { ok: false, error: 'JPG, PNG, WEBP만 업로드할 수 있습니다.' }
  }
  if (file.size > 5 * 1024 * 1024) {
    return { ok: false, error: '이미지는 5MB 이하로 올려 주세요.' }
  }

  try {
    const admin = createServiceRoleClient()
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${crypto.randomUUID()}.${ext}`
    const buffer = Buffer.from(await file.arrayBuffer())
    const { error } = await admin.storage.from('shop-products').upload(path, buffer, {
      contentType: file.type,
      upsert: false,
      // 파일명이 crypto.randomUUID()로 매번 달라 불변 콘텐츠다.
      cacheControl: '31536000',
    })
    if (error) {
      console.error('[shop-admin] uploadShopProductImage', error)
      return { ok: false, error: '이미지를 업로드하지 못했습니다. Storage SQL을 확인해 주세요.' }
    }
    const { data } = admin.storage.from('shop-products').getPublicUrl(path)
    revalidateShop()
    return { ok: true, url: data.publicUrl }
  } catch (error) {
    console.error('[shop-admin] uploadShopProductImage', error)
    return { ok: false, error: '이미지를 업로드하지 못했습니다.' }
  }
}

export async function saveShopSettings(
  input: ShopSettings,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireAdmin()
  const shippingFee = Math.max(0, Math.round(Number(input.shipping_fee) || 0))
  try {
    const admin = createServiceRoleClient()
    const { error } = await admin.from('shop_settings').upsert({
      id: 1,
      bank_name: input.bank_name.trim().slice(0, 40),
      bank_account: input.bank_account.trim().slice(0, 40),
      bank_holder: input.bank_holder.trim().slice(0, 40),
      shipping_fee: shippingFee,
      updated_at: new Date().toISOString(),
    })
    if (error) {
      if (missingShopTable(error.message)) {
        return { ok: false, error: '쇼핑몰 테이블이 없습니다. SQL을 먼저 실행해 주세요.' }
      }
      return { ok: false, error: '설정을 저장하지 못했습니다.' }
    }
    revalidateShop()
    return { ok: true }
  } catch (error) {
    console.error('[shop-admin] saveShopSettings', error)
    return { ok: false, error: '설정을 저장하지 못했습니다.' }
  }
}

async function restoreOrderStock(order: ShopOrder) {
  const admin = createServiceRoleClient()
  for (const item of order.items) {
    const { data } = await admin.from('shop_products').select('*').eq('id', item.productId).maybeSingle()
    const product = data ? parseShopProduct(data as Record<string, unknown>) : null
    if (!product) continue
    const variants = product.options.variants.map((variant) =>
      variant.size === item.size && variant.color === item.color
        ? { ...variant, stock: variant.stock + item.quantity }
        : variant,
    )
    await admin
      .from('shop_products')
      .update({ options: { variants }, updated_at: new Date().toISOString() })
      .eq('id', product.id)
  }
}

export async function updateShopOrder(input: {
  orderId: string
  status?: ShopOrderStatus
  trackingNumber?: string
  pickupChecked?: boolean
}): Promise<{ ok: true; order: ShopOrder } | { ok: false; error: string }> {
  await requireAdmin()
  if (input.status && !isShopOrderStatus(input.status)) {
    return { ok: false, error: '주문 상태를 확인해 주세요.' }
  }

  try {
    const admin = createServiceRoleClient()
    const { data, error } = await admin.from('shop_orders').select('*').eq('id', input.orderId).maybeSingle()
    if (error || !data) return { ok: false, error: '주문을 찾지 못했습니다.' }
    const current = parseShopOrder(data as Record<string, unknown>)
    if (!current) return { ok: false, error: '주문을 찾지 못했습니다.' }

    const nextStatus = input.status ?? current.status
    const pickupChecked =
      input.pickupChecked ?? (nextStatus === '수령완료' && current.fulfillment === 'pickup'
        ? true
        : current.pickup_checked)

    const { data: updated, error: updateError } = await admin
      .from('shop_orders')
      .update({
        status: nextStatus,
        tracking_number:
          input.trackingNumber !== undefined
            ? input.trackingNumber.trim().slice(0, 40) || null
            : current.tracking_number,
        pickup_checked: pickupChecked,
        updated_at: new Date().toISOString(),
      })
      .eq('id', current.id)
      .select('*')
      .single()

    if (updateError || !updated) return { ok: false, error: '주문을 수정하지 못했습니다.' }

    if (current.status !== '취소' && nextStatus === '취소') {
      await restoreOrderStock(current)
    }

    const order = parseShopOrder(updated as Record<string, unknown>)
    if (!order) return { ok: false, error: '주문을 수정하지 못했습니다.' }
    revalidateShop()
    return { ok: true, order }
  } catch (error) {
    console.error('[shop-admin] updateShopOrder', error)
    return { ok: false, error: '주문을 수정하지 못했습니다.' }
  }
}
