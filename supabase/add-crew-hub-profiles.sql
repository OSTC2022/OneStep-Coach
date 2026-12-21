-- =============================================================================
-- 크루허브(CrewHub) 크루원 프로필 — 한 줄 소개 · 개인 PB(선택 입력)
--   · crew_members 에 컬럼만 추가한다 (원스텝 테이블과 무관)
--   · 재실행 안전 (idempotent)
-- =============================================================================

ALTER TABLE public.crew_members ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE public.crew_members ADD COLUMN IF NOT EXISTS pb_5k TEXT;
ALTER TABLE public.crew_members ADD COLUMN IF NOT EXISTS pb_10k TEXT;
ALTER TABLE public.crew_members ADD COLUMN IF NOT EXISTS pb_half TEXT;
ALTER TABLE public.crew_members ADD COLUMN IF NOT EXISTS pb_full TEXT;

NOTIFY pgrst, 'reload schema';
