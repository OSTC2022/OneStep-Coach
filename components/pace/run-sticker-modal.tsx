"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  canvasToStickerPngBlob,
  preloadRunStickerEmblem,
  renderRunSticker,
} from "@/components/pace/run-sticker-canvas";
import {
  STICKER_ACCENTS,
  STICKER_DEFAULT_ACCENT,
  STICKER_HEIGHT,
  STICKER_NO_ROUTE_SUB,
  STICKER_NO_ROUTE_TITLE,
  STICKER_NO_SPLIT_SUB,
  STICKER_NO_SPLIT_TITLE,
  STICKER_TEMPLATES,
  STICKER_TEXT_THEMES,
  STICKER_WIDTH,
  buildStickerViewModel,
  stickerFileName,
  stickerTemplateNotice,
  type StickerAccentId,
  type StickerRunRecord,
  type StickerTextThemeId,
} from "@/lib/run-sticker";

const N_TEMPLATES = STICKER_TEMPLATES.length;

/**
 * 무한 순환 캐러셀 슬라이드 — [마지막 클론, 1..11번 실제, 1번 클론].
 *  · 1번에서 왼쪽으로 밀면 왼쪽 클론(11번)이 자연스럽게 따라오고, 스냅이 끝나면 실제 11번으로 순간 이동한다.
 *  · 11번에서 오른쪽으로 밀면 오른쪽 클론(1번) → 실제 1번으로 순간 이동한다.
 */
const CAROUSEL_SLIDES: readonly { pos: number; templateIndex: number; isClone: boolean }[] = [
  { pos: 0, templateIndex: N_TEMPLATES - 1, isClone: true },
  ...STICKER_TEMPLATES.map((_, i) => ({ pos: i + 1, templateIndex: i, isClone: false })),
  { pos: N_TEMPLATES + 1, templateIndex: 0, isClone: true },
];

function slideLogicalIndex(pos: number): number {
  return (((pos - 1) % N_TEMPLATES) + N_TEMPLATES) % N_TEMPLATES;
}

/**
 * 미리보기 체크보드 — CSS 배경일 뿐 실제 저장 PNG(canvas → toBlob)는 항상 완전 투명(α=0)이다.
 *  · 텍스트: 블랙 → 밝은 체크보드(#f1f5f9 / #cbd5e1)
 *  · 텍스트: 화이트 → 다크 슬레이트 체크보드(#2f333a / #3b4048) — 흰 글자가 밝은 배경에 묻혀 빈 화면처럼 보이지 않게
 */
