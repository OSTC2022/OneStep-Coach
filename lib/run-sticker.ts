/**
 * 원스텝 트레이닝 랩(/pace) 투명 PNG 오버레이 스티커 — 순수 데이터·템플릿 매핑 (서버·클라이언트·단위 테스트 공용)
 *
 *  · 브라우저 Canvas 렌더러(components/pace/run-sticker-canvas.ts)가 이 모듈의 뷰모델만 보고 1080×1920 PNG 를 그린다.
 *  · PNG 안에 그려지는 텍스트는 전부 영문(ALL-ENGLISH) — 모달 UI·하단 안내 배너만 한글을 쓴다.
 *  · 배경은 완전 투명(α=0) — 사진·인스타 스토리 위에 얹는 오버레이 전용이다(11번 지도 포스터만 지도 배경 포함).
 *  · 실제 가민 스플릿/랩 데이터(raw_payload.laps)가 없는 기록에는 가짜 숫자를 만들지 않는다 (빈 배열 → 안내 상태).
 *  · 템플릿 11종 = 오리지널 7종(Full Vertical Stack · Left 3-Stat Row · Outline Pill Cloud · Classic 3-Stat + Emblem ·
 *    Race Pass Ticket · Left 3×2 Grid · Hero Big Emblem) + 특화 4종(KM Splits · Lap Splits · GPS Route · Map Poster).
 *    브랜드 마크 자리는 원스텝 엠블럼(/brand-pulse-icon.png)을 캔버스에서 단색 실루엣으로 틴팅해 그린다.
 *  · `@/` 별칭 import 없이 단독으로 동작하게 둔다 (node --test 타입 스트리핑 단위 테스트용).
 */

export const STICKER_WIDTH = 1080;
export const STICKER_HEIGHT = 1920;
/** 하단 워드마크 — 타 브랜드 로고·이름은 절대 쓰지 않는다 */
export const STICKER_BRAND = "ONESTEP";

/** 원스텝 엠블럼 자산 (펄스 서클 · 투명 PNG 1024×1024) — 캔버스에서 단색 실루엣으로 틴팅해 그린다 */
export const STICKER_EMBLEM_SRC = "/brand-pulse-icon.png";
/** 엠블럼 PNG 안에서 실제 그림이 차지하는 가로 비율(661 / 1024) — 시각 폭 → drawImage 크기 환산용 */
export const STICKER_EMBLEM_WIDTH_RATIO = 0.6455;
/** 엠블럼 그림 중심의 세로 위치 비율(492.5 / 1024) — drawImage 세로 원점 보정 */
export const STICKER_EMBLEM_CENTER_Y_RATIO = 0.481;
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

/* ── PNG 내부 전용 영문 문구 (모달 안내 배너는 위 한글 상수를 그대로 쓴다) ── */
export const STICKER_PNG_NO_SPLIT_TITLE = "NO SPLIT DATA";
export const STICKER_PNG_NO_SPLIT_SUB = "New Garmin runs fill in automatically";
export const STICKER_PNG_NO_HR_TITLE = "NO HR DATA";
export const STICKER_PNG_NO_ROUTE_TITLE = "NO GPS DATA";
export const STICKER_PNG_NO_ROUTE_SUB = "Log an outdoor run on Garmin to draw your map";
export const STICKER_MAP_ATTRIBUTION = "© OpenStreetMap contributors";

/* ── 템플릿 11종 (오리지널 7종 + 특화 4종) ───────────────────── */

export type StickerTemplateId =
  | "fullStack"
  | "leftStats"
  | "pillCloud"
  | "classic3"
  | "racePass"
  | "leftGrid"
  | "heroEmblem"
  | "kmSplits"
  | "lapSplits"
  | "route"
  | "mapPoster";

export type StickerTemplateDef = {
  id: StickerTemplateId;
  name: string;
  /** 한 줄 소개 */
  sub: string;
};

