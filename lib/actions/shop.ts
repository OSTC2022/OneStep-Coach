'use server'

import { createClient } from '@/lib/supabase/server'
import { createServiceRoleClient } from '@/lib/supabase/admin'
import { getMemberForCurrentUser } from '@/lib/actions/auth'
import { getKstDateKey } from '@/lib/date'
import { extractPhoneDigits, formatKoreanPhoneInput } from '@/lib/phone-format'
import {
  missingShopTable,
  parseShopOrder,
  parseShopProduct,
  parseShopSettings,
} from '@/lib/shop/catalog'
import type {
  ShopCheckoutInput,
  ShopOrderConfirmation,
  ShopOrderItem,
  ShopProduct,
  ShopSettings,
} from '@/lib/shop/types'

export type ShopCatalogPayload = {
  products: ShopProduct[]
  settings: ShopSettings
  tableReady: boolean
  member: {
    loggedIn: boolean
    name: string
    phone: string
  }
}

function randomOrderSuffix() {
  return Math.random().toString(36).slice(2, 6).toUpperCase()
}

async function loadMemberContext() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { userId: null as string | null, memberId: null as string | null, name: '', phone: '', loggedIn: false }
  }

  const member = await getMemberForCurrentUser()
  return {
    userId: user.id,
    memberId: member?.id ?? null,
    name: member?.name ?? '',
    phone: member?.phone ?? '',
    loggedIn: Boolean(member),
  }
}

export async function getShopCatalog(): Promise<ShopCatalogPayload> {
  const member = await loadMemberContext()
  const empty: ShopCatalogPayload = {
    products: [],
    settings: parseShopSettings(null),
    tableReady: false,
    member: {
      loggedIn: member.loggedIn,
      name: member.name,
      phone: member.phone,
    },
  }

  try {
    const supabase = await createClient()
    const [{ data: productRows, error: productError }, { data: settingsRow, error: settingsError }] =
      await Promise.all([
        supabase
          .from('shop_products')
          .select('*')
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
        supabase.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
      ])

    if (productError) {
      if (missingShopTable(productError.message)) return empty
      console.error('[shop] getShopCatalog products', productError)
      return empty
    }

    const products = (productRows ?? [])
      .map((row) => parseShopProduct(row as Record<string, unknown>))
      .filter((row): row is ShopProduct => Boolean(row))

    return {
      products,
      settings: settingsError ? parseShopSettings(null) : parseShopSettings(settingsRow as Record<string, unknown> | null),
      tableReady: true,
      member: {
        loggedIn: member.loggedIn,
        name: member.name,
        phone: member.phone,
      },
    }
  } catch (error) {
    console.error('[shop] getShopCatalog', error)
    return empty
  }
}

export async function getShopProduct(id: string): Promise<{
  product: ShopProduct | null
  settings: ShopSettings
  tableReady: boolean
  member: ShopCatalogPayload['member']
}> {
  const catalog = await getShopCatalog()
  return {
    product: catalog.products.find((item) => item.id === id) ?? null,
    settings: catalog.settings,
    tableReady: catalog.tableReady,
    member: catalog.member,
  }
}

