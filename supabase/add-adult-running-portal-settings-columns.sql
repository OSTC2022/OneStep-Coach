-- 성인 러닝 포털 설정 컬럼을 한 번에 맞춘다. 이미 있으면 건너뛴다.
ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_league_label TEXT;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_title TEXT;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_notice TEXT;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_ranking_reference_date DATE;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_ranking_cycle_start_date DATE;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_ranking_caption TEXT;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_header_style JSONB;

ALTER TABLE public.center_settings
  ADD COLUMN IF NOT EXISTS adult_running_portal_ranking_caption_style JSONB;

ALTER TABLE public.running_leagues
  ADD COLUMN IF NOT EXISTS beat_rival_member_id UUID REFERENCES public.members(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.center_settings.adult_running_portal_league_label IS '성인 러닝 포털 상단 리그 문구';
COMMENT ON COLUMN public.center_settings.adult_running_portal_title IS '성인 러닝 포털 메인 제목';
COMMENT ON COLUMN public.center_settings.adult_running_portal_notice IS '성인 러닝 포털 공지사항';
COMMENT ON COLUMN public.center_settings.adult_running_portal_ranking_reference_date IS '랭킹 기본 기준일';
COMMENT ON COLUMN public.center_settings.adult_running_portal_ranking_cycle_start_date IS '마일리지·출석 랭킹 기간 시작일';
COMMENT ON COLUMN public.center_settings.adult_running_portal_ranking_caption IS '랭킹 헤더 우측 한줄 문구';
COMMENT ON COLUMN public.center_settings.adult_running_portal_header_style IS '성인 러닝 포털 상단 헤더 스타일';
COMMENT ON COLUMN public.center_settings.adult_running_portal_ranking_caption_style IS '랭킹 한줄 문구 스타일';
