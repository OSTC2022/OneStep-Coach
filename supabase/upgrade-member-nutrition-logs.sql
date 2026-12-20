-- AI 다이어트 코치 오늘 식단 로그 컬럼 보완
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 기존 member_nutrition_logs(eaten_date, food_summary, carbs_g) 데이터를 유지한 채
-- log_date, meal_name, carb_g, fat_g, source 컬럼을 맞춥니다.

CREATE TABLE IF NOT EXISTS public.member_nutrition_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  log_date DATE NOT NULL DEFAULT ((timezone('Asia/Seoul', now()))::date),
  meal_name TEXT,
  eaten_date DATE,
  food_summary TEXT,
  kcal INTEGER NOT NULL DEFAULT 0,
  carb_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  carbs_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  protein_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  fat_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'ai_chat',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.member_nutrition_logs
  ADD COLUMN IF NOT EXISTS log_date DATE,
  ADD COLUMN IF NOT EXISTS meal_name TEXT,
  ADD COLUMN IF NOT EXISTS eaten_date DATE,
  ADD COLUMN IF NOT EXISTS food_summary TEXT,
  ADD COLUMN IF NOT EXISTS carb_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS carbs_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS fat_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'ai_chat';

UPDATE public.member_nutrition_logs
SET
  log_date = COALESCE(log_date, eaten_date, (timezone('Asia/Seoul', created_at))::date),
  eaten_date = COALESCE(eaten_date, log_date, (timezone('Asia/Seoul', created_at))::date),
  meal_name = COALESCE(NULLIF(btrim(meal_name), ''), NULLIF(btrim(food_summary), ''), '기록된 음식'),
  food_summary = COALESCE(NULLIF(btrim(food_summary), ''), NULLIF(btrim(meal_name), ''), '기록된 음식'),
  carb_g = COALESCE(NULLIF(carb_g, 0), carbs_g, 0),
  carbs_g = COALESCE(NULLIF(carbs_g, 0), carb_g, 0),
  fat_g = COALESCE(fat_g, 0),
  source = COALESCE(NULLIF(btrim(source), ''), 'ai_chat')
WHERE
  log_date IS NULL
  OR eaten_date IS NULL
  OR meal_name IS NULL
  OR food_summary IS NULL
  OR carb_g IS NULL
  OR carbs_g IS NULL
  OR fat_g IS NULL
  OR source IS NULL
  OR btrim(COALESCE(source, '')) = '';

ALTER TABLE public.member_nutrition_logs
  ALTER COLUMN log_date SET DEFAULT ((timezone('Asia/Seoul', now()))::date),
  ALTER COLUMN kcal SET DEFAULT 0,
  ALTER COLUMN protein_g SET DEFAULT 0,
  ALTER COLUMN fat_g SET DEFAULT 0,
  ALTER COLUMN source SET DEFAULT 'ai_chat';

CREATE INDEX IF NOT EXISTS member_nutrition_logs_member_log_date_idx
  ON public.member_nutrition_logs (member_id, log_date DESC, created_at DESC);

ALTER TABLE public.member_nutrition_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_nutrition_logs_self_delete ON public.member_nutrition_logs;

DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    CREATE POLICY member_nutrition_logs_self_delete
      ON public.member_nutrition_logs
      FOR DELETE TO authenticated
      USING (member_id = public.current_member_id());
  END IF;
END $$;

COMMENT ON COLUMN public.member_nutrition_logs.log_date IS 'Asia/Seoul 기준 식사 날짜';
COMMENT ON COLUMN public.member_nutrition_logs.meal_name IS '기록된 음식명과 수량';
COMMENT ON COLUMN public.member_nutrition_logs.carb_g IS '탄수화물 g';
COMMENT ON COLUMN public.member_nutrition_logs.fat_g IS '지방 g';
COMMENT ON COLUMN public.member_nutrition_logs.source IS '기록 출처. 예: ai_chat';

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS diet_coach_compact_mode BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN public.members.diet_coach_compact_mode IS 'AI 다이어트 코치 간략히 보기';

NOTIFY pgrst, 'reload schema';
