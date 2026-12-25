/**
 * 원스텝 트레이닝 랩(/pace) 투명 PNG 오버레이 스티커 — 순수 Canvas 2D 렌더러 (클라이언트 전용, React 무관)
 *
 *  · 1080×1920(인스타 스토리 9:16) 캔버스를 완전히 지우고(clearRect) 글자·선·점만 그린다 → 배경 α=0.
 *  · 사진이 주인공, 스티커는 한쪽에 툭 얹는 미니멀 감성: 거대한 활동명 제목·무거운 유리 박스·굵은 알약 배지·네온 글로우 없음.
 *    아주 작은 대문자 라벨(letter-spacing 넉넉, weight 500, alpha 0.72) + 단정한 수치(weight 600) + 얕은 그림자 + 절제된 포인트 컬러.
 *  · 사진·그라데이션 배경을 칠하지 않는다 (9번 지도 포스터만 OSM 지도 배경 포함).
 *  · PNG 안에 그려지는 텍스트는 전부 영문(ALL-ENGLISH) — 한글 안내는 모달 하단 배너가 담당한다.
 *  · 텍스트 테마(화이트/블랙) × 포인트 컬러(라임/블루/오렌지 · 기본 라임) × 템플릿 9종.
 *  · 9번 지도 포스터: OpenStreetMap 무료 표준 타일을 crossOrigin="anonymous" 로 합성(화이트 글자=다크 지도 필터 · 블랙 글자=라이트 지도 원본),
 *    타일 로드 실패 시 그라데이션+그리드 폴백.
 *  · 타 브랜드 상표·로고·이름 없이 ONESTEP 워드마크만 작게 찍는다.
 */

import {
  STICKER_BRAND,
  STICKER_HEIGHT,
  STICKER_MAP_ATTRIBUTION,
  STICKER_MAP_DARK_FILTER,
  STICKER_PNG_NO_HR_TITLE,
  STICKER_PNG_NO_ROUTE_SUB,
  STICKER_PNG_NO_ROUTE_TITLE,
  STICKER_PNG_NO_SPLIT_SUB,
  STICKER_PNG_NO_SPLIT_TITLE,
  STICKER_SPLIT_MAX_ROWS,
  STICKER_WIDTH,
  buildStickerViewModel,
  computeSplitLayout,
  computeStickerMapView,
  projectStickerRoute,
  stickerAccentById,
  stickerExtraMetricParts,
  stickerMapStatParts,
  stickerMapTileUrl,
  stickerThemeById,
  type StickerAccentId,
  type StickerMapView,
  type StickerMetricPart,
  type StickerRunRecord,
  type StickerTemplateId,
  type StickerTextThemeId,
  type StickerViewModel,
} from "@/lib/run-sticker";

export type RunStickerRenderOptions = {
  template: StickerTemplateId;
  theme: StickerTextThemeId;
  accent: StickerAccentId;
  record: StickerRunRecord;
  /** 훈련 존 배지 계산용 최대심박수 (기본 175) */
  hrMax?: number | null;
};

type Ctx = CanvasRenderingContext2D;

type Draw = {
  ctx: Ctx;
  W: number;
  H: number;
  vm: StickerViewModel;
  body: string;
  fg: string;
  shadow: string;
  accent: string;
  onAccent: string;
  theme: StickerTextThemeId;
};

/** 9번 지도 포스터에 합성할 타일 상태 (아직 로드 안 된 타일은 null → 폴백 배경이 보인다) */
type MapTileState = { view: StickerMapView; images: (HTMLImageElement | null)[] } | null;

/* ── 저수준 헬퍼 ─────────────────────────────────────────────── */

function font(d: Draw, weight: number, size: number): string {
  return `${weight} ${size}px ${d.body}`;
}

/** 테마 잉크색(흰 테마 = 화이트, 블랙 테마 = 먹색)을 alpha 로 */
function ink(d: Draw, alpha = 1): string {
  return d.theme === "white" ? `rgba(255,255,255,${alpha})` : `rgba(10,15,20,${alpha})`;
}

/** 포인트 컬러 hex → rgba */
function accentInk(d: Draw, alpha = 1): string {
  const hex = d.accent.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${alpha})`;
}

/** 포인트 컬러 글자·점 — 밝은 사진·라이트 지도(블랙 테마)에서는 먹색을 조금 섞어 더 또렷하게 */
function accentReadable(d: Draw, alpha = 1): string {
  if (d.theme === "white") return accentInk(d, alpha);
  const hex = d.accent.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  const mix = (c: number) => Math.round(c * 0.68 + 10 * 0.32);
  return `rgba(${mix(r)},${mix(g)},${mix(b)},${alpha})`;
}

function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fitSize(
  ctx: Ctx,
  text: string,
  weight: number,
  baseSize: number,
  family: string,
  maxWidth: number,
  minSize = 20,
): number {
  let size = baseSize;
  ctx.save();
  ctx.font = `${weight} ${size}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 3;
    ctx.font = `${weight} ${size}px ${family}`;
  }
  ctx.restore();
  return size;
}

