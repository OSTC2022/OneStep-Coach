/**
 * 원스텝 트레이닝 랩(/pace) 투명 PNG 오버레이 스티커 — 순수 데이터·템플릿 매핑 (서버·클라이언트·단위 테스트 공용)
 *
 *  · 브라우저 Canvas 렌더러(components/pace/run-sticker-canvas.ts)가 이 모듈의 뷰모델만 보고 1080×1920 PNG 를 그린다.
 *  · 배경은 완전 투명(α=0) — 사진·인스타 스토리 위에 얹는 오버레이 전용이다.
 *  · 실제 가민 스플릿/랩 데이터(raw_payload.laps)가 없는 기록에는 가짜 숫자를 만들지 않는다 (빈 배열 → 안내 상태).
 *  · `@/` 별칭 import 없이 단독으로 동작하게 둔다 (node --test 타입 스트리핑 단위 테스트용).
 */

export const STICKER_WIDTH = 1080;
export const STICKER_HEIGHT = 1920;
/** 하단 워드마크 — 타 브랜드 로고·이름은 절대 쓰지 않는다 */
export const STICKER_BRAND = "ONESTEP";

/** 구간/랩 상세 데이터가 없는 기록의 안내 — 제목 */
export const STICKER_NO_SPLIT_TITLE = "이 기록엔 구간/랩 상세 데이터가 없어요";
/** 구간/랩 상세 데이터가 없는 기록의 안내 — 보조/하단 배너 문구 */
export const STICKER_NO_SPLIT_SUB = "앞으로 새로 뛰는 가민 러닝부터 자동으로 채워져요";
/** 템플릿 안내 상태 대표 문구 (제목) */
export const STICKER_NO_SPLIT_MESSAGE = STICKER_NO_SPLIT_TITLE;

export const STICKER_NO_HR_MESSAGE = "이 기록엔 심박 데이터가 없어요";

/** GPS 코스 데이터가 없는 기록(트레드밀 등)의 안내 — 제목 */
export const STICKER_NO_ROUTE_TITLE = "이 기록엔 GPS 코스 데이터가 없어요";
/** GPS 코스 데이터가 없는 기록의 안내 — 보조 문구 (기술 용어 금지) */
export const STICKER_NO_ROUTE_SUB = "야외 러닝을 가민으로 뛰면 코스 선이 자동으로 그려져요";

/* ── 템플릿 8종 ─────────────────────────────────────────────── */

export type StickerTemplateId =
  | "vertical"
  | "minimalBar"
  | "heroNumber"
  | "withHr"
  | "recordCard"
  | "kmSplits"
  | "lapSplits"
  | "route";

export type StickerTemplateDef = {
  id: StickerTemplateId;
  name: string;
  /** 한 줄 소개 */
  sub: string;
};

/** 스와이프 순서 그대로 — 점 인디케이터(●○○○○○○○) 8개 */
export const STICKER_TEMPLATES: readonly StickerTemplateDef[] = [
  { id: "vertical", name: "기본 세로형", sub: "거리 · 페이스 · 시간 + 날짜 + ONESTEP" },
  { id: "minimalBar", name: "미니멀 하단 바", sub: "셀카·풍경 사진 아래 얇은 가로 1줄" },
  { id: "heroNumber", name: "큰 숫자 히어로", sub: "초대형 km 숫자 포스터형" },
  { id: "withHr", name: "심박 · 강도 포함", sub: "거리 · 페이스 · 시간 + 평균 심박 + 훈련 존 배지" },
  { id: "recordCard", name: "날짜 · 타입 기록 카드", sub: "날짜 · 활동 유형(러닝/트레드밀) · 핵심 수치" },
  { id: "kmSplits", name: "KM Splits 구간 막대", sub: "실제 1km별 페이스 가로 막대 그래프" },
  { id: "lapSplits", name: "랩타임 스플릿", sub: "실제 워치 랩별 페이스 가로 막대 그래프" },
  { id: "route", name: "GPS 코스 라인", sub: "지도 없이 뛴 코스 선만 투명하게" },
];

export function stickerTemplateById(id: StickerTemplateId): StickerTemplateDef {
  return STICKER_TEMPLATES.find((t) => t.id === id) ?? STICKER_TEMPLATES[0];
}

/* ── 스타일 토글이 고르는 것 (사진 밝기 대응) ─────────────────── */

