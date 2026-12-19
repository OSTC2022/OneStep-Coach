-- Strava OAuth + Webhook 연동
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 실제 마일리지 테이블은 running_league_mileage_logs 입니다.

CREATE TABLE IF NOT EXISTS public.strava_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  strava_athlete_id BIGINT NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at BIGINT NOT NULL,
  connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT strava_connections_member_id_key UNIQUE (member_id),
  CONSTRAINT strava_connections_strava_athlete_id_key UNIQUE (strava_athlete_id)
);

CREATE INDEX IF NOT EXISTS strava_connections_athlete_id_idx
  ON public.strava_connections (strava_athlete_id);

ALTER TABLE public.running_league_mileage_logs
  ADD COLUMN IF NOT EXISTS external_activity_id TEXT;

-- 기존 source 값(manual/lesson/import/other)은 유지하고 garmin·strava를 추가합니다.
ALTER TABLE public.running_league_mileage_logs
  DROP CONSTRAINT IF EXISTS running_league_mileage_logs_source_check;

ALTER TABLE public.running_league_mileage_logs
  ADD CONSTRAINT running_league_mileage_logs_source_check
  CHECK (source IN ('manual', 'lesson', 'import', 'other', 'garmin', 'strava'));

CREATE UNIQUE INDEX IF NOT EXISTS running_league_mileage_logs_source_external_uidx
  ON public.running_league_mileage_logs (source, external_activity_id)
  WHERE external_activity_id IS NOT NULL;

COMMENT ON COLUMN public.running_league_mileage_logs.external_activity_id IS
  '가민·스트라바 등 외부 활동 ID. (source, external_activity_id) 유니크로 중복 저장을 막습니다.';

ALTER TABLE public.strava_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS strava_connections_self_select ON public.strava_connections;
DROP POLICY IF EXISTS strava_connections_staff_select ON public.strava_connections;

DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    CREATE POLICY strava_connections_self_select
      ON public.strava_connections
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());
  ELSE
    RAISE NOTICE 'public.current_member_id() 없음 — 회원 본인 열람 정책 생략.';
  END IF;
END $$;

CREATE POLICY strava_connections_staff_select
  ON public.strava_connections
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
