-- =============================================================================
-- 크루허브(CrewHub) 전체 광장(라운지) — 모든 크루원이 함께 쓰는 정보 교류 게시판
--   · 크루방(crew_posts: 해당 크루 크루원 전용)과 완전히 분리된 별도 테이블
--   · 읽기: 누구나(비로그인 포함) / 글·댓글·좋아요 작성: 로그인한 크루원(소속 크루 무관)
--   · RLS ON + 정책 없음 + anon/authenticated REVOKE → 앱 서버(service role)만 접근
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.crew_lounge_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID REFERENCES public.crew_members(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('joint_run', 'race', 'tips', 'gear', 'free')),
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_lounge_posts_created_idx
  ON public.crew_lounge_posts (pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS public.crew_lounge_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.crew_lounge_posts(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.crew_members(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crew_lounge_comments_post_idx
  ON public.crew_lounge_comments (post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.crew_lounge_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.crew_lounge_posts(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.crew_members(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crew_lounge_likes_post_member_key UNIQUE (post_id, member_id)
);

ALTER TABLE public.crew_lounge_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_lounge_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_lounge_likes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.crew_lounge_posts FROM anon, authenticated;
REVOKE ALL ON public.crew_lounge_comments FROM anon, authenticated;
REVOKE ALL ON public.crew_lounge_likes FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
