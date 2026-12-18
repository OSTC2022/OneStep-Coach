-- 대표 뱃지 장착
-- Supabase SQL Editor에서 실행 (재실행 안전)
-- 선행: supabase/add-member-running-badges.sql

ALTER TABLE public.member_badges
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS featured_badge_initialized BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS member_badges_one_featured_idx
  ON public.member_badges (member_id)
  WHERE is_featured;

COMMENT ON COLUMN public.member_badges.is_featured IS '회원이 랭킹 이름 옆에 노출하는 대표 뱃지. 회원당 최대 1개';
COMMENT ON COLUMN public.members.featured_badge_initialized IS '대표 뱃지를 자동 지정했거나 회원이 직접 고른 적이 있으면 true';

NOTIFY pgrst, 'reload schema';
