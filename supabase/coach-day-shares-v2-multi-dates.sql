-- 기존 coach_day_shares → 복수 날짜 지원
-- Supabase SQL Editor에서 실행

ALTER TABLE public.coach_day_shares
  ADD COLUMN IF NOT EXISTS share_dates DATE[] NOT NULL DEFAULT '{}';

UPDATE public.coach_day_shares
SET share_dates = ARRAY[share_date]
WHERE coalesce(cardinality(share_dates), 0) = 0
  AND share_date IS NOT NULL;
