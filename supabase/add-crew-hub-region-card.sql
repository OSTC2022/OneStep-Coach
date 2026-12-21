-- =============================================================================
-- 크루허브(CrewHub) — 크루 지역·소개·정기런 안내 + 구독 전용 소개 카드 꾸미기
--   · region             활동 지역 ('서울'|'경기'|'인천'|'부산'|'대구'|'대전'|'광주'|'제주'|'기타')
--   · description        크루 소개글
--   · regular_run_info   정기런 요일/장소 안내
--   · card_border_style  구독 전용 테두리 테마 ('default'|'gradient'|'neon'|'gold')
--   · card_font_style    구독 전용 글씨체 스타일 ('sans'|'sport'|'serif'|'mono')
--   · Supabase SQL Editor / Management API에서 실행 (재실행 안전)
-- =============================================================================

ALTER TABLE public.crews ADD COLUMN IF NOT EXISTS region TEXT;
ALTER TABLE public.crews ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.crews ADD COLUMN IF NOT EXISTS regular_run_info TEXT;
ALTER TABLE public.crews ADD COLUMN IF NOT EXISTS card_border_style TEXT;
ALTER TABLE public.crews ADD COLUMN IF NOT EXISTS card_font_style TEXT;

UPDATE public.crews SET region = '기타' WHERE region IS NULL OR region = '';
UPDATE public.crews SET card_border_style = 'default' WHERE card_border_style IS NULL;
UPDATE public.crews SET card_font_style = 'sans' WHERE card_font_style IS NULL;

ALTER TABLE public.crews ALTER COLUMN region SET DEFAULT '기타';
ALTER TABLE public.crews ALTER COLUMN region SET NOT NULL;
ALTER TABLE public.crews ALTER COLUMN card_border_style SET DEFAULT 'default';
ALTER TABLE public.crews ALTER COLUMN card_border_style SET NOT NULL;
ALTER TABLE public.crews ALTER COLUMN card_font_style SET DEFAULT 'sans';
ALTER TABLE public.crews ALTER COLUMN card_font_style SET NOT NULL;

ALTER TABLE public.crews DROP CONSTRAINT IF EXISTS crews_region_check;
ALTER TABLE public.crews ADD CONSTRAINT crews_region_check
  CHECK (region IN ('서울', '경기', '인천', '부산', '대구', '대전', '광주', '제주', '기타'));

ALTER TABLE public.crews DROP CONSTRAINT IF EXISTS crews_card_border_style_check;
ALTER TABLE public.crews ADD CONSTRAINT crews_card_border_style_check
  CHECK (card_border_style IN ('default', 'gradient', 'neon', 'gold'));

ALTER TABLE public.crews DROP CONSTRAINT IF EXISTS crews_card_font_style_check;
ALTER TABLE public.crews ADD CONSTRAINT crews_card_font_style_check
  CHECK (card_font_style IN ('sans', 'sport', 'serif', 'mono'));

CREATE INDEX IF NOT EXISTS crews_region_idx ON public.crews (region);

-- 1호 크루(부스터 러닝크루) 지역은 경기(오산)로 지정
UPDATE public.crews SET region = '경기'
WHERE invite_code = 'BOOSTER' AND region = '기타';

NOTIFY pgrst, 'reload schema';