export type StickerTextThemeId = "white" | "black";

export type StickerTextThemeDef = {
  id: StickerTextThemeId;
  name: string;
  hint: string;
  /** 글자색 */
  color: string;
  /** 보조 글자색 */
  subColor: string;
  /** 글자 뒤 그림자 — 어두운 사진=검정 그림자, 밝은 사진=흰 그림자 */
  shadow: string;
  /** 반투명 판(미니멀 바·카드·안내 박스) 배경 */
  panel: string;
  /** 판 테두리 */
  panelStroke: string;
};

export const STICKER_TEXT_THEMES: readonly StickerTextThemeDef[] = [
  {
    id: "white",
    name: "화이트",
    hint: "어두운 사진 위",
    color: "#FFFFFF",
    subColor: "rgba(255,255,255,0.84)",
    shadow: "rgba(2,6,23,0.55)",
    panel: "rgba(10,15,20,0.48)",
    panelStroke: "rgba(255,255,255,0.62)",
  },
  {
    id: "black",
    name: "블랙",
    hint: "밝은 사진 위",
    color: "#0A0F14",
    subColor: "rgba(10,15,20,0.78)",
    shadow: "rgba(255,255,255,0.9)",
    panel: "rgba(255,255,255,0.82)",
    panelStroke: "rgba(10,15,20,0.5)",
  },
];

export function stickerThemeById(id: StickerTextThemeId): StickerTextThemeDef {
  return STICKER_TEXT_THEMES.find((t) => t.id === id) ?? STICKER_TEXT_THEMES[0];
}

export type StickerAccentId = "lime" | "blue" | "orange";

export type StickerAccentDef = {
  id: StickerAccentId;
  name: string;
  color: string;
  /** 포인트 컬러 위에 얹는 글자색 */
  onColor: string;
};

/** 기본 포인트 컬러 — 원스텝 브랜드 라임 (배열 1번째 = 기본값) */
export const STICKER_DEFAULT_ACCENT: StickerAccentId = "lime";

export const STICKER_ACCENTS: readonly StickerAccentDef[] = [
  { id: "lime", name: "라임", color: "#A3E635", onColor: "#0A0F14" },
  { id: "blue", name: "블루", color: "#2563EB", onColor: "#FFFFFF" },
  { id: "orange", name: "오렌지", color: "#F95D1F", onColor: "#FFFFFF" },
];

export function stickerAccentById(id: StickerAccentId): StickerAccentDef {
  return STICKER_ACCENTS.find((a) => a.id === id) ?? STICKER_ACCENTS[0];
}

/* ── 랩 · 스플릿 ───────────────────────────────────────────── */

export type StickerLap = {
  index: number;
  distanceKm: number;
  durationSeconds: number;
  paceSecPerKm: number;
  avgHr?: number | null;
};

