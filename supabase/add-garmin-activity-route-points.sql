-- 가민 Activity Details GPS 코스(routePoints) 원장 컬럼 추가 — Supabase SQL Editor에서 실행 (재실행 안전)
--
-- 용도
--  · activityDetails.samples[] 의 latitudeInDegree / longitudeInDegree 를 균등 리샘플(최대 200점)·
--    소수점 5자리 [lat, lng] 튜플로 압축해 garmin_activities.raw_payload.routePoints ·
--    crew_mileage_logs.raw_payload.routePoints 로 병합하기 전, Summary 보다 먼저 도착한 좌표를 보관한다.
--  · 기존 laps/laps_count 는 그대로이고 컬럼만 추가한다 (기존 행 데이터 무변경).

ALTER TABLE public.garmin_activity_details
  ADD COLUMN IF NOT EXISTS route_points JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS route_points_count INTEGER NOT NULL DEFAULT 0;

NOTIFY pgrst, 'reload schema';
