-- 원스텝 굿즈 쇼핑몰
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 앱 코드만으로는 테이블이 생기지 않습니다.

CREATE TABLE IF NOT EXISTS public.shop_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price >= 0),
  original_price INTEGER CHECK (original_price IS NULL OR original_price >= 0),
  images TEXT[] NOT NULL DEFAULT '{}',
  category TEXT NOT NULL,
  options JSONB NOT NULL DEFAULT '{"variants":[]}'::jsonb,
  badge TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT shop_products_category_check CHECK (
    category IN ('상의', '양말', '모자/용품', '패키지')
  ),
  CONSTRAINT shop_products_badge_check CHECK (
    badge IS NULL OR badge IN ('NEW', 'BEST', '한정판', '회원특가')
  ),
  CONSTRAINT shop_products_name_check CHECK (char_length(trim(name)) BETWEEN 1 AND 80)
);

CREATE INDEX IF NOT EXISTS shop_products_active_sort_idx
  ON public.shop_products (is_active, sort_order, created_at DESC);

CREATE TABLE IF NOT EXISTS public.shop_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  bank_holder TEXT NOT NULL DEFAULT '',
  shipping_fee INTEGER NOT NULL DEFAULT 3000 CHECK (shipping_fee >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.shop_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.shop_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT NOT NULL UNIQUE,
  user_id UUID,
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  lookup_token UUID NOT NULL DEFAULT gen_random_uuid(),
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  depositor_name TEXT NOT NULL,
  request_note TEXT,
  fulfillment TEXT NOT NULL,
  address TEXT,
  address_detail TEXT,
  shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  items JSONB NOT NULL,
  subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT '입금대기',
  tracking_number TEXT,
  pickup_checked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT shop_orders_fulfillment_check CHECK (fulfillment IN ('pickup', 'delivery')),
  CONSTRAINT shop_orders_status_check CHECK (
    status IN ('입금대기', '입금확인', '준비/발송완료', '수령완료', '취소')
  ),
  CONSTRAINT shop_orders_name_check CHECK (char_length(trim(customer_name)) BETWEEN 1 AND 40),
  CONSTRAINT shop_orders_phone_check CHECK (char_length(trim(phone)) BETWEEN 8 AND 20),
  CONSTRAINT shop_orders_depositor_check CHECK (char_length(trim(depositor_name)) BETWEEN 1 AND 40)
);

CREATE INDEX IF NOT EXISTS shop_orders_status_created_idx
  ON public.shop_orders (status, created_at DESC);

CREATE INDEX IF NOT EXISTS shop_orders_user_created_idx
  ON public.shop_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS shop_orders_lookup_token_idx
  ON public.shop_orders (lookup_token);

ALTER TABLE public.shop_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON TABLE public.shop_products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.shop_products TO authenticated;

GRANT SELECT, INSERT ON TABLE public.shop_orders TO anon, authenticated;
GRANT UPDATE, DELETE ON TABLE public.shop_orders TO authenticated;

GRANT SELECT ON TABLE public.shop_settings TO anon, authenticated;
GRANT INSERT, UPDATE ON TABLE public.shop_settings TO authenticated;

DROP POLICY IF EXISTS shop_products_public_read ON public.shop_products;
DROP POLICY IF EXISTS shop_products_admin_write ON public.shop_products;
DROP POLICY IF EXISTS shop_products_admin_update ON public.shop_products;
DROP POLICY IF EXISTS shop_products_admin_delete ON public.shop_products;

CREATE POLICY shop_products_public_read
  ON public.shop_products
  FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY shop_products_admin_write
  ON public.shop_products
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY shop_products_admin_update
  ON public.shop_products
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY shop_products_admin_delete
  ON public.shop_products
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS shop_orders_insert_public ON public.shop_orders;
DROP POLICY IF EXISTS shop_orders_select_own_or_admin ON public.shop_orders;
DROP POLICY IF EXISTS shop_orders_admin_update ON public.shop_orders;
DROP POLICY IF EXISTS shop_orders_admin_delete ON public.shop_orders;

CREATE POLICY shop_orders_insert_public
  ON public.shop_orders
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = '입금대기'
    AND tracking_number IS NULL
    AND pickup_checked = false
    AND (user_id IS NULL OR user_id = auth.uid())
  );

CREATE POLICY shop_orders_select_own_or_admin
  ON public.shop_orders
  FOR SELECT
  TO authenticated
  USING (public.is_admin() OR user_id = auth.uid());

CREATE POLICY shop_orders_admin_update
  ON public.shop_orders
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY shop_orders_admin_delete
  ON public.shop_orders
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS shop_settings_public_read ON public.shop_settings;
DROP POLICY IF EXISTS shop_settings_admin_write ON public.shop_settings;
DROP POLICY IF EXISTS shop_settings_admin_update ON public.shop_settings;

CREATE POLICY shop_settings_public_read
  ON public.shop_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY shop_settings_admin_write
  ON public.shop_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY shop_settings_admin_update
  ON public.shop_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'shop-products',
  'shop-products',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS shop_products_storage_public_read ON storage.objects;
DROP POLICY IF EXISTS shop_products_storage_admin_insert ON storage.objects;
DROP POLICY IF EXISTS shop_products_storage_admin_update ON storage.objects;
DROP POLICY IF EXISTS shop_products_storage_admin_delete ON storage.objects;

CREATE POLICY shop_products_storage_public_read
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'shop-products');

CREATE POLICY shop_products_storage_admin_insert
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'shop-products' AND public.is_admin());

CREATE POLICY shop_products_storage_admin_update
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'shop-products' AND public.is_admin())
  WITH CHECK (bucket_id = 'shop-products' AND public.is_admin());

CREATE POLICY shop_products_storage_admin_delete
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'shop-products' AND public.is_admin());
