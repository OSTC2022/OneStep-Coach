-- 가민 Health API 과거 데이터(백필) 요청 로그
--   · 가민 연동 직후 자동 요청 + 크루허브/원스텝의 수동 [과거 가민 기록 불러오기] 요청 결과를 기록한다.
--   · 크루허브 /me 화면의 '과거 가민 기록 불러오기' 상태 표시가 이 테이블의 최신 행을 읽는다.
-- Supabase SQL Editor에서 실행 (재실행 안전)

CREATE TABLE IF NOT EXISTS public.garmin_backfill_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL DEFAULT 'onestep',      -- 'onestep' | 'crewhub'
  member_id UUID,                             -- scope 에 따른 회원 id (onestep: members.id, crewhub: crew_members.id)
  garmin_user_id TEXT,
  summary_type TEXT NOT NULL DEFAULT 'activities',  -- 'activities' | 'userMetrics'
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  http_status INTEGER,
  status TEXT NOT NULL,                       -- accepted | duplicate | permission_denied | unauthorized | rate_limited | bad_request | unsupported | error
  message TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS garmin_backfill_log_user_idx
  ON public.garmin_backfill_log (garmin_user_id, requested_at DESC);

CREATE INDEX IF NOT EXISTS garmin_backfill_log_member_idx
  ON public.garmin_backfill_log (member_id, requested_at DESC);

ALTER TABLE public.garmin_backfill_log ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.garmin_backfill_log IS
  '가민 Health API 과거 데이터 백필(backfill) 요청 로그 — 서버(service role) 전용, RLS 차단';

NOTIFY pgrst, 'reload schema';
