-- 식단 코치 장기 기억
-- Supabase SQL Editor에서 실행 (재실행 안전)

CREATE TABLE IF NOT EXISTS public.member_nutrition_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  eaten_date DATE NOT NULL,
  food_summary TEXT NOT NULL,
  carbs_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  protein_g NUMERIC(8, 2) NOT NULL DEFAULT 0,
  kcal NUMERIC(8, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT member_nutrition_logs_food_summary_check CHECK (char_length(btrim(food_summary)) > 0),
  CONSTRAINT member_nutrition_logs_carbs_check CHECK (carbs_g >= 0),
  CONSTRAINT member_nutrition_logs_protein_check CHECK (protein_g >= 0),
  CONSTRAINT member_nutrition_logs_kcal_check CHECK (kcal >= 0)
);

CREATE INDEX IF NOT EXISTS member_nutrition_logs_member_date_idx
  ON public.member_nutrition_logs (member_id, eaten_date DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.member_nutrition_profiles (
  member_id UUID PRIMARY KEY REFERENCES public.members(id) ON DELETE CASCADE,
  eating_habits_summary TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.member_nutrition_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_nutrition_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_nutrition_logs_self_select ON public.member_nutrition_logs;
DROP POLICY IF EXISTS member_nutrition_logs_self_insert ON public.member_nutrition_logs;
DROP POLICY IF EXISTS member_nutrition_logs_staff_select ON public.member_nutrition_logs;
DROP POLICY IF EXISTS member_nutrition_logs_staff_write ON public.member_nutrition_logs;
DROP POLICY IF EXISTS member_nutrition_profiles_self_select ON public.member_nutrition_profiles;
DROP POLICY IF EXISTS member_nutrition_profiles_self_write ON public.member_nutrition_profiles;
DROP POLICY IF EXISTS member_nutrition_profiles_staff_select ON public.member_nutrition_profiles;
DROP POLICY IF EXISTS member_nutrition_profiles_staff_write ON public.member_nutrition_profiles;

DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    CREATE POLICY member_nutrition_logs_self_select
      ON public.member_nutrition_logs
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());

    CREATE POLICY member_nutrition_logs_self_insert
      ON public.member_nutrition_logs
      FOR INSERT TO authenticated
      WITH CHECK (member_id = public.current_member_id());

    CREATE POLICY member_nutrition_profiles_self_select
      ON public.member_nutrition_profiles
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());

    CREATE POLICY member_nutrition_profiles_self_write
      ON public.member_nutrition_profiles
      FOR ALL TO authenticated
      USING (member_id = public.current_member_id())
      WITH CHECK (member_id = public.current_member_id());
  ELSE
    RAISE NOTICE 'public.current_member_id() 없음 — 회원 본인 정책 생략. fix-member-self-read-rls.sql 을 먼저 실행하세요.';
  END IF;
END $$;

CREATE POLICY member_nutrition_logs_staff_select
  ON public.member_nutrition_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

CREATE POLICY member_nutrition_logs_staff_write
  ON public.member_nutrition_logs
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

CREATE POLICY member_nutrition_profiles_staff_select
  ON public.member_nutrition_profiles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

CREATE POLICY member_nutrition_profiles_staff_write
  ON public.member_nutrition_profiles
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

COMMENT ON TABLE public.member_nutrition_logs IS '식단 코치가 확인한 회원별 식사 기록';
COMMENT ON TABLE public.member_nutrition_profiles IS '식단 코치용 회원 식습관 요약';
COMMENT ON COLUMN public.member_nutrition_profiles.eating_habits_summary IS '자주 먹는 음식, 시간대별 습관, 자주 초과하는 영양소 요약';

NOTIFY pgrst, 'reload schema';