/** 스와이프 순서 그대로 — 점 인디케이터(●○○○○○○○○○○) 11개 */
export const STICKER_TEMPLATES: readonly StickerTemplateDef[] = [
  { id: "fullStack", name: "Full Vertical Stack", sub: "중앙 정렬 세로 스택 — 거리·페이스·시간·칼로리·심박·케이던스" },
  { id: "leftStats", name: "Left 3-Stat Row", sub: "왼쪽 정렬 — 엠블럼 + 거리 · 페이스 · 시간 3열" },
  { id: "pillCloud", name: "Outline Pill Cloud", sub: "좌측 정렬 태그 클라우드 — 엠블럼 · 날짜 · 기록" },
  { id: "classic3", name: "Classic 3-Stat + Emblem", sub: "중앙 정렬 3스탯 + 포인트 컬러 엠블럼" },
  { id: "racePass", name: "Race Pass Ticket", sub: "좌우 펀칭 레이스 패스 — 엠블럼·날짜·거리" },
  { id: "leftGrid", name: "Left 3×2 Grid", sub: "왼쪽 정렬 — 엠블럼 + 2행 3열 6지표 그리드" },
  { id: "heroEmblem", name: "Hero Big Emblem", sub: "큰 포인트 컬러 엠블럼 + 3열 스탯" },
  { id: "kmSplits", name: "KM Splits 구간 막대", sub: "실제 1km별 페이스 가로 막대 그래프" },
  { id: "lapSplits", name: "랩타임 스플릿", sub: "실제 워치 랩별 페이스 가로 막대 그래프" },
  { id: "route", name: "GPS 코스 라인", sub: "지도 없이 뛴 코스 선만 투명하게" },
  { id: "mapPoster", name: "지도 + 기록 포스터", sub: "OSM 지도 위 얇은 코스 선 + 조용한 기록" },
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
  /** KM Splits: "1" · 랩 스플릿: "LAP 1" */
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
      label: `LAP ${i + 1}`,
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

/* ── 심박 훈련 존 배지 (HRmax 비율 기준 · 스티커 영문 표기 5구간) ── */

export type StickerZoneDef = {
  key: string;
  label: string;
  lo: number;
  hi: number;
  color: string;
};

export const STICKER_HR_ZONES: readonly StickerZoneDef[] = [
  { key: "z1", label: "Z1 · RECOVERY", lo: 0, hi: 65, color: "#94a3b8" },
  { key: "z2", label: "Z2 · AEROBIC", lo: 65, hi: 75, color: "#3b82f6" },
  { key: "z3", label: "Z3 · TEMPO", lo: 75, hi: 85, color: "#22c55e" },
  { key: "z4", label: "Z4 · THRESHOLD", lo: 85, hi: 94, color: "#f59e0b" },
  { key: "z5", label: "Z5 · VO2 MAX", lo: 94, hi: 101, color: "#ef4444" },
];

export type StickerZone = {
  key: string;
  /** "Z3 · TEMPO" */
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

/* ── 포맷 (PNG 내부 표기 — 전부 영문) ───────────────────────── */

const WEEKDAYS_EN = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const WEEKDAYS_FULL_EN = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;
const MONTHS_UPPER = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"] as const;

export type DateParts = { y: number; m: number; d: number; /** "TUE" */ wd: string; /** "TUESDAY" */ wdFull: string };

export function parseStickerDateKey(dateKey: string | null | undefined): DateParts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateKey ?? ""));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!y || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dow = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return { y, m: mo, d, wd: WEEKDAYS_EN[dow], wdFull: WEEKDAYS_FULL_EN[dow] };
}

/** "2026.12.22 (TUE)" */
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

/** "12/22 (TUE)" */
export function formatStickerShortDate(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "-";
  return `${String(p.m).padStart(2, "0")}/${String(p.d).padStart(2, "0")} (${p.wd})`;
}

/** "TUE" */
export function formatStickerWeekday(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  return p ? p.wd : "-";
}

/** "TUESDAY" — Race Pass Ticket 본문 요일 */
export function formatStickerWeekdayFullEn(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  return p ? p.wdFull : "-";
}

/** "2026-12-25" → "DEC 25, 2026" */
export function formatStickerDateUpper(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "-";
  return `${MONTHS_UPPER[p.m - 1] ?? ""} ${p.d}, ${p.y}`;
}

