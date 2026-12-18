-- 회원 목표 체중
-- Supabase SQL Editor에서 실행 (재실행 안전)

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS target_weight_kg NUMERIC;

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_target_weight_kg_range;

ALTER TABLE public.members
  ADD CONSTRAINT members_target_weight_kg_range
  CHECK (
    target_weight_kg IS NULL
    OR (target_weight_kg >= 35 AND target_weight_kg <= 150)
  );

COMMENT ON COLUMN public.members.target_weight_kg IS '회원이 체중관리에서 설정한 목표 체중(kg)';

NOTIFY pgrst, 'reload schema';