export type StickerSplit = {
  index: number;
  /** KM Splits: "1" · 랩 스플릿: "1랩" */
  label: string;
  distanceKm: number;
  paceSecPerKm: number;
  /** 4'32" */
  paceLabel: string;
  /** 35~100 — 빠를수록 긴 막대 */
  barPct: number;
  /** 1km 미만 부분 랩 (마지막 세션 종료 랩 등) */
  isPartial: boolean;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function applyBars(items: StickerSplit[]): StickerSplit[] {
  if (items.length === 0) return [];
  const paces = items.map((i) => i.paceSecPerKm);
  const fastest = Math.min(...paces);
  const slowest = Math.max(...paces);
  return items.map((item) => {
    const pct =
      slowest - fastest < 0.5
        ? 82
        : 35 + ((slowest - item.paceSecPerKm) / (slowest - fastest)) * 65;
    return { ...item, barPct: Math.round(pct) };
  });
}

/**
 * KM Splits — 1km 자동 랩(distanceKm ≈ 1.0)만 골라 1km 구간 막대로 만든다.
 *  1km 랩이 없으면(간격주 400m 랩만 있는 경우 등) 빈 배열 — 가짜로 쪼개지 않는다.
 */
export function extractKmSplits(laps: StickerLap[] | null | undefined): StickerSplit[] {
  const picked = (laps ?? []).filter(
    (l) => l && l.distanceKm >= 0.9 && l.distanceKm <= 1.1 && l.paceSecPerKm > 0 && Number.isFinite(l.paceSecPerKm),
  );
  return applyBars(
    picked.map((l, i) => ({
      index: i + 1,
      label: String(i + 1),
      distanceKm: round2(l.distanceKm),
      paceSecPerKm: l.paceSecPerKm,
      paceLabel: formatStickerPace(l.paceSecPerKm),
      barPct: 0,
      isPartial: false,
    })),
  );
}

/** 랩타임 스플릿 — 실제 워치 랩 전체(부분 랩 포함)를 그대로 막대로 만든다 */
export function extractLapSplits(laps: StickerLap[] | null | undefined): StickerSplit[] {
  const picked = (laps ?? []).filter(
    (l) => l && l.distanceKm > 0 && l.paceSecPerKm > 0 && Number.isFinite(l.paceSecPerKm),
  );
  return applyBars(
    picked.map((l, i) => ({
      index: i + 1,
      label: `${i + 1}랩`,
      distanceKm: round2(l.distanceKm),
      paceSecPerKm: l.paceSecPerKm,
      paceLabel: formatStickerPace(l.paceSecPerKm),
      barPct: 0,
      isPartial: l.distanceKm < 0.9,
    })),
  );
}

/* ── raw_payload.laps → StickerLap[] ───────────────────────── */

const LAP_ARRAY_KEYS = [
  "laps",
  "lapDTOs",
  "lapSummaries",
  "activityLaps",
  "splits",
  "splitSummaries",
  "lap_dtos",
];

function toLapNum(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.includes(":")) {
      const parts = trimmed.split(":").map(Number);
      if (parts.some((n) => !Number.isFinite(n))) return null;
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return null;
    }
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function pickLapNum(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) {
      const n = toLapNum(obj[k]);
      if (n !== null) return n;
    }
  }
  return null;
}

function normalizeStickerLap(item: unknown, i: number): StickerLap | null {
  if (!item || typeof item !== "object") return null;
  const obj = item as Record<string, unknown>;

  let distanceKm = pickLapNum(obj, ["distanceKm", "distance_km", "distanceInKm"]);
  if (distanceKm === null) {
    const meters = pickLapNum(obj, [
      "distanceInMeters",
      "distanceMeters",
      "distance_meters",
      "distance",
    ]);
    // 가민 lapDTOs.distance / activity summary distance 는 미터 단위
    if (meters !== null) distanceKm = meters / 1000;
  }
  if (distanceKm === null || distanceKm <= 0) return null;

  let durationSeconds = pickLapNum(obj, [
    "durationSeconds",
    "durationInSeconds",
    "duration_seconds",
    "elapsedDuration",
    "duration",
    "elapsedTime",
    "time",
  ]);
  let paceSecPerKm = pickLapNum(obj, ["paceSecPerKm", "pace_sec_per_km"]);
  if ((durationSeconds === null || durationSeconds <= 0) && paceSecPerKm !== null && paceSecPerKm > 0) {
    durationSeconds = (paceSecPerKm * distanceKm);
  }
  if (durationSeconds === null || durationSeconds <= 0) return null;
  if (paceSecPerKm === null || paceSecPerKm <= 0) paceSecPerKm = durationSeconds / distanceKm;

  const avgHr = pickLapNum(obj, [
    "averageHR",
    "avgHr",
    "avg_hr",
    "averageHeartRateInBeatsPerMinute",
    "averageHeartRate",
    "heartRate",
  ]);
  const index = pickLapNum(obj, ["lapIndex", "index", "lap", "lapNumber", "order"]) ?? i + 1;
  return {
    index: Math.max(1, Math.round(index)),
    distanceKm: Math.round(distanceKm * 1000) / 1000,
    durationSeconds: Math.max(1, Math.round(durationSeconds)),
    paceSecPerKm: Math.round(paceSecPerKm * 100) / 100,
    avgHr: avgHr !== null && avgHr > 30 && avgHr < 260 ? Math.round(avgHr) : null,
  };
}

/**
 * garmin_activities.raw_payload 에서 구간/랩 배열을 꺼내 스티커용으로 정규화한다.
 *  · Activity Details 웹훅이 병합한 `raw_payload.laps`(camelCase 정규화 객체)와
 *    가민 개인 API FIT 랩, lapDTOs 형태를 모두 인식한다.
 *  · 랩 배열이 없으면 빈 배열을 돌려준다 (가짜 스플릿 생성 금지).
 */
