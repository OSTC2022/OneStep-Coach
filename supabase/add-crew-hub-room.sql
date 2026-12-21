-- =============================================================================
-- 크루허브(CrewHub) 크루방(카페) — 공지 · 정기런·번개 · 훈련인증·자유 · 코스·대회 · 장비·질문
--   · 원스텝(onesteptc) 테이블과 완전히 분리된 crew_* 테이블만 만든다.
--   · RLS ON + 정책 없음 + anon/authenticated REVOKE → 앱 서버(service role)만 접근
--   · 재실행 안전 (idempotent)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.crew_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.crew_members(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('notice', 'meetup', 'training', 'course', 'gear')),
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  meetup_at TIMESTAMPTZ,
  meetup_place TEXT,
  meetup_pace TEXT,
  meetup_capacity INTEGER,
  course_km NUMERIC(6, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_posts_crew_idx
  ON public.crew_posts (crew_id, pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS crew_posts_crew_category_idx
  ON public.crew_posts (crew_id, category);

CREATE TABLE IF NOT EXISTS public.crew_post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.crew_posts(id) ON DELETE CASCADE,
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.crew_members(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_post_comments_post_idx
  ON public.crew_post_comments (post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.crew_post_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.crew_posts(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_post_likes_post_member_key UNIQUE (post_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.crew_meetup_rsvps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.crew_posts(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_meetup_rsvps_post_member_key UNIQUE (post_id, member_id)
);
CREATE INDEX IF NOT EXISTS crew_meetup_rsvps_post_idx
  ON public.crew_meetup_rsvps (post_id);

ALTER TABLE public.crew_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_post_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_meetup_rsvps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.crew_posts FROM anon, authenticated;
REVOKE ALL ON public.crew_post_comments FROM anon, authenticated;
REVOKE ALL ON public.crew_post_likes FROM anon, authenticated;
REVOKE ALL ON public.crew_meetup_rsvps FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
