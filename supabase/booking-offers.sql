-- 공개 예약 링크 (1:4 정원 · 나이 기록)
-- Supabase SQL Editor에서 실행 (신규)

CREATE TABLE IF NOT EXISTS public.booking_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT NOT NULL UNIQUE,
  created_by UUID NOT NULL,
  instructor_id UUID REFERENCES public.instructors(id) ON DELETE SET NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'closed')),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.booking_offer_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id UUID NOT NULL REFERENCES public.booking_offers(id) ON DELETE CASCADE,
  slot_date DATE NOT NULL,
  start_time TIME NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity >= 1 AND capacity <= 8),
  booked_count INTEGER NOT NULL DEFAULT 0 CHECK (booked_count >= 0),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'full')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (offer_id, slot_date, start_time)
);

CREATE TABLE IF NOT EXISTS public.booking_offer_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL REFERENCES public.booking_offer_slots(id) ON DELETE CASCADE,
  booked_name TEXT NOT NULL,
  booked_phone TEXT NOT NULL,
  booked_age INTEGER,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS booking_offers_token_idx
  ON public.booking_offers (token);

CREATE INDEX IF NOT EXISTS booking_offers_created_by_idx
  ON public.booking_offers (created_by, created_at DESC);

CREATE INDEX IF NOT EXISTS booking_offer_slots_offer_idx
  ON public.booking_offer_slots (offer_id, slot_date, start_time);

CREATE INDEX IF NOT EXISTS booking_offer_reservations_slot_idx
  ON public.booking_offer_reservations (slot_id);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.booking_offers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.booking_offer_slots TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.booking_offer_reservations TO authenticated;

ALTER TABLE public.booking_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_offer_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_offer_reservations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated full access booking_offers" ON public.booking_offers;
DROP POLICY IF EXISTS "Authenticated full access booking_offer_slots" ON public.booking_offer_slots;
DROP POLICY IF EXISTS "Authenticated full access booking_offer_reservations" ON public.booking_offer_reservations;

CREATE POLICY "Authenticated full access booking_offers"
  ON public.booking_offers FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access booking_offer_slots"
  ON public.booking_offer_slots FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access booking_offer_reservations"
  ON public.booking_offer_reservations FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
