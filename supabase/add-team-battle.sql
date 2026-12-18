-- 코치팀 vs 회원팀 대결 (이겨라 탭)
-- Supabase SQL Editor에서 실행 (재실행 안전)

CREATE TABLE IF NOT EXISTS public.team_battle_seasons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'upcoming'
    CHECK (status IN ('upcoming', 'active', 'ended')),
  coach_team_name TEXT NOT NULL DEFAULT '코치팀',
  member_team_name TEXT NOT NULL DEFAULT '회원팀',
  coach_target_km NUMERIC NOT NULL DEFAULT 400 CHECK (coach_target_km > 0),
  member_target_km NUMERIC NOT NULL DEFAULT 1200 CHECK (member_target_km > 0),
  pledge_text TEXT NOT NULL DEFAULT '',
  winner_team TEXT CHECK (winner_team IS NULL OR winner_team IN ('coach', 'member', 'draw')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT team_battle_seasons_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS team_battle_seasons_status_idx
  ON public.team_battle_seasons (status, start_date DESC);

CREATE TABLE IF NOT EXISTS public.team_battle_coach_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  season_id UUID NOT NULL REFERENCES public.team_battle_seasons(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT team_battle_coach_members_season_member_key UNIQUE (season_id, member_id)
);

CREATE INDEX IF NOT EXISTS team_battle_coach_members_season_idx
  ON public.team_battle_coach_members (season_id);

ALTER TABLE public.team_battle_seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_battle_coach_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS team_battle_seasons_read ON public.team_battle_seasons;
DROP POLICY IF EXISTS team_battle_seasons_admin_write ON public.team_battle_seasons;
DROP POLICY IF EXISTS team_battle_coach_members_read ON public.team_battle_coach_members;
DROP POLICY IF EXISTS team_battle_coach_members_admin_write ON public.team_battle_coach_members;

-- 로그인한 사용자는 회차·코치편 목록 조회
CREATE POLICY team_battle_seasons_read
  ON public.team_battle_seasons
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY team_battle_coach_members_read
  ON public.team_battle_coach_members
  FOR SELECT TO authenticated
  USING (true);

-- 쓰기는 관리자만 (서버 액션은 service role도 사용)
CREATE POLICY team_battle_seasons_admin_write
  ON public.team_battle_seasons
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
        AND p.approval_status = 'approved'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
        AND p.approval_status = 'approved'
    )
  );

CREATE POLICY team_battle_coach_members_admin_write
  ON public.team_battle_coach_members
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
        AND p.approval_status = 'approved'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
        AND p.approval_status = 'approved'
    )
  );

NOTIFY pgrst, 'reload schema';
