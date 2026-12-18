-- Garmin Connect Activity API 연동
-- Supabase SQL Editor에서 실행 (재실행 안전)

-- ─────────────────────────────────────────────────────────────
-- 1. 연동 토큰
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.garmin_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  garmin_user_id TEXT NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  refresh_token_expires_at TIMESTAMPTZ,
  permissions TEXT[] NOT NULL DEFAULT '{}',
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT garmin_connections_member_id_key UNIQUE (member_id),
  CONSTRAINT garmin_connections_garmin_user_id_key UNIQUE (garmin_user_id)
);

CREATE INDEX IF NOT EXISTS garmin_connections_garmin_user_id_idx
  ON public.garmin_connections (garmin_user_id);

-- ─────────────────────────────────────────────────────────────
-- 2. 활동 요약 (webhook 적재 · summary_id 중복 방지)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.garmin_activities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  garmin_user_id TEXT NOT NULL,
  summary_id TEXT NOT NULL,
  activity_id TEXT,
  activity_type TEXT,
  activity_name TEXT,
  start_time_utc TIMESTAMPTZ,
  duration_seconds INTEGER,
  distance_meters NUMERIC,
  avg_pace_min_per_km NUMERIC,
  avg_hr INTEGER,
  calories INTEGER,
  device_name TEXT,
  raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT garmin_activities_summary_id_key UNIQUE (summary_id)
);

CREATE INDEX IF NOT EXISTS garmin_activities_member_id_idx
  ON public.garmin_activities (member_id);

CREATE INDEX IF NOT EXISTS garmin_activities_garmin_user_id_idx
  ON public.garmin_activities (garmin_user_id);

CREATE INDEX IF NOT EXISTS garmin_activities_start_time_utc_idx
  ON public.garmin_activities (start_time_utc DESC);

-- ─────────────────────────────────────────────────────────────
-- 3. RLS
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.garmin_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.garmin_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS garmin_connections_self_select ON public.garmin_connections;
DROP POLICY IF EXISTS garmin_connections_staff_select ON public.garmin_connections;
DROP POLICY IF EXISTS garmin_activities_self_select ON public.garmin_activities;
DROP POLICY IF EXISTS garmin_activities_staff_select ON public.garmin_activities;

-- 회원: 본인 연동/기록 조회만 (INSERT/UPDATE/DELETE 는 service role)
DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    CREATE POLICY garmin_connections_self_select
      ON public.garmin_connections
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());

    CREATE POLICY garmin_activities_self_select
      ON public.garmin_activities
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());
  ELSE
    RAISE NOTICE 'public.current_member_id() 없음 — 회원 본인 열람 정책 생략. fix-member-self-read-rls.sql 을 먼저 실행하세요.';
  END IF;
END $$;

-- 스태프(admin/coach) 조회
CREATE POLICY garmin_connections_staff_select
  ON public.garmin_connections
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach')
        AND p.approval_status = 'approved'
    )
  );

CREATE POLICY garmin_activities_staff_select
  ON public.garmin_activities
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach')
        AND p.approval_status = 'approved'
    )
  );

NOTIFY pgrst, 'reload schema';