export async function placeShopOrder(
  input: ShopCheckoutInput,
): Promise<{ ok: true; confirmation: ShopOrderConfirmation } | { ok: false; error: string }> {
  const customerName = input.customerName.trim()
  const depositorName = input.depositorName.trim()
  const phoneDigits = extractPhoneDigits(input.phone)
  const requestNote = input.requestNote.trim().slice(0, 300)
  const address = input.address.trim()
  const addressDetail = input.addressDetail.trim()

  if (!customerName || customerName.length > 40) {
    return { ok: false, error: '주문자 이름을 확인해 주세요.' }
  }
  if (phoneDigits.length < 10) {
    return { ok: false, error: '연락처를 확인해 주세요.' }
  }
  if (!depositorName || depositorName.length > 40) {
    return { ok: false, error: '입금자명을 확인해 주세요.' }
  }
  if (input.fulfillment !== 'pickup' && input.fulfillment !== 'delivery') {
    return { ok: false, error: '수령 방식을 선택해 주세요.' }
  }
  if (input.fulfillment === 'delivery' && address.length < 5) {
    return { ok: false, error: '택배 배송 주소를 입력해 주세요.' }
  }
  if (!input.items.length) {
    return { ok: false, error: '주문할 상품이 없습니다.' }
  }

  const member = await loadMemberContext()

  try {
    const admin = createServiceRoleClient()
    const productIds = [...new Set(input.items.map((item) => item.productId))]
    const [{ data: productRows, error: productError }, { data: settingsRow, error: settingsError }] =
      await Promise.all([
        admin.from('shop_products').select('*').in('id', productIds),
        admin.from('shop_settings').select('*').eq('id', 1).maybeSingle(),
      ])

    if (productError || settingsError) {
      if (missingShopTable(productError?.message || settingsError?.message)) {
        return { ok: false, error: '쇼핑몰이 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요.' }
      }
      return { ok: false, error: '상품 정보를 확인하지 못했습니다.' }
    }

    const products = new Map(
      (productRows ?? [])
        .map((row) => parseShopProduct(row as Record<string, unknown>))
        .filter((row): row is ShopProduct => Boolean(row))
        .map((product) => [product.id, product]),
    )
    const settings = parseShopSettings(settingsRow as Record<string, unknown> | null)

    const orderItems: ShopOrderItem[] = []
    const stockPlan = new Map<string, ShopProduct['options']['variants']>()

    for (const item of input.items) {
      const quantity = Math.floor(Number(item.quantity) || 0)
      if (quantity <= 0 || quantity > 20) {
        return { ok: false, error: '수량을 확인해 주세요.' }
      }
      const product = products.get(item.productId)
      if (!product || !product.is_active) {
        return { ok: false, error: '판매 중이 아닌 상품이 있습니다.' }
      }

      const variants = stockPlan.get(product.id) ?? product.options.variants.map((variant) => ({ ...variant }))
      const variant = variants.find(
        (row) => row.size === item.size && row.color === item.color,
      )
      if (!variant) {
        return { ok: false, error: `${product.name} 옵션을 다시 선택해 주세요.` }
      }
      if (variant.stock < quantity) {
        return { ok: false, error: `${product.name} (${item.size}/${item.color}) 재고가 부족합니다.` }
      }
      variant.stock -= quantity
      stockPlan.set(product.id, variants)

      const existing = orderItems.find(
        (row) =>
          row.productId === product.id &&
          row.size === item.size &&
          row.color === item.color,
      )
      if (existing) {
        existing.quantity += quantity
      } else {
        orderItems.push({
          productId: product.id,
          name: product.name,
          image: product.images[0] ?? null,
          size: item.size,
          color: item.color,
          quantity,
          unitPrice: product.price,
        })
      }
    }

    const subtotal = orderItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    const shippingFee = input.fulfillment === 'delivery' ? settings.shipping_fee : 0
    const totalAmount = subtotal + shippingFee
    const orderNo = `OS${getKstDateKey().replaceAll('-', '')}${randomOrderSuffix()}`

    for (const [productId, variants] of stockPlan) {
      const { error } = await admin
        .from('shop_products')
        .update({
          options: { variants },
          updated_at: new Date().toISOString(),
        })
        .eq('id', productId)
      if (error) {
        console.error('[shop] stock update', error)
        return { ok: false, error: '재고를 반영하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
      }
    }

    const { data: inserted, error: insertError } = await admin
      .from('shop_orders')
      .insert({
        order_no: orderNo,
        user_id: member.userId,
        member_id: member.memberId,
        customer_name: customerName,
        phone: formatKoreanPhoneInput(phoneDigits),
        depositor_name: depositorName,
        request_note: requestNote || null,
        fulfillment: input.fulfillment,
        address: input.fulfillment === 'delivery' ? address : null,
        address_detail: input.fulfillment === 'delivery' ? addressDetail || null : null,
        shipping_fee: shippingFee,
        items: orderItems,
        subtotal,
        total_amount: totalAmount,
        status: '입금대기',
      })
      .select('*')
      .single()

    if (insertError || !inserted) {
      for (const productId of stockPlan.keys()) {
        const original = products.get(productId)
        if (!original) continue
        await admin
          .from('shop_products')
          .update({ options: original.options, updated_at: new Date().toISOString() })
          .eq('id', productId)
      }
      console.error('[shop] placeShopOrder insert', insertError)
      return { ok: false, error: '주문을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
    }

    const order = parseShopOrder(inserted as Record<string, unknown>)
    return {
      ok: true,
      confirmation: {
        orderNo: order?.order_no ?? orderNo,
        lookupToken: order?.lookup_token ?? '',
        totalAmount,
        shippingFee,
        fulfillment: input.fulfillment,
        status: '입금대기',
        bankName: settings.bank_name,
        bankAccount: settings.bank_account,
        bankHolder: settings.bank_holder,
      },
    }
  } catch (error) {
    console.error('[shop] placeShopOrder', error)
    return { ok: false, error: '주문을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
  }
}

export async function getShopOrderByToken(token: string) {
  if (!token) return null
  try {
    const admin = createServiceRoleClient()
    const { data, error } = await admin
      .from('shop_orders')
      .select('*')
      .eq('lookup_token', token)
      .maybeSingle()
    if (error || !data) return null
    return parseShopOrder(data as Record<string, unknown>)
  } catch {
    return null
  }
}