function checkerStyle(dark: boolean): React.CSSProperties {
  const base = dark ? "#2f333a" : "#f1f5f9";
  const tile = dark ? "#3b4048" : "#cbd5e1";
  return {
    backgroundColor: base,
    backgroundImage: `linear-gradient(45deg,${tile} 25%,transparent 25%),linear-gradient(-45deg,${tile} 25%,transparent 25%),linear-gradient(45deg,transparent 75%,${tile} 75%),linear-gradient(-45deg,transparent 75%,${tile} 75%)`,
    backgroundSize: "18px 18px",
    backgroundPosition: "0 0,0 9px,9px -9px,-9px 0",
  };
}

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * 원스텝 투명 PNG 오버레이 스티커 공유 모달 (순수 클라이언트 Canvas · 추가 비용 0)
 *
 *  · 인스타 스토리 9:16(1080×1920) — 실제 저장·복사 PNG 는 완전 투명 배경(α=0).
 *  · 원스텝 다크+라임(#0A0F14 + #A3E635) 톤 · 체크보드 미리보기(화이트=다크 슬레이트 · 블랙=밝은 체크) + 무한 순환(wrap-around) 좌우 스와이프 캐러셀 + 점 인디케이터 템플릿 11종.
 *  · 11번 지도 + 기록 포스터는 OpenStreetMap 타일을 비동기로 불러오므로 내보내기 전에 renderRunSticker Promise 를 기다린다.
 *  · 텍스트 테마(화이트/블랙) · 포인트 컬러(라임/블루/오렌지 · 기본 라임).
 *  · 다운로드 · 이미지 클립보드 복사 · Web Share 시트(미지원 시 다운로드 폴백).
 *  · createPortal(document.body) → 스크롤 위치와 무관하게 화면 정중앙 고정.
 */
export function RunStickerModal({
  open,
  record,
  hrMax,
  onClose,
}: {
  open: boolean;
  record: StickerRunRecord | null;
  hrMax?: number | null;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [sliderPos, setSliderPos] = useState(1); // 0=마지막 클론, 1..11=실제, 12=첫 클론
  const [theme, setTheme] = useState<StickerTextThemeId>("white");
  const [accent, setAccent] = useState<StickerAccentId>(STICKER_DEFAULT_ACCENT);
  const [busy, setBusy] = useState<null | "download" | "copy" | "share">(null);
  const [message, setMessage] = useState<string | null>(null);
  // 원스텝 엠블럼 이미지가 로드되면 다시 그려 미리보기에도 엠블럼이 들어간다
  const [emblemVersion, setEmblemVersion] = useState(0);
  const emblemReadyRef = useRef(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const indexRef = useRef(0);
  const settleTimerRef = useRef<number | null>(null);
  indexRef.current = index;

  // 모달은 부모가 key(기록 id)로 다시 마운트하므로 열릴 때마다 첫 템플릿(실제 1번 = 위치 1)부터 시작한다
  useEffect(() => {
    if (!open) return;
    const el = scrollerRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      if (el.clientWidth > 0) el.scrollLeft = el.clientWidth;
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  // Esc 닫기 + 배경 스크롤 잠금
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      if (settleTimerRef.current != null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
    };
  }, [open, onClose]);

  const vm = useMemo(
    () => (record ? buildStickerViewModel(record, { hrMax: hrMax ?? 175 }) : null),
    [record, hrMax],
  );

  // 현재 위치 ±1 슬라이드만 그린다 (클론 2장 포함 13장 전체 렌더 부담 최소화)
  //  · 클론에 닿으면 순간 치환될 실제 슬라이드도 미리 그려 빈 프레임이 없게 한다
  useEffect(() => {
    if (!open || !record) return;
    const positions = new Set<number>();
    for (let p = Math.max(0, sliderPos - 1); p <= Math.min(CAROUSEL_SLIDES.length - 1, sliderPos + 1); p += 1) {
      positions.add(p);
    }
    if (sliderPos === 0) positions.add(N_TEMPLATES);
    if (sliderPos === N_TEMPLATES + 1) positions.add(1);
    let cancelled = false;
    for (const p of positions) {
      const slide = CAROUSEL_SLIDES[p];
      const canvas = canvasRefs.current[p];
      if (!slide || !canvas) continue;
      void renderRunSticker(canvas, {
        template: STICKER_TEMPLATES[slide.templateIndex].id,
        theme,
        accent,
        record,
        hrMax: hrMax ?? 175,
      });
    }
    if (!emblemReadyRef.current) {
      void preloadRunStickerEmblem().then(() => {
        emblemReadyRef.current = true;
        if (!cancelled) setEmblemVersion((v) => v + 1);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [open, record, sliderPos, theme, accent, hrMax, emblemVersion]);

  const settleWrapAround = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || el.clientWidth <= 0) return;
    const width = el.clientWidth;
    const pos = Math.round(el.scrollLeft / width);
    if (pos <= 0) {
      // 왼쪽 클론(마지막 템플릿) → 실제 마지막 슬라이드로 순간 이동
      el.scrollLeft = N_TEMPLATES * width;
      setSliderPos(N_TEMPLATES);
      setIndex(N_TEMPLATES - 1);
    } else if (pos >= N_TEMPLATES + 1) {
      // 오른쪽 클론(첫 템플릿) → 실제 첫 슬라이드로 순간 이동
      el.scrollLeft = width;
      setSliderPos(1);
      setIndex(0);
    }
  }, []);

  const goTo = useCallback((next: number) => {
    const logical = ((next % N_TEMPLATES) + N_TEMPLATES) % N_TEMPLATES;
    const current = indexRef.current;
    // 1번에서 왼쪽으로 한 칸 = 왼쪽 클론(마지막), 마지막에서 오른쪽으로 한 칸 = 오른쪽 클론(1번)
    let pos = logical + 1;
    if (current === 0 && logical === N_TEMPLATES - 1) pos = 0;
    else if (current === N_TEMPLATES - 1 && logical === 0) pos = N_TEMPLATES + 1;
    setIndex(logical);
    setSliderPos(pos);
    setMessage(null);
    const el = scrollerRef.current;
    if (!el) return;
    const left = pos * el.clientWidth;
    if (typeof el.scrollTo === "function") el.scrollTo({ left, behavior: "smooth" });
    else el.scrollLeft = left;
  }, []);

  const onScroll = useCallback(() => {
    const el = scrollerRef.current;
    if (!el || el.clientWidth <= 0) return;
    const pos = Math.max(
      0,
      Math.min(CAROUSEL_SLIDES.length - 1, Math.round(el.scrollLeft / el.clientWidth)),
    );
    const logical = slideLogicalIndex(pos);
    setSliderPos((prev) => (prev === pos ? prev : pos));
    setIndex((prev) => (prev === logical ? prev : logical));
    // 스크롤이 멈추면 클론 위치를 실제 슬라이드로 순간 치환 (무한 순환)
    if (settleTimerRef.current != null) window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      settleTimerRef.current = null;
      settleWrapAround();
    }, 140);
  }, [settleWrapAround]);

  const buildBlob = useCallback(async (): Promise<{ blob: Blob; fileName: string } | null> => {
    if (!record) return null;
    // 현재 템플릿의 실제 슬라이드(클론 아님) 캔버스
    const canvas = canvasRefs.current[index + 1];
    if (!canvas) return null;
    // 화면에 덜 그려진 슬라이드여도 내보내기 직전에 현재 옵션으로 한 번 더 그린다
    //  · 엠블럼 이미지가 아직 안 왔으면 로드를 기다린 뒤 그려서 다운로드 PNG 에 엠블럼이 빠지지 않게 한다
    //  · 11번 지도 포스터는 타일 로드가 끝날 때까지 기다린 뒤 PNG 로 내보낸다
    await preloadRunStickerEmblem();
    emblemReadyRef.current = true;
    await renderRunSticker(canvas, {
      template: STICKER_TEMPLATES[index].id,
      theme,
      accent,
      record,
      hrMax: hrMax ?? 175,
    });
    const blob = await canvasToStickerPngBlob(canvas);
    return { blob, fileName: stickerFileName(record.dateKey) };
  }, [record, index, theme, accent, hrMax]);

  async function onDownload() {
    if (busy) return;
    setBusy("download");
    setMessage(null);
    try {
      const out = await buildBlob();
      if (!out) throw new Error("no canvas");
      triggerDownload(out.blob, out.fileName);
      setMessage(`투명 PNG 를 저장했어요 (${STICKER_WIDTH}×${STICKER_HEIGHT} · ${out.fileName})`);
    } catch {
      setMessage("이미지 저장에 실패했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  async function onCopy() {
    if (busy) return;
    setBusy("copy");
    setMessage(null);
    try {
      const out = await buildBlob();
      if (!out) throw new Error("no canvas");
      const ClipboardItemCtor = typeof window !== "undefined" ? window.ClipboardItem : undefined;
      if (!ClipboardItemCtor || !navigator.clipboard?.write) {
        setMessage("이 브라우저는 이미지 복사가 지원되지 않아요. 다운로드를 이용해 주세요.");
        return;
      }
      await navigator.clipboard.write([new ClipboardItemCtor({ "image/png": out.blob })]);
      setMessage("이미지를 클립보드에 복사했어요. 카톡·인스타에 붙여넣어 보세요.");
    } catch {
      setMessage("이 브라우저는 이미지 복사가 지원되지 않아요. 다운로드를 이용해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  async function onShare() {
    if (busy) return;
    setBusy("share");
    setMessage(null);
    try {
      const out = await buildBlob();
      if (!out) throw new Error("no canvas");
      const file = new File([out.blob], out.fileName, { type: "image/png" });
      const canShareFiles =
        typeof navigator !== "undefined" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] });
      if (canShareFiles) {
        try {
          await navigator.share({
            files: [file],
            title: "OneStep 러닝 스티커",
            text: `OneStep ${vm?.distanceText ?? ""} 러닝 스티커`,
          });
          setMessage("공유 창을 열었어요. 인스타 스토리·카톡으로 바로 보내 보세요.");
          return;
        } catch (err) {
          if ((err as Error)?.name === "AbortError") return;
          // 공유 실패 → 아래 다운로드 폴백
        }
      }
      triggerDownload(out.blob, out.fileName);
      setMessage("이 기기에서는 공유 API를 지원하지 않아 PNG 로 저장했어요.");
    } catch {
      setMessage("공유용 이미지를 만들지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  if (!open || !record || !vm) return null;
  if (typeof document === "undefined") return null;

  const active = STICKER_TEMPLATES[index];
  const notice = stickerTemplateNotice(active.id, vm);
  const toggleOn = "border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]";
  const toggleOff = "border-white/12 bg-white/[0.04] text-white/65 hover:border-white/25";

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
      data-testid="run-sticker-modal"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="러닝 스티커 공유"
        data-testid="run-sticker-dialog"
        className="max-h-[95vh] w-full max-w-[420px] overflow-y-auto rounded-3xl border border-[#A3E635]/25 bg-[#0A0F14] p-3.5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[16px] leading-tight font-extrabold tracking-tight text-white">
              📸 스티커 공유
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug font-semibold text-white/55">
              사진 위에 얹는 투명 PNG · 좌우로 넘겨 템플릿 {N_TEMPLATES}종을 골라요
            </p>
          </div>
          <button
            type="button"
            data-testid="run-sticker-close"
            aria-label="닫기"
            className="shrink-0 rounded-xl px-2.5 py-1 text-[20px] leading-none text-white/55 hover:bg-white/10 hover:text-[#A3E635]"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {/* 체크보드 미리보기 + 좌우 스와이프 캐러셀 */}
        <div className="relative mt-2.5">
          <div
            ref={scrollerRef}
            onScroll={onScroll}
            data-testid="sticker-carousel"
            className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-2xl"
          >
            {CAROUSEL_SLIDES.map((slide) => {
              const t = STICKER_TEMPLATES[slide.templateIndex];
              return (
                <div
                  key={`${slide.isClone ? "clone-" : ""}${t.id}-${slide.pos}`}
                  data-testid={slide.isClone ? `sticker-slide-clone-${t.id}` : `sticker-slide-${t.id}`}
                  aria-hidden={slide.isClone ? true : undefined}
                  className="w-full shrink-0 snap-center px-0.5"
                >
                  <div
                    className="relative mx-auto aspect-[9/16] w-full max-w-[282px] overflow-hidden rounded-2xl ring-1 ring-white/12"
                    style={checkerStyle(theme === "white")}
                    data-preview-bg={theme === "white" ? "dark" : "light"}
                    data-testid={slide.isClone ? `sticker-preview-clone-${t.id}` : `sticker-preview-${t.id}`}
                  >
                    <canvas
                      ref={(el) => {
                        canvasRefs.current[slide.pos] = el;
                      }}
                      width={STICKER_WIDTH}
                      height={STICKER_HEIGHT}
                      className="block h-full w-full"
                      data-testid={slide.isClone ? `sticker-canvas-clone-${t.id}` : `sticker-canvas-${t.id}`}
                      aria-label={`${t.name} 투명 스티커 미리보기`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <button
            type="button"
            data-testid="sticker-prev"
            aria-label="이전 템플릿"
            onClick={() => goTo(indexRef.current - 1)}
            className="absolute top-1/2 left-0.5 -translate-y-1/2 rounded-full border border-white/15 bg-[#0A0F14]/90 px-2 py-1 text-[16px] leading-none font-bold text-[#A3E635] shadow-sm"
          >
            ‹
          </button>
          <button
            type="button"
            data-testid="sticker-next"
            aria-label="다음 템플릿"
            onClick={() => goTo(indexRef.current + 1)}
            className="absolute top-1/2 right-0.5 -translate-y-1/2 rounded-full border border-white/15 bg-[#0A0F14]/90 px-2 py-1 text-[16px] leading-none font-bold text-[#A3E635] shadow-sm"
          >
            ›
          </button>
        </div>

        {/* 하단 점 인디케이터 ●○○○○○○○○○○ */}
        <div className="mt-2 flex items-center justify-center gap-1.5" data-testid="sticker-dots">
          {STICKER_TEMPLATES.map((t, i) => (
            <button
              key={t.id}
              type="button"
              data-testid={`sticker-dot-${i}`}
              aria-label={`${i + 1}번 템플릿 · ${t.name}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => goTo(i)}
              className={`h-2.5 rounded-full transition-all ${
                i === index ? "w-5 bg-[#A3E635]" : "w-2.5 bg-white/25 hover:bg-white/40"
              }`}
            />
          ))}
        </div>

        <div className="mt-1.5 text-center">
          <div className="text-[12.5px] font-extrabold text-white" data-testid="sticker-template-name">
            {index + 1}/{N_TEMPLATES} · {active.name}
          </div>
          <div className="text-[11px] font-semibold text-white/50">{active.sub}</div>
          {notice ? (
            <div
              data-testid="sticker-empty-notice"
              className="mt-1.5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-2.5 py-2"
            >
              <p className="text-[11.5px] leading-snug font-extrabold text-amber-200" data-testid="sticker-empty-notice-title">
                {notice}
              </p>
              {notice === STICKER_NO_SPLIT_TITLE || notice === STICKER_NO_ROUTE_TITLE ? (
                <p className="mt-0.5 text-[11px] leading-snug font-semibold text-amber-100/80" data-testid="sticker-empty-notice-sub">
                  {notice === STICKER_NO_ROUTE_TITLE ? STICKER_NO_ROUTE_SUB : STICKER_NO_SPLIT_SUB}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* 스타일 토글 — 텍스트 테마 */}
        <div className="mt-2.5 flex items-center gap-2">
          <span className="w-[44px] shrink-0 text-[11px] font-extrabold text-white/70">텍스트</span>
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5">
            {STICKER_TEXT_THEMES.map((t) => {
              const on = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`sticker-theme-${t.id}`}
                  aria-pressed={on}
                  title={t.hint}
                  onClick={() => {
                    setTheme(t.id);
                    setMessage(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[12px] font-extrabold transition-colors ${
                    on ? toggleOn : toggleOff
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 rounded-full border ${
                      t.id === "white" ? "border-white/40 bg-white" : "border-white/40 bg-[#0A0F14]"
                    }`}
                  />
                  {t.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 스타일 토글 — 포인트 컬러 */}
        <div className="mt-1.5 flex items-center gap-2">
          <span className="w-[44px] shrink-0 text-[11px] font-extrabold text-white/70">포인트</span>
          <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5">
            {STICKER_ACCENTS.map((a) => {
              const on = accent === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  data-testid={`sticker-accent-${a.id}`}
                  aria-pressed={on}
                  onClick={() => {
                    setAccent(a.id);
                    setMessage(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-1.5 text-[12px] font-extrabold transition-colors ${
                    on ? toggleOn : toggleOff
                  }`}
                >
                  <span
                    className="inline-block h-3 w-3 rounded-full ring-1 ring-white/25"
                    style={{ backgroundColor: a.color }}
                  />
                  {a.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 액션 3종 */}
        <div className="mt-3 grid grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="sticker-download"
            disabled={busy != null}
            onClick={onDownload}
            className="rounded-xl bg-[#A3E635] px-2 py-2 text-[12px] font-extrabold text-[#0A0F14] shadow-sm transition-colors hover:bg-[#b4ef4b] disabled:opacity-50"
          >
            {busy === "download" ? "저장 중…" : "⬇ 다운로드"}
          </button>
          <button
            type="button"
            data-testid="sticker-copy"
            disabled={busy != null}
            onClick={onCopy}
            className="rounded-xl border border-[#A3E635]/40 bg-white/[0.04] px-2 py-2 text-[12px] font-extrabold text-[#A3E635] shadow-sm transition-colors hover:bg-[#A3E635]/10 disabled:opacity-50"
          >
            {busy === "copy" ? "복사 중…" : "📋 복사"}
          </button>
          <button
            type="button"
            data-testid="sticker-share"
            disabled={busy != null}
            onClick={onShare}
            className="rounded-xl border border-[#A3E635]/40 bg-white/[0.04] px-2 py-2 text-[12px] font-extrabold text-[#A3E635] shadow-sm transition-colors hover:bg-[#A3E635]/10 disabled:opacity-50"
          >
            {busy === "share" ? "여는 중…" : "📤 공유하기"}
          </button>
        </div>

        <p
          data-testid="sticker-message"
          aria-live="polite"
          className="mt-2 min-h-[15px] text-center text-[11px] leading-snug font-bold text-[#A3E635]"
        >
          {message}
        </p>
        <p className="mt-1 text-center text-[10.5px] font-semibold text-white/35">
          완전 투명 PNG · {STICKER_WIDTH}×{STICKER_HEIGHT} · {stickerFileName(record.dateKey)}
        </p>
      </div>
    </div>,
    document.body,
  );
}
