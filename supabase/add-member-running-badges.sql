-- 원스텝 러닝 뱃지
-- Supabase SQL Editor에서 실행 (재실행 안전)

CREATE TABLE IF NOT EXISTS public.member_badges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  badge_code TEXT NOT NULL,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT member_badges_member_badge_key UNIQUE (member_id, badge_code),
  CONSTRAINT member_badges_code_check CHECK (
    badge_code IN (
      'FIRST_RUN',
      'MONTHLY_50K',
      'MONTHLY_100K',
      'MONTHLY_200K',
      'MONTHLY_300K',
      'PB_BREAKER',
      'STREAK_WEEK',
      'BATTLE_MVP',
      'GARMIN_SYNC',
      'HALF_FINISHER',
      'FULL_MARATHONER',
      'EARLY_BIRD',
      'NIGHT_RUNNER',
      'STREAK_7DAY',
      'IRON_ATTENDANCE',
      'LIFETIME_500K'
    )
  )
);

CREATE INDEX IF NOT EXISTS member_badges_member_id_idx
  ON public.member_badges (member_id, earned_at DESC);

ALTER TABLE public.member_badges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_badges_self_select ON public.member_badges;
DROP POLICY IF EXISTS member_badges_staff_select ON public.member_badges;

DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    CREATE POLICY member_badges_self_select
      ON public.member_badges
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());
  ELSE
    RAISE NOTICE 'public.current_member_id() 없음 — 회원 본인 열람 정책 생략. fix-member-self-read-rls.sql 을 먼저 실행하세요.';
  END IF;
END $$;

CREATE POLICY member_badges_staff_select
  ON public.member_badges
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

NOTIFY pgrst, 'reload schema';