/** "2026-12-25" → "DEC 25" */
export function formatStickerMonthDayUpper(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "-";
  return `${MONTHS_UPPER[p.m - 1] ?? ""} ${p.d}`;
}

/** "2026-12-25" → "NO. 1225" — 레이스 패스 티켓 번호 (월 2자리 + 일 2자리) */
export function formatStickerPassNo(dateKey: string | null | undefined): string {
  const p = parseStickerDateKey(dateKey);
  if (!p) return "NO. ----";
  return `NO. ${String(p.m).padStart(2, "0")}${String(p.d).padStart(2, "0")}`;
}

/** 초/km → 4'32" */
export function formatStickerPace(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !Number.isFinite(Number(secPerKm)) || Number(secPerKm) <= 0) return "-";
  const total = Math.round(Number(secPerKm));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}'${String(s).padStart(2, "0")}"`;
}

/** 초/km → 콜론식 "4:31" (오리지널 7종 스탯 표기) */
export function formatStickerPaceColon(secPerKm: number | null | undefined): string {
  if (secPerKm == null || !Number.isFinite(Number(secPerKm)) || Number(secPerKm) <= 0) return "-";
  const total = Math.round(Number(secPerKm));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** 초 → 컴팩트 "43m 37s" · 1시간 이상은 "1h 27m 3s" */
export function formatStickerDurationCompact(seconds: number | null | undefined): string {
  const total = Math.round(Number(seconds ?? 0));
  if (!Number.isFinite(total) || total <= 0) return "-";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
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

/** 활동 코드 → 표시 이름 (앱 UI용 한글) */
export function stickerActivityLabel(code: string | null | undefined): string {
  const t = String(code ?? "").toUpperCase();
  if (/TREADMILL|INDOOR/.test(t)) return "트레드밀 러닝";
  if (/TRAIL/.test(t)) return "트레일 러닝";
  if (/TRACK/.test(t)) return "트랙 러닝";
  if (/OUTDOOR|RUN/.test(t)) return "야외 러닝";
  return "러닝";
}

/** 활동 표시 이름(한글) 또는 원시 코드 → PNG 내부 영문 표기 (TREADMILL RUN / OUTDOOR RUN / TRAIL RUN / TRACK RUN / RUN) */
export function stickerActivityLabelEn(labelOrCode: string | null | undefined): string {
  const t = String(labelOrCode ?? "").trim().toUpperCase();
  if (/TREADMILL|INDOOR|트레드밀/.test(t)) return "TREADMILL RUN";
  if (/TRAIL|트레일/.test(t)) return "TRAIL RUN";
  if (/TRACK|트랙/.test(t)) return "TRACK RUN";
  if (/OUTDOOR|야외|RUNNING|^RUN$/.test(t)) return "OUTDOOR RUN";
  if (/러닝|RUN/.test(t)) return "RUN";
  return "RUN";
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
  /** "트레드밀 러닝" · "야외 러닝" 등 (앱 UI용 한글) */
  activityLabel: string;
  source: "garmin" | "manual" | "suunto" | "coros";
  laps: StickerLap[];
  /** 가민 activityDetails samples[] 에서 압축한 [위도, 경도] 코스 — 없으면 빈 배열 */
  routePoints: [number, number][];
  /** 평균 케이던스 (averageRunCadenceInStepsPerMinute / runCadence) — spm */
  cadenceSpm: number | null;
  /** 활동 칼로리 (activeKilocalories) — kcal */
  caloriesKcal: number | null;
  /** 누적 오르막 (totalElevationGainInMeters) — m */
  elevationGainM: number | null;
  /** 누적 내리막 (totalElevationLossInMeters) — m */
  elevationLossM: number | null;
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
  cadenceSpm?: number | null;
  caloriesKcal?: number | null;
  elevationGainM?: number | null;
  elevationLossM?: number | null;
};

/* ── 심박 외 추가 메트릭 (케이던스 · 칼로리 · 오르막/내리막) ──── */

export type StickerExtraMetrics = {
  cadenceSpm: number | null;
  caloriesKcal: number | null;
  elevationGainM: number | null;
  elevationLossM: number | null;
};

const EMPTY_EXTRA_METRICS: StickerExtraMetrics = {
  cadenceSpm: null,
  caloriesKcal: null,
  elevationGainM: null,
  elevationLossM: null,
};

function validCadence(v: number | null | undefined): number | null {
  const n = Number(v);
  return v != null && Number.isFinite(n) && n >= 40 && n <= 260 ? Math.round(n) : null;
}

function validCalories(v: number | null | undefined): number | null {
  const n = Number(v);
  return v != null && Number.isFinite(n) && n > 0 && n < 20000 ? Math.round(n) : null;
}

/** 오르막·내리막 고도 — 0 m 는 표시하지 않는다 */
function validElevation(v: number | null | undefined): number | null {
  const n = Number(v);
  return v != null && Number.isFinite(n) && n > 0 && n < 10000 ? Math.round(n) : null;
}

function rawMetricNum(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const v = obj[k];
    if (v == null) continue;
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * garmin_activities.raw_payload 에서 케이던스·칼로리·오르막/내리막을 꺼낸다 (값 있을 때만).
 *  · averageRunCadenceInStepsPerMinute / runCadence → spm
 *  · activeKilocalories → kcal
 *  · totalElevationGainInMeters / totalElevationLossInMeters → m
 */
export function extractStickerMetricsFromRaw(raw: unknown): StickerExtraMetrics {
  if (!raw || typeof raw !== "object") return { ...EMPTY_EXTRA_METRICS };
  const obj = raw as Record<string, unknown>;
  const found: StickerExtraMetrics = {
    cadenceSpm: validCadence(
      rawMetricNum(obj, ["averageRunCadenceInStepsPerMinute", "runCadence", "averageRunCadence", "avgRunCadenceInStepsPerMinute"]),
    ),
    caloriesKcal: validCalories(
      rawMetricNum(obj, ["activeKilocalories", "calories", "totalKilocalories", "activeCalories"]),
    ),
    elevationGainM: validElevation(
      rawMetricNum(obj, ["totalElevationGainInMeters", "elevationGainInMeters", "elevationGain", "totalElevationGain"]),
    ),
    elevationLossM: validElevation(
      rawMetricNum(obj, ["totalElevationLossInMeters", "elevationLossInMeters", "elevationLoss", "totalElevationLoss"]),
    ),
  };
  if (
    found.cadenceSpm != null ||
    found.caloriesKcal != null ||
    found.elevationGainM != null ||
    found.elevationLossM != null
  ) {
    return found;
  }
  for (const nestedKey of ["activity", "summary", "detail", "activityDetail"]) {
    const nested = obj[nestedKey];
    if (nested && typeof nested === "object") {
      const deeper = extractStickerMetricsFromRaw(nested);
      if (
        deeper.cadenceSpm != null ||
        deeper.caloriesKcal != null ||
        deeper.elevationGainM != null ||
        deeper.elevationLossM != null
      ) {
        return deeper;
      }
    }
  }
  return { ...EMPTY_EXTRA_METRICS };
}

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
    cadenceSpm: validCadence(input.cadenceSpm),
    caloriesKcal: validCalories(input.caloriesKcal),
    elevationGainM: validElevation(input.elevationGainM),
    elevationLossM: validElevation(input.elevationLossM),
  };
}

/* ── 뷰모델 ────────────────────────────────────────────────── */

export type StickerViewModel = {
  /** "2026.12.22 (TUE)" */
  dateDot: string;
  /** "12/22 (TUE)" */
  dateShort: string;
  /** "12.22" */
  monthDay: string;
  /** "TUE" */
  weekday: string;
  /** "TUESDAY" — Race Pass Ticket 요일 */
  weekdayFullEn: string;
  /** "DEC 25" — 날짜 상단 표기 */
  monthDayUpper: string;
  /** "DEC 25, 2026" */
  dateUpper: string;
  /** "NO. 1225" — Race Pass Ticket 번호 */
  passNo: string;
  /** 앱 UI용 활동 이름 (한글) — "트레드밀 러닝" */
  activityLabel: string;
  /** PNG 내부 영문 활동 이름 — "TREADMILL RUN" */
  activityLabelEn: string;
  /** "13.22" */
  distance: string;
  /** "13.22 km" */
  distanceText: string;
  /** "4'32"" */
  pace: string;
  /** "4'32"/km" */
  paceText: string;
  /** "4:31" — 콜론식 페이스 */
  paceColon: string;
  /** "4:31 /km" — 오리지널 7종 표기 */
  paceColonText: string;
  /** "1:00:01" */
  clock: string;
  /** "43m 37s" — 컴팩트 시간 */
  timeCompact: string;
  avgHr: number | null;
  maxHr: number | null;
  /** "128 bpm" */
  avgHrText: string | null;
  /** "149 bpm" */
  maxHrText: string | null;
  /** "AVG HR 128 bpm · MAX HR 149 bpm" */
  hrLine: string | null;
  zone: StickerZone | null;
  cadenceSpm: number | null;
  caloriesKcal: number | null;
  elevationGainM: number | null;
  elevationLossM: number | null;
  /** "185 spm" */
  cadenceText: string | null;
  /** "897 kcal" */
  caloriesText: string | null;
  /** "↑ 95 m" */
  elevationGainText: string | null;
  /** "↓ 78 m" */
  elevationLossText: string | null;
  hasCadence: boolean;
  hasCalories: boolean;
  hasElevation: boolean;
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
  const paceColon = formatStickerPaceColon(record.paceSecPerKm);
  const clock = formatStickerClock(record.durationSec);
  const kmSplits = extractKmSplits(record.laps);
  const lapSplits = extractLapSplits(record.laps);
  const zone = computeStickerZone(record.avgHr, opts?.hrMax ?? 175);
  const routePoints = sanitizeStickerRoutePoints(record.routePoints);
  const avgHrText = record.avgHr != null ? `${record.avgHr} bpm` : null;
  const maxHrText = record.maxHr != null ? `${record.maxHr} bpm` : null;
  const hrLine = avgHrText
    ? maxHrText
      ? `AVG HR ${avgHrText} · MAX HR ${maxHrText}`
      : `AVG HR ${avgHrText}`
    : null;
  const cadenceText = record.cadenceSpm != null ? `${record.cadenceSpm} spm` : null;
  const caloriesText = record.caloriesKcal != null ? `${record.caloriesKcal} kcal` : null;
  const elevationGainText = record.elevationGainM != null ? `↑ ${record.elevationGainM} m` : null;
  const elevationLossText = record.elevationLossM != null ? `↓ ${record.elevationLossM} m` : null;
  return {
    dateDot: formatStickerDateDot(record.dateKey),
    dateShort: formatStickerShortDate(record.dateKey),
    monthDay: formatStickerMonthDay(record.dateKey),
    weekday: formatStickerWeekday(record.dateKey),
    weekdayFullEn: formatStickerWeekdayFullEn(record.dateKey),
    monthDayUpper: formatStickerMonthDayUpper(record.dateKey),
    dateUpper: formatStickerDateUpper(record.dateKey),
    passNo: formatStickerPassNo(record.dateKey),
    activityLabel: record.activityLabel,
    activityLabelEn: stickerActivityLabelEn(record.activityLabel),
    distance,
    distanceText: `${distance} km`,
    pace,
    paceText: pace === "-" ? "-" : `${pace}/km`,
    paceColon,
    paceColonText: paceColon === "-" ? "-" : `${paceColon} /km`,
    clock,
    timeCompact: formatStickerDurationCompact(record.durationSec),
    avgHr: record.avgHr,
    maxHr: record.maxHr,
    avgHrText,
    maxHrText,
    hrLine,
    zone,
    cadenceSpm: record.cadenceSpm,
    caloriesKcal: record.caloriesKcal,
    elevationGainM: record.elevationGainM,
    elevationLossM: record.elevationLossM,
    cadenceText,
    caloriesText,
    elevationGainText,
    elevationLossText,
    hasCadence: cadenceText != null,
    hasCalories: caloriesText != null,
    hasElevation: elevationGainText != null || elevationLossText != null,
    kmSplits,
    lapSplits,
    hasKmSplits: kmSplits.length > 0,
    hasLapSplits: lapSplits.length > 0,
    hasHr: record.avgHr != null,
    routePoints,
    hasRoutePoints: routePoints.length >= 2,
  };
}

/* ── 추가 메트릭 한 줄 표기 (4번 심박·강도 / 9번 지도 포스터) ──── */

export type StickerMetricPart = { key: string; label: string; value: string };

type MetricSource = Pick<
  StickerViewModel,
  "avgHrText" | "cadenceText" | "caloriesText" | "elevationGainText" | "elevationLossText"
>;

/** 4번 템플릿용 — CADENCE / CAL / ELEV / LOSS (값이 있는 것만) */
export function stickerExtraMetricParts(vm: MetricSource): StickerMetricPart[] {
  const parts: StickerMetricPart[] = [];
  if (vm.cadenceText) parts.push({ key: "cad", label: "CADENCE", value: vm.cadenceText });
  if (vm.caloriesText) parts.push({ key: "cal", label: "CAL", value: vm.caloriesText });
  if (vm.elevationGainText) parts.push({ key: "elevGain", label: "ELEV", value: vm.elevationGainText });
  if (vm.elevationLossText) parts.push({ key: "elevLoss", label: "LOSS", value: vm.elevationLossText });
  return parts;
}

/** "CADENCE 185 spm · CAL 897 kcal · ELEV ↑ 95 m · LOSS ↓ 78 m" (없으면 빈 문자열) */
export function stickerExtraMetricsLine(vm: MetricSource): string {
  return stickerExtraMetricParts(vm)
    .map((p) => `${p.label} ${p.value}`)
    .join(" · ");
}

/** 9번 지도 포스터 하단 스탯 바 보조 줄 — AVG HR · CAD · CAL · ELEV · LOSS */
export function stickerMapStatParts(vm: MetricSource): StickerMetricPart[] {
  const parts: StickerMetricPart[] = [];
  if (vm.avgHrText) parts.push({ key: "avgHr", label: "AVG HR", value: vm.avgHrText });
  if (vm.cadenceText) parts.push({ key: "cad", label: "CAD", value: vm.cadenceText });
  if (vm.caloriesText) parts.push({ key: "cal", label: "CAL", value: vm.caloriesText });
  if (vm.elevationGainText) parts.push({ key: "elevGain", label: "ELEV", value: vm.elevationGainText });
  if (vm.elevationLossText) parts.push({ key: "elevLoss", label: "LOSS", value: vm.elevationLossText });
  return parts;
}

/* ── 오리지널 7종 스탯 행 · 그리드 · 태그 클라우드 (값이 없는 항목은 자동 생략) ── */

export type StickerStatPair = { label: string; value: string };

type StickerStatSource = Pick<
  StickerViewModel,
  "distanceText" | "paceColonText" | "timeCompact" | "caloriesKcal" | "avgHr" | "cadenceSpm"
>;

/** 1번 Full Vertical Stack 행 순서 — Distance · Pace · Time · Cal · Avg HR · Avg Cadence (값 없는 항목 생략) */
export function stickerStatRows(vm: StickerStatSource): StickerStatPair[] {
  const rows: StickerStatPair[] = [
    { label: "Distance", value: vm.distanceText },
    { label: "Pace", value: vm.paceColonText },
    { label: "Time", value: vm.timeCompact },
  ];
  if (vm.caloriesKcal != null) rows.push({ label: "Cal", value: `${vm.caloriesKcal} Cal` });
  if (vm.avgHr != null) rows.push({ label: "Avg HR", value: `${vm.avgHr} bpm` });
  if (vm.cadenceSpm != null) rows.push({ label: "Avg Cadence", value: `${vm.cadenceSpm} spm` });
  return rows;
}

/** 6번 Left 3×2 Grid 6칸 — [Distance, Pace, Avg HR, Time, Cal, Avg Cadence] (값 없는 칸은 null) */
export function stickerGridCells(vm: StickerStatSource): Array<StickerStatPair | null> {
  return [
    { label: "Distance", value: vm.distanceText },
    { label: "Pace", value: vm.paceColonText },
    vm.avgHr != null ? { label: "Avg HR", value: `${vm.avgHr} bpm` } : null,
    { label: "Time", value: vm.timeCompact },
    vm.caloriesKcal != null ? { label: "Cal", value: `${vm.caloriesKcal} Cal` } : null,
    vm.cadenceSpm != null ? { label: "Avg Cadence", value: `${vm.cadenceSpm} spm` } : null,
  ];
}

/* ── 3번 Outline Pill Cloud — 좌측 정렬 3줄 컴팩트 태그 클라우드 ── */

export type StickerTagPill = {
  /** 표시 문구 (영문 대문자) — 엠블럼만 있는 태그면 생략 */
  text?: string;
  /** 원스텝 펄스 엠블럼 */
  emblem?: boolean;
  /** 포인트 컬러 강조 태그 (맨 앞 엠블럼 태그) */
  accent?: boolean;
  /** 굵은 강조 글자 */
  bold?: boolean;
};

export type StickerTagCloudSource = Pick<
  StickerViewModel,
  | "distance"
  | "paceColonText"
  | "timeCompact"
  | "monthDayUpper"
  | "avgHr"
  | "cadenceSpm"
  | "caloriesKcal"
  | "elevationGainM"
  | "elevationLossM"
>;

/**
 * Outline Pill Cloud 3줄 태그 (좌측 정렬):
 *   1줄  [❍ ONESTEP]  [DEC 25]
 *   2줄  [9.66 KM]  [4:31 /KM]  [43M 37S]
 *   3줄  [142 BPM]  [156 SPM]  [552 CAL]  (+ 오르내리막이 있으면 ELEV/LOSS 태그)
 * 값이 없는 태그는 자동 생략한다 (가짜 0 금지).
 */
export function stickerTagCloudRows(vm: StickerTagCloudSource): StickerTagPill[][] {
  const rows: StickerTagPill[][] = [];
  rows.push([
    { emblem: true, accent: true, bold: true, text: STICKER_BRAND },
    { text: vm.monthDayUpper },
  ]);
  const row2: StickerTagPill[] = [];
  if (vm.distance && vm.distance !== "-") row2.push({ text: `${vm.distance.toUpperCase()} KM` });
  if (vm.paceColonText && vm.paceColonText !== "-") row2.push({ text: vm.paceColonText.toUpperCase() });
  if (vm.timeCompact && vm.timeCompact !== "-") row2.push({ text: vm.timeCompact.toUpperCase() });
  if (row2.length > 0) rows.push(row2);
  const row3: StickerTagPill[] = [];
  if (vm.avgHr != null) row3.push({ text: `${vm.avgHr} BPM` });
  if (vm.cadenceSpm != null) row3.push({ text: `${vm.cadenceSpm} SPM` });
  if (vm.caloriesKcal != null) row3.push({ text: `${vm.caloriesKcal} CAL` });
  if (vm.elevationGainM != null) row3.push({ text: `ELEV +${vm.elevationGainM} M` });
  if (vm.elevationLossM != null) row3.push({ text: `LOSS -${vm.elevationLossM} M` });
  if (row3.length > 0) rows.push(row3);
  return rows;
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

/* ── 9번 지도 포스터 — OpenStreetMap 무료 표준 타일 합성용 뷰 계산 (API 키·비용 0원 · CORS 허용) ── */

/** 지도 위에 코스를 앉히는 영역 (9번 포스터) */
export const STICKER_MAP_ROUTE_BOX: StickerRouteBox = { x: 100, y: 370, width: 880, height: 950 };
/** OpenStreetMap 표준 타일 한 장(256px)이 캔버스에서 차지하는 크기 — 1:1 원본 픽셀 */
export const STICKER_MAP_TILE_PX = 256;
export const STICKER_MAP_MIN_ZOOM = 4;
export const STICKER_MAP_MAX_ZOOM = 17;
/** 화이트 글자(다크 지도)용 타일 필터 — OSM 라이트 타일을 잉크 인버전으로 다크 맵처럼 */
export const STICKER_MAP_DARK_FILTER =
  "invert(1) hue-rotate(180deg) brightness(0.86) contrast(1.08) saturate(0.5)";

export type StickerMapTile = {
  z: number;
  x: number;
  y: number;
  /** 캔버스 픽셀 좌상단 */
  left: number;
  top: number;
  /** 캔버스에 그리는 크기 (= STICKER_MAP_TILE_PX) */
  size: number;
};

export type StickerMapView = {
  zoom: number;
  /** 캔버스에 보이는 타일 범위 */
  tiles: StickerMapTile[];
  /** 코스를 캔버스 픽셀로 투영한 좌표 (웹 메르카토르) */
  points: StickerRoutePixel[];
};

/** 위도·경도 → 웹 메르카토르 월드 픽셀 (tilePx=512 이면 @2x 타일 그리드 기준) */
export function lngLatToWorldPixel(
  lat: number,
  lng: number,
  zoom: number,
  tilePx: number = STICKER_MAP_TILE_PX,
): { x: number; y: number } {
  const world = tilePx * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const x = ((lng + 180) / 360) * world;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * world;
  return { x, y };
}

/**
 * 9번 지도 포스터 — 코스 bounding box 가 영역 안에 꽉 차게 들어오는 가장 확대된 zoom 을 고르고,
 * 코스 중심을 영역 중심에 앉힌 뒤, 캔버스 전체를 덮는 타일 목록과 코스 캔버스 좌표를 돌려준다.
 *  · 좌표가 2개 미만이면 null (가짜 지도 생성 금지).
 */
export function computeStickerMapView(
  points: [number, number][] | null | undefined,
  canvas: { width: number; height: number },
  box: StickerRouteBox = STICKER_MAP_ROUTE_BOX,
  opts?: { tilePx?: number; minZoom?: number; maxZoom?: number },
): StickerMapView | null {
  const pts = sanitizeStickerRoutePoints(points);
  if (pts.length < 2) return null;
  const tilePx = opts?.tilePx ?? STICKER_MAP_TILE_PX;
  const minZoom = opts?.minZoom ?? STICKER_MAP_MIN_ZOOM;
  const maxZoom = opts?.maxZoom ?? STICKER_MAP_MAX_ZOOM;

  let zoom = minZoom;
  let worldPts = pts.map((p) => lngLatToWorldPixel(p[0], p[1], zoom, tilePx));
  for (let z = maxZoom; z >= minZoom; z -= 1) {
    const wp = pts.map((p) => lngLatToWorldPixel(p[0], p[1], z, tilePx));
    const xs = wp.map((p) => p.x);
    const ys = wp.map((p) => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    zoom = z;
    worldPts = wp;
    if (spanX <= box.width && spanY <= box.height) break;
  }
  const xs = worldPts.map((p) => p.x);
  const ys = worldPts.map((p) => p.y);
  const centerWorldX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centerWorldY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const originX = centerWorldX - (box.x + box.width / 2);
  const originY = centerWorldY - (box.y + box.height / 2);

  const tileCount = Math.pow(2, zoom);
  const txMin = Math.floor(originX / tilePx);
  const txMax = Math.floor((originX + canvas.width - 1) / tilePx);
  const tyMin = Math.floor(originY / tilePx);
  const tyMax = Math.floor((originY + canvas.height - 1) / tilePx);
  const tiles: StickerMapTile[] = [];
  for (let ty = tyMin; ty <= tyMax; ty += 1) {
    if (ty < 0 || ty >= tileCount) continue;
    for (let tx = txMin; tx <= txMax; tx += 1) {
      tiles.push({
        z: zoom,
        x: ((tx % tileCount) + tileCount) % tileCount,
        y: ty,
        left: tx * tilePx - originX,
        top: ty * tilePx - originY,
        size: tilePx,
      });
    }
  }
  return {
    zoom,
    tiles,
    points: worldPts.map((p) => ({ x: p.x - originX, y: p.y - originY })),
  };
}

/** OpenStreetMap 표준 무료 타일 URL — API 키 불필요 · CORS 허용 (다크/라이트는 드로잉 필터로 구분) */
export function stickerMapTileUrl(z: number, x: number, y: number): string {
  const n = Math.pow(2, z);
  const wrappedX = ((x % n) + n) % n;
  return `https://tile.openstreetmap.org/${z}/${wrappedX}/${y}.png`;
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
  if ((templateId === "route" || templateId === "mapPoster") && !vm.hasRoutePoints) return STICKER_NO_ROUTE_TITLE;
  return null;
}