export function extractStickerLapsFromRaw(raw: unknown): StickerLap[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  for (const key of LAP_ARRAY_KEYS) {
    const arr = obj[key];
    if (!Array.isArray(arr) || arr.length === 0) continue;
    const laps = arr
      .map((item, i) => normalizeStickerLap(item, i))
      .filter((lap): lap is StickerLap => lap !== null)
      .sort((a, b) => a.index - b.index);
    if (laps.length > 0) return laps.map((lap, i) => ({ ...lap, index: i + 1 }));
  }
  for (const nestedKey of ["activity", "summary", "detail", "activityDetail"]) {
    const nested = obj[nestedKey];
    if (nested && typeof nested === "object") {
      const found = extractStickerLapsFromRaw(nested);
      if (found.length > 0) return found;
    }
  }
  return [];
}

/* ── 심박 훈련 존 배지 (HRmax 비율 기준, /pace 심박 7구간과 같은 경계) ── */

export type StickerZoneDef = {
  key: string;
  label: string;
  lo: number;
  hi: number;
  color: string;
};

export const STICKER_HR_ZONES: readonly StickerZoneDef[] = [
  { key: "z1", label: "Z1 · 회복 조깅", lo: 0, hi: 65, color: "#94a3b8" },
  { key: "z2", label: "Z2 · 유산소 베이스", lo: 65, hi: 75, color: "#3b82f6" },
  { key: "z3", label: "Z3 · 지속주", lo: 75, hi: 82, color: "#22c55e" },
  { key: "subThreshold", label: "Sub-Threshold · 역치 이하", lo: 82, hi: 88, color: "#a3b018" },
  { key: "threshold", label: "Threshold · 젖산역치", lo: 88, hi: 92, color: "#f59e0b" },
  { key: "race10k", label: "10km 레이스 강도", lo: 92, hi: 95, color: "#f97316" },
  { key: "vo2max", label: "VO₂max · 고강도", lo: 95, hi: 101, color: "#ef4444" },
];

export type StickerZone = {
  key: string;
  /** "Z3 · 지속주" */
  label: string;
  /** 73 */
  percent: number;
};

export function computeStickerZone(
  avgHr: number | null | undefined,
  hrMax: number | null | undefined = 175,
): StickerZone | null {
  const hr = Number(avgHr);
  if (avgHr == null || !Number.isFinite(hr) || hr <= 30) return null;
  const max = hrMax != null && Number.isFinite(Number(hrMax)) && Number(hrMax) >= 100 ? Number(hrMax) : 175;
  const raw = (hr / max) * 100;
  const percent = Math.round(raw);
  const clamped = Math.max(0, Math.min(100, raw));
  const def =
    STICKER_HR_ZONES.find((z) => clamped >= z.lo && clamped < z.hi) ??
    STICKER_HR_ZONES[STICKER_HR_ZONES.length - 1];
  return { key: def.key, label: def.label, percent };
}

/* ── 포맷 ──────────────────────────────────────────────────── */

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export type DateParts = { y: number; m: number; d: number; wd: string };

export function parseStickerDateKey(dateKey: string | null | undefined): DateParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateKey ?? ""));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const wd = WEEKDAYS[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return { y, m: mo, d, wd };
}

/** "2026.12.22 (화)" */
export function formatStickerDateDot(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "-";
  return `${p.y}.${String(p.m).padStart(2, "0")}.${String(p.d).padStart(2, "0")} (${p.wd})`;
}

/** "12.22" */
export function formatStickerMonthDay(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "-";
  return `${String(p.m).padStart(2, "0")}.${String(p.d).padStart(2, "0")}`;
}

/** "12/22 (화)" */
export function formatStickerShortDate(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "-";
  return `${String(p.m).padStart(2, "0")}/${String(p.d).padStart(2, "0")} (${p.wd})`;
}

/** "화요일" */
export function formatStickerWeekdayKo(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  return p ? `${p.wd}요일` : "-";
}

/** 초/km → 4'32" */
export function formatStickerPace(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !Number.isFinite(Number(secPerKm)) || Number(secPerKm) <= 0) return "-";
  const total = Math.round(Number(secPerKm));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}'${String(s).padStart(2, "0")}"`;
}

