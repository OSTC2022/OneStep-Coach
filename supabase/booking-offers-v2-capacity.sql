-- 기존 booking-offers.sql 실행 후 → 1:4 정원·예약자 테이블로 업그레이드
-- Supabase SQL Editor에서 실행

ALTER TABLE public.booking_offer_slots
  ADD COLUMN IF NOT EXISTS capacity INTEGER NOT NULL DEFAULT 4;

ALTER TABLE public.booking_offer_slots
  ADD COLUMN IF NOT EXISTS booked_count INTEGER NOT NULL DEFAULT 0;

-- 옛 status 'booked' → 'full' 로 정리 (제약 재설정)
ALTER TABLE public.booking_offer_slots DROP CONSTRAINT IF EXISTS booking_offer_slots_status_check;
UPDATE public.booking_offer_slots
  SET status = 'full'
  WHERE status = 'booked';
ALTER TABLE public.booking_offer_slots
  ADD CONSTRAINT booking_offer_slots_status_check
  CHECK (status IN ('open', 'full'));

CREATE TABLE IF NOT EXISTS public.booking_offer_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id UUID NOT NULL REFERENCES public.booking_offer_slots(id) ON DELETE CASCADE,
  booked_name TEXT NOT NULL,
  booked_phone TEXT NOT NULL,
  booked_age INTEGER,
  lesson_id UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
  booked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS booking_offer_reservations_slot_idx
  ON public.booking_offer_reservations (slot_id);

-- 옛 단일 예약 컬럼 데이터를 reservations 로 이전
INSERT INTO public.booking_offer_reservations (slot_id, booked_name, booked_phone, lesson_id, booked_at)
SELECT id, booked_name, booked_phone, lesson_id, COALESCE(booked_at, NOW())
FROM public.booking_offer_slots
WHERE booked_name IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.booking_offer_reservations r WHERE r.slot_id = booking_offer_slots.id
  );

UPDATE public.booking_offer_slots s
SET booked_count = (
  SELECT COUNT(*)::int FROM public.booking_offer_reservations r WHERE r.slot_id = s.id
);

UPDATE public.booking_offer_slots
SET status = CASE WHEN booked_count >= capacity THEN 'full' ELSE 'open' END;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.booking_offer_reservations TO authenticated;
ALTER TABLE public.booking_offer_reservations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated full access booking_offer_reservations" ON public.booking_offer_reservations;
CREATE POLICY "Authenticated full access booking_offer_reservations"
  ON public.booking_offer_reservations FOR ALL TO authenticated
  USING (true) WITH CHECK (true);
