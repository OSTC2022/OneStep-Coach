-- 예약 링크 회원 지정 (v3) — 예약 링크를 특정 회원에게 보내면
--   받는 분은 이름·나이 입력 없이 시간만 골라 예약하고,
--   화면에 이름·나이·남은 세션이 바로 보인다.
--
-- 기존 booking-offers.sql / booking-offers-v2-capacity.sql 실행 후 → Supabase SQL Editor에서 실행
-- (여러 번 실행해도 안전: ADD COLUMN IF NOT EXISTS / CREATE INDEX IF NOT EXISTS)

ALTER TABLE public.booking_offers
  ADD COLUMN IF NOT EXISTS member_id UUID REFERENCES public.members(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS booking_offers_member_idx
  ON public.booking_offers (member_id);

-- 확인용
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_schema = 'public' AND table_name = 'booking_offers' AND column_name = 'member_id';