/** 초 → 1:00:01 · 45:13 */
export function formatStickerClock(seconds: number | null | undefined): string {
  const total = Math.round(Number(seconds ?? 0));
  if (!Number.isFinite(total) || total <= 0) return "-";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** km → 13.22 (100km 이상은 소수 1자리) */
export function formatStickerKm(km: number | null | undefined): string {
  const n = Number(km ?? 0);
  if (!Number.isFinite(n)) return "0";
  if (n >= 100) return (Math.round(n * 10) / 10).toString();
  return (Math.round(n * 100) / 100).toString();
}

/** 활동 코드 → 표시 이름 (러닝/트레드밀 등) */
export function stickerActivityLabel(code: string | null | undefined): string {
  const t = String(code ?? "").toUpperCase();
  if (/TREADMILL|INDOOR/.test(t)) return "트레드밀 러닝";
  if (/TRAIL/.test(t)) return "트레일 러닝";
  if (/TRACK/.test(t)) return "트랙 러닝";
  if (/OUTDOOR|RUN/.test(t)) return "야외 러닝";
  return "러닝";
}

/** 다운로드 파일명 — onestep-run-2026-12-22.png */
export function stickerFileName(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "onestep-run.png";
  return `onestep-run-${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}.png`;
}

/* ── 기록 → 스티커 기록 ────────────────────────────────────── */

export type StickerRunRecord = {
  id: string;
  /** YYYY-MM-DD (KST 활동 날짜) */
  dateKey: string;
  distanceKm: number;
  durationSec: number | null;
  /** 초/km */
  paceSecPerKm: number | null;
  avgHr: number | null;
  maxHr: number | null;
  /** "트레드밀 러닝" · "야외 러닝" 등 */
  activityLabel: string;
  source: "garmin" | "manual" | "suunto" | "coros";
  laps: StickerLap[];
  /** 가민 activityDetails samples[] 에서 압축한 [위도, 경도] 코스 — 없으면 빈 배열 */
  routePoints: [number, number][];
};

export type StickerRecordInput = {
  id: string;
  dateKey: string;
  distanceKm: number | string | null | undefined;
  durationSec?: number | null;
  paceSecPerKm?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  activityLabel?: string | null;
  activityRaw?: string | null;
  source?: string | null;
  laps?: StickerLap[] | null;
  routePoints?: [number, number][] | null;
};

/* ── GPS 코스 ──────────────────────────────────────────────── */

/** [lat, lng] 튜플 배열을 검증해 정리한다 (유한수 · 위도 -90~90 · 경도 -180~180) */
export function sanitizeStickerRoutePoints(points: unknown): [number, number][] {
  if (!Array.isArray(points)) return [];
  const out: [number, number][] = [];
  for (const p of points) {
    if (!Array.isArray(p) || p.length < 2) continue;
    const lat = Number(p[0]);
    const lng = Number(p[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue;
    out.push([lat, lng]);
  }
  return out;
}

/**
 * garmin_activities.raw_payload 에서 GPS 코스를 꺼낸다.
 *  · Activity Details 웹훅이 병합한 `raw_payload.routePoints`([lat, lng] 튜플)를 읽는다.
 *  · 없으면 빈 배열 (가짜 코스 생성 금지).
 */
export function extractRoutePointsFromRaw(raw: unknown): [number, number][] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  const direct = sanitizeStickerRoutePoints(obj.routePoints);
  if (direct.length > 0) return direct;
  for (const nestedKey of ["activity", "summary", "detail", "activityDetail"]) {
    const nested = obj[nestedKey];
    if (nested && typeof nested === "object") {
      const found = extractRoutePointsFromRaw(nested);
      if (found.length > 0) return found;
    }
  }
  return [];
}

function validHr(v: number | null | undefined): number | null {
  const n = Number(v);
  return v != null && Number.isFinite(n) && n > 30 && n < 260 ? Math.round(n) : null;
}

export function buildStickerRecord(input: StickerRecordInput): StickerRunRecord {
  const distanceKm = Number(input.distanceKm ?? 0);
  const durationSec =
    input.durationSec != null && Number(input.durationSec) > 0 ? Math.round(Number(input.durationSec)) : null;
  const paceSecPerKm =
    input.paceSecPerKm != null && Number(input.paceSecPerKm) > 0
      ? Math.round(Number(input.paceSecPerKm))
      : durationSec && distanceKm > 0
        ? Math.round(durationSec / distanceKm)
        : null;
  const label =
    (input.activityLabel ?? "").trim() || stickerActivityLabel(input.activityRaw);
  const source =
    input.source === "manual"
      ? "manual"
      : input.source === "suunto"
        ? "suunto"
        : input.source === "coros"
          ? "coros"
          : "garmin";
  return {
    id: String(input.id ?? ""),
    dateKey: String(input.dateKey ?? "").slice(0, 10),
    distanceKm: Number.isFinite(distanceKm) ? distanceKm : 0,
    durationSec,
    paceSecPerKm,
    avgHr: validHr(input.avgHr),
    maxHr: validHr(input.maxHr),
    activityLabel: label,
    source,
    laps: Array.isArray(input.laps) ? input.laps : [],
    routePoints: sanitizeStickerRoutePoints(input.routePoints),
  };
}

/* ── 뷰모델 ────────────────────────────────────────────────── */

export type StickerViewModel = {
  dateDot: string;
  dateShort: string;
  monthDay: string;
  weekdayKo: string;
  activityLabel: string;
  /** "13.22" */
  distance: string;
  /** "13.22 km" */
  distanceText: string;
  /** "4'32"" */
  pace: string;
  /** "4'32"/km" */
  paceText: string;
  /** "1:00:01" */
  clock: string;
  avgHr: number | null;
  maxHr: number | null;
  /** "128 bpm" */
  avgHrText: string | null;
  /** "최대 149 bpm" */
  maxHrText: string | null;
  zone: StickerZone | null;
  kmSplits: StickerSplit[];
  lapSplits: StickerSplit[];
  hasKmSplits: boolean;
  hasLapSplits: boolean;
  hasHr: boolean;
  routePoints: [number, number][];
  hasRoutePoints: boolean;
};

export function buildStickerViewModel(
  record: StickerRunRecord,
  opts?: { hrMax?: number | null },
): StickerViewModel {
  const distance = formatStickerKm(record.distanceKm);
  const pace = formatStickerPace(record.paceSecPerKm);
  const clock = formatStickerClock(record.durationSec);
  const kmSplits = extractKmSplits(record.laps);
  const lapSplits = extractLapSplits(record.laps);
  const zone = computeStickerZone(record.avgHr, opts?.hrMax ?? 175);
  const routePoints = sanitizeStickerRoutePoints(record.routePoints);
  return {
    dateDot: formatStickerDateDot(record.dateKey),
    dateShort: formatStickerShortDate(record.dateKey),
    monthDay: formatStickerMonthDay(record.dateKey),
    weekdayKo: formatStickerWeekdayKo(record.dateKey),
    activityLabel: record.activityLabel,
    distance,
    distanceText: `${distance} km`,
    pace,
    paceText: pace === "-" ? "-" : `${pace}/km`,
    clock,
    avgHr: record.avgHr,
    maxHr: record.maxHr,
    avgHrText: record.avgHr != null ? `${record.avgHr} bpm` : null,
    maxHrText: record.maxHr != null ? `최대 ${record.maxHr} bpm` : null,
    zone,
    kmSplits,
    lapSplits,
    hasKmSplits: kmSplits.length > 0,
    hasLapSplits: lapSplits.length > 0,
    hasHr: record.avgHr != null,
    routePoints,
    hasRoutePoints: routePoints.length >= 2,
  };
}

/* ── GPS 코스 투영 (위도·경도 비율 보정) ──────────────────────── */

export type StickerRouteBox = { x: number; y: number; width: number; height: number };
export type StickerRoutePixel = { x: number; y: number };

/**
 * [lat, lng] 코스를 캔버스 박스 안에 꽉 차게 균일 스케일로 투영한다.
 *  · 경도는 cos(평균 위도) 로 보정해 동서/남북 찌그러짐을 막는다.
 *  · 위도가 클수록 위쪽(작은 y) — 남북 방향 유지.
 */
export function projectStickerRoute(
  points: [number, number][] | null | undefined,
  box: StickerRouteBox,
): StickerRoutePixel[] {
  const pts = sanitizeStickerRoutePoints(points);
  if (pts.length === 0) return [];
  const avgLat = pts.reduce((sum, p) => sum + p[0], 0) / pts.length;
  const cosLat = Math.max(0.05, Math.cos((avgLat * Math.PI) / 180));
  const xs = pts.map((p) => p[1] * cosLat);
  const ys = pts.map((p) => p[0]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const EPS = 1e-12;
  const scaleCandidates: number[] = [];
  if (spanX > EPS) scaleCandidates.push(box.width / spanX);
  if (spanY > EPS) scaleCandidates.push(box.height / spanY);
  const scale = scaleCandidates.length > 0 ? Math.min(...scaleCandidates) : 1;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return xs.map((x, i) => ({
    x: cx + (x - midX) * scale,
    y: cy - (ys[i] - midY) * scale,
  }));
}

/* ── KM Splits · 랩타임 스플릿 행 레이아웃 ──────────────────── */

/** 스플릿 막대 최대 표시 행 수 (초과분은 "… 외 N랩" 안내) */
export const STICKER_SPLIT_MAX_ROWS = 20;

/** 행 피치(barH + 막대 사이 간격) 상한 — 기존 84px 대비 약 33% 좁힘 */
export const STICKER_SPLIT_MAX_ROW_STEP = 56;

/** 막대 블록이 놓이는 세로 영역 (상단 부제 y≈410 아래 · 하단 ONESTEP 로고 y≈1646 위) */
export const STICKER_SPLIT_AREA_TOP = 456;
export const STICKER_SPLIT_AREA_BOTTOM = 1608;
/** "… 외 N랩" 안내를 아래에 둘 때 블록 하한 */
export const STICKER_SPLIT_AREA_BOTTOM_OVERFLOW = 1556;
/** 상단 제목·하단 로고 사이 시각적 세로 중앙 */
export const STICKER_SPLIT_CENTER_Y = 1028;

export type StickerSplitLayout = {
  /** 행 피치 (막대 높이 + 막대 사이 간격) */
  rowH: number;
  /** 막대 높이 */
  barH: number;
  /** 행 라벨(1 · 1랩) 글자 크기 */
  labelSize: number;
  /** 페이스 글자 크기 */
  paceSize: number;
  /** 첫 행 슬롯의 상단 y */
  startY: number;
  /** 막대 블록 전체 높이 */
  blockH: number;
  /** 마지막 행 슬롯의 하단 y */
  endY: number;
  /** "… 외 N랩" 기준선 y (초과 없으면 null) */
  overflowNoteY: number | null;
};

/** 행 수에 따라 좁고 밀도 있게 — 가독성(글자 크기)은 유지하고 겹침 없이 세로 중앙 정렬 */
export function computeSplitLayout(rowCount: number, opts?: { hasOverflow?: boolean }): StickerSplitLayout {
  const count = Math.max(1, Math.min(STICKER_SPLIT_MAX_ROWS, Math.floor(rowCount) || 1));
  const hasOverflow = Boolean(opts?.hasOverflow);
  const areaBottom = hasOverflow ? STICKER_SPLIT_AREA_BOTTOM_OVERFLOW : STICKER_SPLIT_AREA_BOTTOM;
  const rowH = Math.min(STICKER_SPLIT_MAX_ROW_STEP, Math.floor((areaBottom - STICKER_SPLIT_AREA_TOP) / count));
  const barH = Math.max(16, Math.min(38, rowH - 22));
  const fontFloor = Math.max(24, rowH - 22);
  const labelSize = Math.min(34, fontFloor);
  const paceSize = Math.min(34, fontFloor);
  const blockH = rowH * count;
  const centered = Math.round(STICKER_SPLIT_CENTER_Y - blockH / 2);
  const startY = Math.max(STICKER_SPLIT_AREA_TOP, Math.min(areaBottom - blockH, centered));
  return {
    rowH,
    barH,
    labelSize,
    paceSize,
    startY,
    blockH,
    endY: startY + blockH,
    overflowNoteY: hasOverflow ? startY + blockH + 28 : null,
  };
}

/** 템플릿이 데이터 부족으로 안내 상태를 그려야 할 때의 문구 (없으면 null) */
export function stickerTemplateNotice(
  templateId: StickerTemplateId,
  vm: Pick<StickerViewModel, "kmSplits" | "lapSplits" | "hasHr" | "hasRoutePoints">,
): string | null {
  if (templateId === "kmSplits" && vm.kmSplits.length === 0) return STICKER_NO_SPLIT_TITLE;
  if (templateId === "lapSplits" && vm.lapSplits.length === 0) return STICKER_NO_SPLIT_TITLE;
  if (templateId === "withHr" && !vm.hasHr) return STICKER_NO_HR_MESSAGE;
  if (templateId === "route" && !vm.hasRoutePoints) return STICKER_NO_ROUTE_TITLE;
  return null;
}