function tracked(ctx: Ctx, spacing: number, fn: () => void): void {
  const c = ctx as Ctx & { letterSpacing?: string };
  const prev = c.letterSpacing;
  c.letterSpacing = `${spacing}px`;
  try {
    fn();
  } finally {
    c.letterSpacing = prev ?? "0px";
  }
}

const bodyFontCache = new WeakMap<Ctx, string>();
function getBodyFont(ctx: Ctx): string {
  const cached = bodyFontCache.get(ctx);
  if (cached) return cached;
  let fam = "sans-serif";
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    fam = getComputedStyle(document.body).fontFamily || "sans-serif";
  }
  bodyFontCache.set(ctx, fam);
  return fam;
}

type TextOpts = {
  font: string;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  spacing?: number;
  shadow?: boolean;
};

/** 얕고 자연스러운 그림자(어두운 사진=검정, 밝은 사진=흰색)가 붙은 글자 — 폭을 돌려준다 */
function drawText(d: Draw, text: string, x: number, y: number, opts: TextOpts): number {
  const { ctx } = d;
  ctx.save();
  ctx.font = opts.font;
  ctx.textAlign = opts.align ?? "center";
  ctx.textBaseline = opts.baseline ?? "alphabetic";
  ctx.fillStyle = opts.color ?? d.fg;
  if (opts.shadow !== false) {
    ctx.shadowColor = d.shadow;
    ctx.shadowBlur = d.theme === "white" ? 10 : 8;
    ctx.shadowOffsetY = d.theme === "white" ? 2 : 1;
  }
  let width = 0;
  const run = () => {
    ctx.fillText(text, x, y);
    width = ctx.measureText(text).width;
  };
  if (opts.spacing) tracked(ctx, opts.spacing, run);
  else run();
  ctx.restore();
  return width;
}

/** 아주 작은 대문자 라벨 — letter-spacing 넉넉 · weight 500 · alpha 0.72 */
function drawLabel(
  d: Draw,
  text: string,
  x: number,
  y: number,
  opts?: { align?: CanvasTextAlign; size?: number; alpha?: number; color?: string; weight?: number; spacing?: number },
): number {
  const size = opts?.size ?? 22;
  return drawText(d, text, x, y, {
    font: font(d, opts?.weight ?? 500, size),
    color: opts?.color ?? ink(d, opts?.alpha ?? 0.72),
    align: opts?.align ?? "left",
    spacing: opts?.spacing ?? Math.round(size * 0.18),
  });
}

