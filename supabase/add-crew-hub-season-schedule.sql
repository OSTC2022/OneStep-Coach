-- =============================================================================
-- 크루허브(CrewHub) 시즌(챌린지) 시작/종료 시각 예약 + 상태 관리
--   crew_seasons.starts_at / ends_at (TIMESTAMPTZ) · status ('scheduled'|'active'|'ended')
--   · starts_at <= now < ends_at 인 동안에만 시즌 집계(랭킹)가 열린다.
--   · status 는 참고용 저장값이고, 앱은 starts_at/ends_at 시각으로 phase 를 계산한다.
--   · Supabase SQL Editor / Management API에서 실행 (재실행 안전)
-- =============================================================================

ALTER TABLE public.crew_seasons ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ;
ALTER TABLE public.crew_seasons ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ;
ALTER TABLE public.crew_seasons ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE public.crew_seasons ADD COLUMN IF NOT EXISTS activated_at TIMESTAMPTZ;
ALTER TABLE public.crew_seasons ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

-- 기존 시즌 백필: start_date 00:00 KST ~ end_date 다음 날 00:00 KST(미포함)
UPDATE public.crew_seasons
SET starts_at = (start_date::timestamp AT TIME ZONE 'Asia/Seoul')
WHERE starts_at IS NULL;

UPDATE public.crew_seasons
SET ends_at = ((end_date + 1)::timestamp AT TIME ZONE 'Asia/Seoul')
WHERE ends_at IS NULL;

UPDATE public.crew_seasons
SET status = CASE
  WHEN is_active IS FALSE THEN 'ended'
  WHEN now() < starts_at THEN 'scheduled'
  WHEN now() >= ends_at THEN 'ended'
  ELSE 'active'
END
WHERE status IS NULL;

ALTER TABLE public.crew_seasons ALTER COLUMN status SET DEFAULT 'scheduled';
ALTER TABLE public.crew_seasons ALTER COLUMN status SET NOT NULL;

ALTER TABLE public.crew_seasons DROP CONSTRAINT IF EXISTS crew_seasons_status_check;
ALTER TABLE public.crew_seasons ADD CONSTRAINT crew_seasons_status_check
  CHECK (status IN ('scheduled', 'active', 'ended'));

CREATE INDEX IF NOT EXISTS crew_seasons_window_idx ON public.crew_seasons (starts_at, ends_at);

NOTIFY pgrst, 'reload schema';
