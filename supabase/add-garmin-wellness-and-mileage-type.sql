-- 가민 수면·안정시심박·VO2Max·바디배터리·스트레스와 활동 세부 지표 저장
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 운영 반영은 별도 요청이 있을 때만 적용합니다.

ALTER TABLE public.running_league_mileage_logs
  ADD COLUMN IF NOT EXISTS activity_type TEXT,
  ADD COLUMN IF NOT EXISTS max_heart_rate INTEGER;

COMMENT ON COLUMN public.running_league_mileage_logs.activity_type IS
  '훈련 유형. 예: treadmill_running, interval, easy, long';
COMMENT ON COLUMN public.running_league_mileage_logs.max_heart_rate IS
  '운동 중 최대 심박수';

ALTER TABLE public.garmin_activities
  ADD COLUMN IF NOT EXISTS max_hr INTEGER,
  ADD COLUMN IF NOT EXISTS avg_speed_mps NUMERIC,
  ADD COLUMN IF NOT EXISTS avg_cadence NUMERIC,
  ADD COLUMN IF NOT EXISTS vo2max NUMERIC;

COMMENT ON COLUMN public.garmin_activities.max_hr IS '가민 최대 심박수';
COMMENT ON COLUMN public.garmin_activities.avg_speed_mps IS '가민 평균 속도 m/s';
COMMENT ON COLUMN public.garmin_activities.avg_cadence IS '가민 평균 케이던스 spm';
COMMENT ON COLUMN public.garmin_activities.vo2max IS '활동 또는 사용자 VO2Max';

CREATE TABLE IF NOT EXISTS public.garmin_wellness_daily (
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  metric_date DATE NOT NULL,
  vo2max NUMERIC,
  sleep_seconds INTEGER,
  sleep_score INTEGER,
  resting_hr INTEGER,
  body_battery INTEGER,
  stress INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, metric_date)
);

ALTER TABLE public.garmin_wellness_daily
  ADD COLUMN IF NOT EXISTS body_battery INTEGER,
  ADD COLUMN IF NOT EXISTS stress INTEGER;

ALTER TABLE public.garmin_wellness_daily ENABLE ROW LEVEL SECURITY;

NOTIFY pgrst, 'reload schema';
