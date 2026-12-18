-- 회원 러닝화 마일리지
-- Supabase SQL Editor에서 실행 (재실행 안전)

CREATE TABLE IF NOT EXISTS public.member_shoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT,
  target_km NUMERIC(8, 2) NOT NULL DEFAULT 600,
  initial_km NUMERIC(8, 2) NOT NULL DEFAULT 0,
  is_default BOOLEAN NOT NULL DEFAULT false,
  is_retired BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT member_shoes_name_check CHECK (char_length(btrim(name)) > 0),
  CONSTRAINT member_shoes_target_km_check CHECK (target_km > 0),
  CONSTRAINT member_shoes_initial_km_check CHECK (initial_km >= 0)
);

CREATE INDEX IF NOT EXISTS member_shoes_member_id_idx
  ON public.member_shoes (member_id, is_retired, created_at DESC);

-- 회원당 기본 신발은 1개만
CREATE UNIQUE INDEX IF NOT EXISTS member_shoes_one_default_idx
  ON public.member_shoes (member_id)
  WHERE is_default;

CREATE OR REPLACE FUNCTION public.member_shoes_before_write()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.name := btrim(NEW.name);
  NEW.brand := NULLIF(btrim(COALESCE(NEW.brand, '')), '');

  IF NEW.is_retired THEN
    NEW.is_default := false;
  END IF;

  IF NEW.is_default THEN
    UPDATE public.member_shoes
    SET is_default = false
    WHERE member_id = NEW.member_id
      AND id IS DISTINCT FROM NEW.id
      AND is_default;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS member_shoes_before_write ON public.member_shoes;
CREATE TRIGGER member_shoes_before_write
  BEFORE INSERT OR UPDATE ON public.member_shoes
  FOR EACH ROW
  EXECUTE FUNCTION public.member_shoes_before_write();

ALTER TABLE public.running_league_mileage_logs
  ADD COLUMN IF NOT EXISTS shoe_id UUID REFERENCES public.member_shoes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS running_league_mileage_logs_shoe_id_idx
  ON public.running_league_mileage_logs (shoe_id)
  WHERE shoe_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.mileage_log_shoe_owner_check()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.shoe_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.member_shoes s
    WHERE s.id = NEW.shoe_id
      AND s.member_id = NEW.member_id
  ) THEN
    RAISE EXCEPTION 'shoe_id must belong to the same member';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mileage_log_shoe_owner_check ON public.running_league_mileage_logs;
CREATE TRIGGER mileage_log_shoe_owner_check
  BEFORE INSERT OR UPDATE OF shoe_id, member_id ON public.running_league_mileage_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.mileage_log_shoe_owner_check();

ALTER TABLE public.member_shoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_shoes_self_select ON public.member_shoes;
DROP POLICY IF EXISTS member_shoes_self_insert ON public.member_shoes;
DROP POLICY IF EXISTS member_shoes_self_update ON public.member_shoes;
DROP POLICY IF EXISTS member_shoes_self_delete ON public.member_shoes;
DROP POLICY IF EXISTS member_shoes_staff_select ON public.member_shoes;
DROP POLICY IF EXISTS member_shoes_staff_write ON public.member_shoes;

DO $$
BEGIN
  IF to_regprocedure('public.current_member_id()') IS NOT NULL THEN
    CREATE POLICY member_shoes_self_select
      ON public.member_shoes
      FOR SELECT TO authenticated
      USING (member_id = public.current_member_id());

    CREATE POLICY member_shoes_self_insert
      ON public.member_shoes
      FOR INSERT TO authenticated
      WITH CHECK (member_id = public.current_member_id());

    CREATE POLICY member_shoes_self_update
      ON public.member_shoes
      FOR UPDATE TO authenticated
      USING (member_id = public.current_member_id())
      WITH CHECK (member_id = public.current_member_id());

    CREATE POLICY member_shoes_self_delete
      ON public.member_shoes
      FOR DELETE TO authenticated
      USING (member_id = public.current_member_id());
  ELSE
    RAISE NOTICE 'public.current_member_id() 없음 — 회원 본인 정책 생략. fix-member-self-read-rls.sql 을 먼저 실행하세요.';
  END IF;
END $$;

CREATE POLICY member_shoes_staff_select
  ON public.member_shoes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

CREATE POLICY member_shoes_staff_write
  ON public.member_shoes
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role IN ('admin', 'coach', 'instructor')
        AND p.approval_status = 'approved'
    )
  );

COMMENT ON TABLE public.member_shoes IS '회원 러닝화. 누적 거리 = initial_km + 연결된 mileage log distance_km 합';
COMMENT ON COLUMN public.running_league_mileage_logs.shoe_id IS '이 기록에 사용한 러닝화. 미지정이면 NULL';

NOTIFY pgrst, 'reload schema';
