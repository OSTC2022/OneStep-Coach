-- 가민 Activity Details(구간/랩 상세) 원장 — activityDetails push 를 사용자별로 보관
-- Supabase SQL Editor에서 실행 (재실행 안전)
--
-- 용도
--  · Garmin Health API activityDetails push 로 받은 정규화 랩(laps) + 원본 요약(detail_summary) + samples 개수를 보관.
--  · Summary(activities) push 보다 activityDetails 가 먼저 도착해도 유실되지 않고,
--    뒤늦게 도착한 garmin_activities · crew_mileage_logs 행의 raw_payload 에 랩을 다시 붙일 수 있게 한다.
--  · service_role(웹훅) 전용 — 클라이언트 정책 없음.

CREATE TABLE IF NOT EXISTS public.garmin_activity_details (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  garmin_user_id TEXT NOT NULL,
  summary_id TEXT NOT NULL,
  activity_id TEXT,
  raw_summary_id TEXT,
  laps JSONB NOT NULL DEFAULT '[]'::jsonb,
  laps_count INTEGER NOT NULL DEFAULT 0,
  samples_count INTEGER NOT NULL DEFAULT 0,
  route_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  route_points_count INTEGER NOT NULL DEFAULT 0,
  detail_summary JSONB,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT garmin_activity_details_user_summary_key UNIQUE (garmin_user_id, summary_id)
);

CREATE INDEX IF NOT EXISTS garmin_activity_details_activity_id_idx
  ON public.garmin_activity_details (activity_id);

ALTER TABLE public.garmin_activity_details ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