function hairline(d: Draw, x1: number, x2: number, y: number, alpha = 0.22): void {
  const { ctx } = d;
  ctx.save();
  ctx.strokeStyle = ink(d, alpha);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function fillBar(d: Draw, x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
  const { ctx } = d;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function fillCircle(ctx: Ctx, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

/* ── 혼합 서체 한 줄(작은 라벨 + 수치 + 절제된 점) ─────────────── */

type Seg = {
  text: string;
  font: string;
  color: string;
  spacing?: number;
  ml?: number;
  mr?: number;
  shadow?: boolean;
};

function segWidth(ctx: Ctx, seg: Seg): number {
  ctx.save();
  ctx.font = seg.font;
  let w = 0;
  if (seg.spacing) tracked(ctx, seg.spacing, () => { w = ctx.measureText(seg.text).width; });
  else w = ctx.measureText(seg.text).width;
  ctx.restore();
  return w;
}

function segsWidth(ctx: Ctx, segs: Seg[]): number {
  return segs.reduce((sum, s) => sum + (s.ml ?? 0) + segWidth(ctx, s) + (s.mr ?? 0), 0);
}

function dotSeg(d: Draw, size: number, scale = 1): Seg {
  return {
    text: "·",
    font: font(d, 400, Math.round(size * scale)),
    color: accentReadable(d, 0.9),
    ml: Math.round(13 * scale),
    mr: Math.round(13 * scale),
  };
}

function drawSegRow(
  d: Draw,
  build: (scale: number) => Seg[],
  x: number,
  y: number,
  opts: { align?: "left" | "center" | "right"; maxWidth?: number } = {},
): number {
  const { ctx } = d;
  let segs = build(1);
  let total = segsWidth(ctx, segs);
  if (opts.maxWidth && total > opts.maxWidth) {
    const scale = Math.max(0.5, opts.maxWidth / total);
    segs = build(scale);
    total = segsWidth(ctx, segs);
  }
  const align = opts.align ?? "left";
  let cursor = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  for (const s of segs) {
    cursor += s.ml ?? 0;
    cursor += drawText(d, s.text, cursor, y, {
      font: s.font,
      color: s.color,
      align: "left",
      spacing: s.spacing,
      shadow: s.shadow,
    });
    cursor += s.mr ?? 0;
  }
  return total;
}

/** 브랜드 워드마크 — 아주 작고 절제되게 (letter-spacing ≈ 0.25em, alpha ≈ 0.56) */
function drawBrand(d: Draw, y: number, opts?: { x?: number; align?: CanvasTextAlign; size?: number; alpha?: number }): void {
  const size = opts?.size ?? 20;
  drawText(d, STICKER_BRAND, opts?.x ?? d.W / 2, y, {
    font: font(d, 500, size),
    color: ink(d, opts?.alpha ?? 0.56),
    align: opts?.align ?? "center",
    spacing: Math.round(size * 0.28),
  });
}

/** 날짜 · 활동명 한 줄 — 앞에 작은 포인트 점 하나 */
function drawTinyHeader(
  d: Draw,
  x: number,
  baseline: number,
  opts?: { align?: "left" | "center"; alpha?: number; size?: number },
): void {
  const { ctx } = d;
  const size = opts?.size ?? 22;
  const spacing = Math.round(size * 0.16);
  const text = `${d.vm.dateDot} · ${d.vm.activityLabelEn}`;
  let textW = 0;
  ctx.save();
  ctx.font = font(d, 500, size);
  tracked(ctx, spacing, () => { textW = ctx.measureText(text).width; });
  ctx.restore();
  const dotR = 6;
  const dotGap = 16;
  const total = dotR * 2 + dotGap + textW;
  const startX = opts?.align === "center" ? x - total / 2 : x;
  fillCircle(ctx, startX + dotR, baseline - size * 0.34, dotR, d.accent);
  drawText(d, text, startX + dotR * 2 + dotGap, baseline, {
    font: font(d, 500, size),
    color: ink(d, opts?.alpha ?? 0.72),
    align: "left",
    spacing,
  });
}

/** 거리 숫자 + 작은 km 단위 (weight 600 — 900 대신 단정하게) */
function drawDistanceValue(
  d: Draw,
  x: number,
  baseline: number,
  valueSize: number,
  unitSize: number,
  opts?: { center?: boolean; maxWidth?: number; weight?: number },
): number {
  const { ctx } = d;
  const value = d.vm.distance;
  const unit = "km";
  const weight = opts?.weight ?? 600;
  const gap = Math.round(unitSize * 0.2);
  const unitFont = font(d, 500, unitSize);
  const unitW = segWidth(ctx, { text: unit, font: unitFont, color: d.fg });
  let size = valueSize;
  if (opts?.maxWidth) {
    const maxValueW = opts.maxWidth - unitW - gap;
    ctx.save();
    ctx.font = font(d, weight, size);
    while (ctx.measureText(value).width > maxValueW && size > 40) {
      size -= 4;
      ctx.font = font(d, weight, size);
    }
    ctx.restore();
  }
  ctx.save();
  ctx.font = font(d, weight, size);
  const valueW = ctx.measureText(value).width;
  ctx.restore();
  const total = valueW + gap + unitW;
  const startX = opts?.center ? x - total / 2 : x;
  drawText(d, value, startX, baseline, { font: font(d, weight, size), align: "left" });
  drawText(d, unit, startX + valueW + gap, baseline, { font: unitFont, color: ink(d, 0.78), align: "left" });
  return total;
}

/** AVG HR / MAX HR 상세 한 줄 (작은 라벨 + 수치) */
function hrDetailSegs(d: Draw, scale: number, base = 19): Seg[] {
  const vm = d.vm;
  const parts: StickerMetricPart[] = [];
  if (vm.avgHrText) parts.push({ key: "avgHr", label: "AVG HR", value: vm.avgHrText });
  if (vm.maxHrText) parts.push({ key: "maxHr", label: "MAX HR", value: vm.maxHrText });
  const segs: Seg[] = [];
  parts.forEach((p, i) => {
    if (i > 0) segs.push(dotSeg(d, base * 1.15, scale));
    segs.push({
      text: p.label,
      font: font(d, 500, Math.round(base * scale)),
      color: ink(d, 0.62),
      spacing: Math.round(1.9 * scale),
      mr: Math.round(8 * scale),
    });
    segs.push({ text: p.value, font: font(d, 600, Math.round((base + 4) * scale)), color: ink(d, 0.92) });
  });
  return segs;
}

/** 추가 메트릭 한 줄 (AVG HR · CAD · CAL · ELEV · LOSS) */
function metricPartsSegs(d: Draw, parts: StickerMetricPart[], scale: number, labelSize = 18, valueSize = 23): Seg[] {
  const segs: Seg[] = [];
  parts.forEach((p, i) => {
    if (i > 0) segs.push(dotSeg(d, valueSize, scale));
    segs.push({
      text: p.label,
      font: font(d, 500, Math.round(labelSize * scale)),
      color: ink(d, 0.62),
      spacing: Math.round(labelSize * 0.1 * scale),
      mr: Math.round(7 * scale),
    });
    segs.push({ text: p.value, font: font(d, 600, Math.round(valueSize * scale)), color: ink(d, 0.92) });
  });
  return segs;
}

/** 데이터가 없을 때의 미니멀 안내 — 박스 없이 점 · 작은 제목 · 한 줄 설명 */
function drawEmptyNotice(d: Draw, title: string, sub: string, midY = 900): void {
  const { ctx } = d;
  const cx = d.W / 2;
  fillCircle(ctx, cx, midY - 94, 6, d.accent);
  const fit1 = fitSize(ctx, title, 600, 32, d.body, 840, 22);
  drawText(d, title, cx, midY - 26, { font: font(d, 600, fit1), color: ink(d, 0.9), spacing: 7 });
  const fit2 = fitSize(ctx, sub, 500, 22, d.body, 840, 16);
  drawText(d, sub, cx, midY + 34, { font: font(d, 500, fit2), color: ink(d, 0.62) });
}

/* ── 템플릿 1: 기본 세로형 — 한쪽(왼쪽 아래)에 단정하게 붙는 세로 스택 ── */

function drawVertical(d: Draw): void {
  const x = 84;
  const vm = d.vm;
  drawTinyHeader(d, x, 1050);
  drawLabel(d, "DISTANCE", x, 1164);
  drawDistanceValue(d, x, 1276, 112, 42, { weight: 600 });
  drawLabel(d, "PACE", x, 1368);
  drawText(d, vm.paceText, x, 1428, { font: font(d, 600, 52), align: "left" });
  drawLabel(d, "TIME", x, 1512);
  drawText(d, vm.clock, x, 1572, { font: font(d, 600, 52), align: "left" });
  drawBrand(d, 1668, { x, align: "left" });
}

/* ── 템플릿 2: 미니멀 하단 바 — 맨 아래 조용히 깔리는 초슬림 1줄 ── */

function drawMinimalBar(d: Draw): void {
  const cx = d.W / 2;
  const vm = d.vm;
  hairline(d, 84, 996, 1632, 0.22);
  drawSegRow(
    d,
    (s) => {
      const labelFont = font(d, 500, Math.round(20 * s));
      const valueFont = font(d, 600, Math.round(38 * s));
      const label = (text: string): Seg => ({
        text,
        font: labelFont,
        color: ink(d, 0.62),
        spacing: Math.round(3.2 * s),
      });
      const value = (text: string): Seg => ({ text, font: valueFont, color: d.fg, ml: Math.round(10 * s) });
      return [
        label("DISTANCE"),
        value(vm.distanceText),
        dotSeg(d, 30, s),
        label("PACE"),
        value(vm.paceText),
        dotSeg(d, 30, s),
        label("TIME"),
        value(vm.clock),
      ];
    },
    cx,
    1706,
    { align: "center", maxWidth: 960 },
  );
  drawBrand(d, 1790, { alpha: 0.55 });
}

/* ── 템플릿 3: 큰 숫자 히어로 — 거리 숫자 하나 + 그 아래 조용한 한 줄 ── */

function drawHeroNumber(d: Draw): void {
  const cx = d.W / 2;
  const vm = d.vm;
  drawTinyHeader(d, cx, 648, { align: "center", alpha: 0.62 });
  drawDistanceValue(d, cx, 1010, 350, 92, { center: true, maxWidth: 940, weight: 600 });
  drawSegRow(
    d,
    (s) => [
      { text: vm.paceText, font: font(d, 600, Math.round(42 * s)), color: d.fg },
      dotSeg(d, 34, s),
      { text: vm.clock, font: font(d, 600, Math.round(42 * s)), color: d.fg },
    ],
    cx,
    1128,
    { align: "center", maxWidth: 900 },
  );
  drawBrand(d, 1228, { alpha: 0.55 });
}

/* ── 템플릿 4: 심박 · 강도 포함 — 알약 배지 대신 얇은 텍스트 한 줄 ── */

function withHrMetricSegs(d: Draw, scale: number): Seg[] {
  const vm = d.vm;
  const segs: Seg[] = [];
  if (vm.zone) {
    segs.push({
      text: vm.zone.label,
      font: font(d, 600, Math.round(25 * scale)),
      color: accentReadable(d, 0.95),
      spacing: Math.round(2 * scale),
    });
    if (vm.avgHrText) {
      segs.push(dotSeg(d, 28, scale));
      segs.push({ text: vm.avgHrText, font: font(d, 600, Math.round(26 * scale)), color: d.fg });
    }
  } else {
    segs.push({
      text: STICKER_PNG_NO_HR_TITLE,
      font: font(d, 600, Math.round(25 * scale)),
      color: ink(d, 0.78),
      spacing: Math.round(2.4 * scale),
    });
  }
  for (const p of stickerExtraMetricParts(vm)) {
    segs.push(dotSeg(d, 28, scale));
    segs.push({ text: p.value, font: font(d, 600, Math.round(26 * scale)), color: d.fg });
  }
  return segs;
}

function drawWithHr(d: Draw): void {
  const x = 84;
  const vm = d.vm;
  drawTinyHeader(d, x, 916);
  drawLabel(d, "DISTANCE", x, 1030);
  drawDistanceValue(d, x, 1142, 108, 40, { weight: 600 });
  drawLabel(d, "PACE", x, 1236);
  drawLabel(d, "TIME", x + 360, 1236);
  drawText(d, vm.paceText, x, 1298, { font: font(d, 600, 50), align: "left" });
  drawText(d, vm.clock, x + 360, 1298, { font: font(d, 600, 50), align: "left" });
  hairline(d, x, 996, 1364, 0.22);

  // 조용한 메트릭 한 줄: Z4 · THRESHOLD · 158 bpm · 185 spm · 897 kcal · ↑ 95 m · ↓ 78 m
  drawSegRow(d, (s) => withHrMetricSegs(d, s), x, 1438, { align: "left", maxWidth: 912 });

  if (vm.hasHr) {
    drawSegRow(d, (s) => hrDetailSegs(d, s, 19), x, 1504, { align: "left", maxWidth: 600 });
  }
  drawBrand(d, 1668, { x, align: "left" });
}

/* ── 템플릿 5: 날짜 · 타입 기록 카드 — 배경 없이 hairline 으로만 정리 ── */

function drawRecordCard(d: Draw): void {
  const x = 84;
  const right = 996;
  const vm = d.vm;

  hairline(d, x, right, 700, 0.24);
  fillCircle(d.ctx, x + 6, 770, 6, d.accent);
  drawText(d, vm.dateDot, x + 26, 778, {
    font: font(d, 500, 24),
    color: ink(d, 0.74),
    align: "left",
    spacing: 3.5,
  });
  drawText(d, vm.activityLabelEn, right, 778, {
    font: font(d, 500, 22),
    color: ink(d, 0.68),
    align: "right",
    spacing: 4,
  });

  const cols: { label: string; value: string; x: number; maxW: number }[] = [
    { label: "DISTANCE", value: vm.distanceText, x, maxW: 270 },
    { label: "PACE", value: vm.paceText, x: 400, maxW: 250 },
    { label: "TIME", value: vm.clock, x: 690, maxW: 300 },
  ];
  for (const c of cols) {
    drawLabel(d, c.label, c.x, 898, { alpha: 0.62, size: 21 });
    const size = fitSize(d.ctx, c.value, 600, 62, d.body, c.maxW, 30);
    drawText(d, c.value, c.x, 992, { font: font(d, 600, size), align: "left" });
  }

  hairline(d, x, right, 1048, 0.24);
  if (vm.hasHr) {
    drawSegRow(d, (s) => hrDetailSegs(d, s, 20), x, 1112, { align: "left", maxWidth: 600 });
  }
  const bottomLine = vm.hasHr ? 1156 : 1092;
  hairline(d, x, right, bottomLine, 0.24);
  drawBrand(d, bottomLine + 68, { alpha: 0.55 });
}

/* ── 템플릿 6·7: KM Splits · 랩타임 스플릿 ─────────────────── */

function drawSplits(d: Draw, kind: "km" | "lap"): void {
  const { ctx } = d;
  const cx = d.W / 2;
  const vm = d.vm;
  const splits = kind === "km" ? vm.kmSplits : vm.lapSplits;
  const title = kind === "km" ? "KM SPLITS" : "LAP SPLITS";

  drawText(d, title, cx, 296, { font: font(d, 500, 26), color: ink(d, 0.78), spacing: 9 });
  const sub =
    kind === "km"
      ? `${vm.distanceText} · ${vm.dateShort} · ${vm.activityLabelEn}`
      : `${splits.length > 0 ? `${splits.length} LAPS` : "LAPS"} · ${vm.distanceText} · ${vm.dateShort}`;
  drawText(d, sub, cx, 350, { font: font(d, 500, 21), color: ink(d, 0.6), spacing: 2 });
  fillBar(d, cx - 18, 376, 36, 4, d.accent, 0.95);

  if (splits.length === 0) {
    drawEmptyNotice(d, STICKER_PNG_NO_SPLIT_TITLE, STICKER_PNG_NO_SPLIT_SUB, 900);
    drawBrand(d, 1710);
    return;
  }

  const shown = splits.length > STICKER_SPLIT_MAX_ROWS ? splits.slice(0, STICKER_SPLIT_MAX_ROWS) : splits;
  const hasOverflow = splits.length > STICKER_SPLIT_MAX_ROWS;
  const layout = computeSplitLayout(shown.length, { hasOverflow });
  const { rowH, barH, labelSize, paceSize, startY, overflowNoteY } = layout;
  const barDrawH = Math.min(barH, 24); // 실제 막대는 더 얇게(24px) — 행 피치는 layout 그대로

  // 우측 페이스 라벨(부분 랩은 "5'18\" · 0.25km" 처럼 거리까지 붙는다)을 실측해
  // 막대 오른끝이 어떤 라벨과도 겹치지 않도록 막대 폭을 동적으로 줄인다.
  const paceStrs = shown.map((s) => (s.isPartial ? `${s.paceLabel} · ${s.distanceKm}km` : s.paceLabel));
  ctx.save();
  ctx.font = font(d, 600, paceSize);
  let maxPaceW = 0;
  for (const t of paceStrs) maxPaceW = Math.max(maxPaceW, ctx.measureText(t).width);
  ctx.restore();
  ctx.save();
  ctx.font = font(d, 500, labelSize);
  let maxLeftLabelW = 0;
  for (const s of shown) maxLeftLabelW = Math.max(maxLeftLabelW, ctx.measureText(s.label).width);
  ctx.restore();

  const paceRightX = 1016;
  const barX = Math.max(232, Math.round(84 + maxLeftLabelW + 36));
  const labelLeftX = paceRightX - maxPaceW;
  const BAR_LABEL_GAP = 32; // 라벨과 막대 사이 최소 안전 여백(1080px 기준)
  const barMaxW = Math.max(160, Math.min(600, Math.floor(labelLeftX - BAR_LABEL_GAP - barX)));

  shown.forEach((s, i) => {
    const cy = startY + i * rowH + rowH / 2;
    const isPartial = s.isPartial;
    drawText(d, s.label, barX - 28, cy + 1, {
      font: font(d, 500, labelSize),
      color: ink(d, isPartial ? 0.58 : 0.86),
      align: "right",
      baseline: "middle",
    });
    fillBar(d, barX, cy - barDrawH / 2, barMaxW, barDrawH, ink(d, 0.1));
    fillBar(d, barX, cy - barDrawH / 2, Math.max(barDrawH, (barMaxW * s.barPct) / 100), barDrawH, d.accent, isPartial ? 0.5 : 1);
    drawText(d, paceStrs[i], paceRightX, cy + 1, {
      font: font(d, 600, paceSize),
      color: ink(d, isPartial ? 0.58 : 0.96),
      align: "right",
      baseline: "middle",
    });
  });

  if (hasOverflow && overflowNoteY != null) {
    drawText(d, `… +${splits.length - STICKER_SPLIT_MAX_ROWS} LAPS`, cx, overflowNoteY, {
      font: font(d, 500, 22),
      color: ink(d, 0.6),
    });
  }
  drawBrand(d, 1710);
}

/* ── 템플릿 8: GPS 코스 라인 — 얇고 유려한 포인트 컬러 선 + 아래 한 줄 ── */

function drawRoute(d: Draw): void {
  const { ctx } = d;
  const cx = d.W / 2;
  const vm = d.vm;

  drawTinyHeader(d, cx, 172, { align: "center", alpha: 0.6 });

  if (!vm.hasRoutePoints) {
    drawEmptyNotice(d, STICKER_PNG_NO_ROUTE_TITLE, STICKER_PNG_NO_ROUTE_SUB, 900);
    drawBrand(d, 1710);
    return;
  }

  const projected = projectStickerRoute(vm.routePoints, {
    x: 120,
    y: 250,
    width: 840,
    height: 1120,
  });
  if (projected.length < 2) {
    drawEmptyNotice(d, STICKER_PNG_NO_ROUTE_TITLE, STICKER_PNG_NO_ROUTE_SUB, 900);
    drawBrand(d, 1710);
    return;
  }

  const tracePath = () => {
    ctx.beginPath();
    projected.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
  };

  // ① 사진 밝기에 맞춘 얇은 대비 언더레이 (화이트 테마=검정, 블랙 테마=흰색) — 네온 글로우 없음
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = d.theme === "white" ? "rgba(2,6,23,0.36)" : "rgba(255,255,255,0.72)";
  ctx.lineWidth = 18;
  tracePath();
  ctx.stroke();
  ctx.restore();

  // ② 코스 본선 — 얇고 유려하게(9px)
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = d.accent;
  ctx.lineWidth = 9;
  tracePath();
  ctx.stroke();
  ctx.restore();

  const start = projected[0];
  const end = projected[projected.length - 1];

  // ③ 출발점 — 속이 빈 원 (안을 투명하게 뚫고 링만)
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(start.x, start.y, 16, 0, Math.PI * 2);
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(start.x, start.y, 16, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.strokeStyle = d.fg;
  ctx.stroke();
  ctx.restore();

  // ④ 도착점 — 포인트 컬러 채운 원 + 테마 테두리
  ctx.save();
  ctx.beginPath();
  ctx.arc(end.x, end.y, 15, 0, Math.PI * 2);
  ctx.fillStyle = d.accent;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = d.fg;
  ctx.stroke();
  ctx.restore();

  // ⑤ 코스 바로 아래 — 아주 작고 감성적인 한 줄
  drawSegRow(
    d,
    (s) => [
      { text: vm.distanceText, font: font(d, 600, Math.round(36 * s)), color: d.fg },
      dotSeg(d, 30, s),
      { text: vm.paceText, font: font(d, 600, Math.round(36 * s)), color: d.fg },
      dotSeg(d, 30, s),
      { text: vm.clock, font: font(d, 600, Math.round(36 * s)), color: d.fg },
    ],
    cx,
    1492,
    { align: "center", maxWidth: 900 },
  );
  drawBrand(d, 1700, { alpha: 0.55 });
}

/* ── 템플릿 9: 지도 + 기록 포스터 — OSM 타일 유지 · 미니멀 타이포 · 얇은 코스 선 · 조용한 스탯 ── */

function drawMapFooter(d: Draw): void {
  drawBrand(d, 1862, { x: 64, align: "left", alpha: 0.62, size: 20 });
  drawText(d, STICKER_MAP_ATTRIBUTION, 1016, 1860, {
    font: font(d, 500, 15),
    color: ink(d, 0.55),
    align: "right",
  });
}

function drawMapPoster(d: Draw, mapTiles: MapTileState): void {
  const { ctx } = d;
  const { W, H } = d;
  const dark = d.theme === "white";

  // ① 폴백 배경 — 테마별 그라데이션 + 미세 그리드 (타일 로딩 중·로드 실패 시 그대로 보인다)
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  if (dark) {
    bg.addColorStop(0, "#131E2B");
    bg.addColorStop(0.55, "#0D1620");
    bg.addColorStop(1, "#080C11");
  } else {
    bg.addColorStop(0, "#F5F8FC");
    bg.addColorStop(0.55, "#E6ECF3");
    bg.addColorStop(1, "#D5DDE7");
  }
  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = dark ? "rgba(255,255,255,0.045)" : "rgba(10,15,20,0.05)";
  ctx.lineWidth = 2;
  for (let gx = 96; gx < W; gx += 96) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 96; gy < H; gy += 96) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }
  ctx.restore();

  // ② 지도 타일 — 실제로 로드된 것만. 이음매가 생기지 않게 픽셀 경계로 넓혀 그리고,
  //    화이트 글자 테마는 OSM 타일을 잉크 인버전 필터로 다크 맵처럼 그린다 (블랙 글자 = 라이트 맵 원본)
  if (mapTiles) {
    ctx.save();
    if (dark) ctx.filter = STICKER_MAP_DARK_FILTER;
    mapTiles.view.tiles.forEach((t, i) => {
      const img = mapTiles.images[i];
      if (!img) return;
      const x0 = Math.floor(t.left);
      const y0 = Math.floor(t.top);
      const x1 = Math.ceil(t.left + t.size);
      const y1 = Math.ceil(t.top + t.size);
      try {
        ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0);
      } catch {
        /* 로드된 이미지라도 그리지 못하면 폴백 배경을 유지한다 */
      }
    });
    ctx.restore();
  }

  // ③ 가독성 스크림 (상단 헤더 · 하단 스탯 뒤) — 은은하게
  const top = ctx.createLinearGradient(0, 0, 0, 320);
  if (dark) {
    top.addColorStop(0, "rgba(8,12,18,0.82)");
    top.addColorStop(0.55, "rgba(8,12,18,0.38)");
    top.addColorStop(1, "rgba(8,12,18,0)");
  } else {
    top.addColorStop(0, "rgba(245,248,252,0.94)");
    top.addColorStop(0.55, "rgba(245,248,252,0.55)");
    top.addColorStop(1, "rgba(245,248,252,0)");
  }
  ctx.save();
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, W, 320);
  ctx.restore();

  const bottom = ctx.createLinearGradient(0, 1380, 0, H);
  if (dark) {
    bottom.addColorStop(0, "rgba(8,12,18,0)");
    bottom.addColorStop(1, "rgba(8,12,18,0.86)");
  } else {
    bottom.addColorStop(0, "rgba(240,244,249,0)");
    bottom.addColorStop(1, "rgba(240,244,249,0.92)");
  }
  ctx.save();
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 1380, W, H - 1380);
  ctx.restore();

  // ④ 헤더 — 작은 날짜 · 활동명 · 포인트 점 / 훈련 존은 얇은 텍스트로
  fillCircle(ctx, 72, 86, 6, d.accent);
  drawText(d, d.vm.dateDot, 90, 94, { font: font(d, 500, 22), color: ink(d, 0.76), align: "left", spacing: 3.5 });
  drawText(d, d.vm.activityLabelEn, 64, 142, { font: font(d, 600, 28), color: ink(d, 0.96), align: "left", spacing: 6 });
  if (d.vm.zone && d.vm.avgHrText) {
    drawText(d, `${d.vm.zone.label} · ${d.vm.zone.percent}%`, 1016, 94, {
      font: font(d, 600, 21),
      color: accentReadable(d, 1),
      align: "right",
      spacing: 2.5,
    });
  }

  // ⑤ 코스 — 얇은 코스 선 + 출발 빈 원 / 도착 채운 원
  const view = mapTiles?.view ?? null;
  const points = view?.points ?? [];
  if (!view || points.length < 2) {
    ctx.save();
    ctx.fillStyle = dark ? "rgba(8,12,18,0.6)" : "rgba(245,248,252,0.76)";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    drawEmptyNotice(d, STICKER_PNG_NO_ROUTE_TITLE, STICKER_PNG_NO_ROUTE_SUB, 960);
    drawMapFooter(d);
    return;
  }

  const tracePath = () => {
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
  };

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = dark ? "rgba(2,6,23,0.55)" : "rgba(255,255,255,0.85)";
  ctx.lineWidth = 14;
  tracePath();
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = d.accent;
  ctx.lineWidth = 7;
  tracePath();
  ctx.stroke();
  ctx.restore();

  const start = points[0];
  const end = points[points.length - 1];

  // 출발점 — 속이 빈 원 (지도 배경색으로 채우고 테마 링)
  ctx.save();
  ctx.beginPath();
  ctx.arc(start.x, start.y, 12, 0, Math.PI * 2);
  ctx.fillStyle = dark ? "#0A0F14" : "#FFFFFF";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = d.fg;
  ctx.stroke();
  ctx.restore();

  // 도착점 — 포인트 컬러 채운 원 + 테마 테두리
  ctx.save();
  ctx.beginPath();
  ctx.arc(end.x, end.y, 12, 0, Math.PI * 2);
  ctx.fillStyle = d.accent;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = d.fg;
  ctx.stroke();
  ctx.restore();

  // ⑥ 하단 조용한 스탯 — 유리 박스 없이 hairline + 타이포만
  hairline(d, 64, 1016, 1476, 0.28);

  const stats = [
    { label: "DISTANCE", value: d.vm.distanceText, x: 64, maxW: 300 },
    { label: "PACE", value: d.vm.paceText, x: 392, maxW: 290 },
    { label: "TIME", value: d.vm.clock, x: 716, maxW: 300 },
  ];
  for (const s of stats) {
    drawLabel(d, s.label, s.x, 1530, { size: 20, alpha: 0.62, spacing: 4 });
    const size = fitSize(ctx, s.value, 600, 44, d.body, s.maxW, 26);
    drawText(d, s.value, s.x, 1594, { font: font(d, 600, size), color: ink(d, 0.96), align: "left" });
  }

  const parts = stickerMapStatParts(d.vm);
  if (parts.length > 0) {
    drawSegRow(d, (s) => metricPartsSegs(d, parts, s, 18, 23), 64, 1652, { align: "left", maxWidth: 952 });
  }

  // ⑦ 작은 워드마크 + 지도 출처
  drawMapFooter(d);
}

/* ── 9번 지도 타일 로더 (OpenStreetMap · crossOrigin=anonymous · 실패/타임아웃 시 폴백) ── */

const STICKER_TILE_TIMEOUT_MS = 6000;
const resolvedStickerTiles = new Map<string, HTMLImageElement | null>();
const pendingStickerTiles = new Map<string, Promise<HTMLImageElement | null>>();

function loadStickerTile(url: string): Promise<HTMLImageElement | null> {
  if (resolvedStickerTiles.has(url)) return Promise.resolve(resolvedStickerTiles.get(url) ?? null);
  const pending = pendingStickerTiles.get(url);
  if (pending) return pending;
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    if (typeof Image === "undefined") {
      resolvedStickerTiles.set(url, null);
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      const value = ok ? img : null;
      resolvedStickerTiles.set(url, value);
      pendingStickerTiles.delete(url);
      resolve(value);
    };
    img.crossOrigin = "anonymous";
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => finish(false);
    globalThis.setTimeout(() => finish(false), STICKER_TILE_TIMEOUT_MS);
    img.src = url;
  });
  pendingStickerTiles.set(url, promise);
  return promise;
}

/* ── 메인 렌더 ─────────────────────────────────────────────── */

function paintSticker(canvas: HTMLCanvasElement, options: RunStickerRenderOptions, mapTiles: MapTileState): void {
  const W = STICKER_WIDTH;
  const H = STICKER_HEIGHT;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  const theme = stickerThemeById(options.theme);
  const accent = stickerAccentById(options.accent);
  const vm = buildStickerViewModel(options.record, { hrMax: options.hrMax ?? 175 });
  const d: Draw = {
    ctx,
    W,
    H,
    vm,
    body: getBodyFont(ctx),
    fg: theme.color,
    shadow: theme.shadow,
    accent: accent.color,
    onAccent: accent.onColor,
    theme: options.theme,
  };

  switch (options.template) {
    case "vertical":
      drawVertical(d);
      break;
    case "minimalBar":
      drawMinimalBar(d);
      break;
    case "heroNumber":
      drawHeroNumber(d);
      break;
    case "withHr":
      drawWithHr(d);
      break;
    case "recordCard":
      drawRecordCard(d);
      break;
    case "kmSplits":
      drawSplits(d, "km");
      break;
    case "lapSplits":
      drawSplits(d, "lap");
      break;
    case "route":
      drawRoute(d);
      break;
    case "map":
      drawMapPoster(d, mapTiles);
      break;
    default:
      drawVertical(d);
      break;
  }
  ctx.restore();
}

const renderTokenMap = new WeakMap<HTMLCanvasElement, number>();

/**
 * 스티커를 그린다. 9번 지도 포스터는 먼저 폴백 배경으로 즉시 그리고,
 * OSM 타일이 도착하면 지도와 함께 다시 그린다 → 반환한 Promise 는 타일 반영(또는 타임아웃) 후 resolve.
 */
export function renderRunSticker(canvas: HTMLCanvasElement, options: RunStickerRenderOptions): Promise<void> {
  const token = (renderTokenMap.get(canvas) ?? 0) + 1;
  renderTokenMap.set(canvas, token);

  if (options.template !== "map") {
    paintSticker(canvas, options, null);
    return Promise.resolve();
  }

  const vm = buildStickerViewModel(options.record, { hrMax: options.hrMax ?? 175 });
  const view = vm.hasRoutePoints
    ? computeStickerMapView(vm.routePoints, { width: STICKER_WIDTH, height: STICKER_HEIGHT })
    : null;
  if (!view) {
    paintSticker(canvas, options, null);
    return Promise.resolve();
  }

  const urls = view.tiles.map((t) => stickerMapTileUrl(t.z, t.x, t.y));
  const cachedImages = urls.map((u) => resolvedStickerTiles.get(u) ?? null);
  paintSticker(canvas, options, { view, images: cachedImages });

  if (urls.every((u) => resolvedStickerTiles.has(u))) return Promise.resolve();
  return Promise.all(urls.map((u) => loadStickerTile(u))).then((images) => {
    if (renderTokenMap.get(canvas) !== token) return;
    paintSticker(canvas, options, { view, images });
  });
}

export function canvasToStickerPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNG 생성에 실패했습니다."));
    }, "image/png");
  });
}
