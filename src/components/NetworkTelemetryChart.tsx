import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { TRANSLATIONS, TranslationDict } from '../lib/i18n';
import { NetworkTelemetryPoint } from '../types/remote';

interface NetworkTelemetryChartProps {
  history: NetworkTelemetryPoint[];
  wsStatus: 'connecting' | 'connected' | 'disconnected';
  currentRttMs: number | null;
  onMeasureNow: () => void;
  t?: TranslationDict;
}

interface CrtPalette {
  bg: string;
  surface: string;
  ink: string;
  inkDim: string;
  secondary: string;
  highlight: string;
  border: string;
  borderDim: string;
  danger: string;
  warn: string;
  isDark: boolean;
}

interface CanvasPoint {
  x: number;
  y: number;
}

const DEFAULT_PALETTE: CrtPalette = {
  bg: '#030603',
  surface: '#071207',
  ink: '#64ff2e',
  inkDim: '#3ec91b',
  secondary: '#ffb300',
  highlight: '#ff453a',
  border: '#3eb820',
  borderDim: '#1d5c12',
  danger: '#ff4d4d',
  warn: '#ffb300',
  isDark: true,
};

function readCrtPalette(el: HTMLElement | null): CrtPalette {
  if (!el || typeof window === 'undefined') return DEFAULT_PALETTE;
  const root = document.documentElement;
  const styles = window.getComputedStyle(el);
  const rootStyles = window.getComputedStyle(root);
  const pick = (token: string, fallback: string) =>
    styles.getPropertyValue(token).trim() || rootStyles.getPropertyValue(token).trim() || fallback;

  return {
    bg: pick('--crt-bg', DEFAULT_PALETTE.bg),
    surface: pick('--crt-surface', DEFAULT_PALETTE.surface),
    ink: pick('--crt-ink', DEFAULT_PALETTE.ink),
    inkDim: pick('--crt-ink-dim', DEFAULT_PALETTE.inkDim),
    secondary: pick('--crt-secondary', DEFAULT_PALETTE.secondary),
    highlight: pick('--crt-highlight', DEFAULT_PALETTE.highlight),
    border: pick('--crt-border', DEFAULT_PALETTE.border),
    borderDim: pick('--crt-border-dim', DEFAULT_PALETTE.borderDim),
    danger: pick('--crt-danger', DEFAULT_PALETTE.danger),
    warn: pick('--crt-warn', DEFAULT_PALETTE.warn),
    isDark: root.classList.contains('dark'),
  };
}

let colorParseCtx: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, [number, number, number]>();

function parseCssColorRgb(color: string): [number, number, number] {
  const cached = colorCache.get(color);
  if (cached) return cached;

  const trimmed = color.trim();
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const raw = hexMatch[1];
    const rgb: [number, number, number] =
      raw.length === 3
        ? [
            parseInt(raw[0] + raw[0], 16),
            parseInt(raw[1] + raw[1], 16),
            parseInt(raw[2] + raw[2], 16),
          ]
        : [
            parseInt(raw.slice(0, 2), 16),
            parseInt(raw.slice(2, 4), 16),
            parseInt(raw.slice(4, 6), 16),
          ];
    colorCache.set(color, rgb);
    return rgb;
  }

  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    const rgb: [number, number, number] = [
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3]),
    ];
    colorCache.set(color, rgb);
    return rgb;
  }

  if (typeof document !== 'undefined') {
    if (!colorParseCtx) {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      colorParseCtx = c.getContext('2d');
    }
    if (colorParseCtx) {
      colorParseCtx.fillStyle = '#000000';
      colorParseCtx.fillStyle = trimmed;
      const normalized = colorParseCtx.fillStyle;
      if (normalized !== trimmed) {
        const parsed = parseCssColorRgb(normalized);
        colorCache.set(color, parsed);
        return parsed;
      }
    }
  }

  return [100, 255, 46];
}

function withAlpha(color: string, alpha: number): string {
  const [r, g, b] = parseCssColorRgb(color);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function niceCeiling(value: number, minCeiling: number): number {
  const target = Math.max(minCeiling, value * 1.18);
  const exp = Math.pow(10, Math.floor(Math.log10(target)));
  const frac = target / exp;
  let niceFrac = 10;
  if (frac <= 1.2) niceFrac = 1.2;
  else if (frac <= 1.5) niceFrac = 1.5;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 2.5) niceFrac = 2.5;
  else if (frac <= 3) niceFrac = 3;
  else if (frac <= 4) niceFrac = 4;
  else if (frac <= 5) niceFrac = 5;
  else if (frac <= 6) niceFrac = 6;
  else if (frac <= 8) niceFrac = 8;
  return Math.max(minCeiling, Math.ceil(niceFrac * exp));
}

function traceSmoothSpline(
  ctx: CanvasRenderingContext2D,
  points: CanvasPoint[],
  clampBottomY: number,
  clampTopY: number
) {
  if (points.length === 0) return;
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 1) {
    ctx.lineTo(points[0].x, points[0].y);
    return;
  }
  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
    return;
  }

  const tension = 0.32;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) * tension * 0.5;
    let cp1y = p1.y + (p2.y - p0.y) * tension * 0.5;
    const cp2x = p2.x - (p3.x - p1.x) * tension * 0.5;
    let cp2y = p2.y - (p3.y - p1.y) * tension * 0.5;

    // Prevent vertical spline overshoot past segment bounds or chart floor/ceiling
    const segMinY = Math.max(clampTopY, Math.min(p1.y, p2.y));
    const segMaxY = Math.min(clampBottomY, Math.max(p1.y, p2.y));
    cp1y = Math.max(segMinY, Math.min(segMaxY, cp1y));
    cp2y = Math.max(segMinY, Math.min(segMaxY, cp2y));

    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
}

function syncArrayLerp(current: number[], target: number[], factor: number): number[] {
  if (target.length === 0) return [];
  if (current.length === 0) return [...target];

  const next = new Array<number>(target.length);
  if (current.length === target.length) {
    for (let i = 0; i < target.length; i++) {
      next[i] = current[i] + (target[i] - current[i]) * factor;
    }
    return next;
  }

  // When a new point shifts the sliding window, align tails cleanly
  const offset = target.length - current.length;
  for (let i = 0; i < target.length; i++) {
    const prevIdx = i - offset;
    const prevVal =
      prevIdx >= 0 && prevIdx < current.length
        ? current[prevIdx]
        : current[Math.max(0, Math.min(current.length - 1, i))];
    next[i] = prevVal + (target[i] - prevVal) * factor;
  }
  return next;
}

interface CanvasSparklineProps {
  values: number[];
  colorToken: 'ink' | 'secondary' | 'highlight';
  referenceValue?: number | null;
  showBars?: boolean;
  label: string;
}

const CanvasSparkline: React.FC<CanvasSparklineProps> = ({
  values,
  colorToken,
  referenceValue = null,
  showBars = false,
  label,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetValuesRef = useRef<number[]>(values);
  const referenceRef = useRef<number | null>(referenceValue);
  const paletteRef = useRef<CrtPalette>(DEFAULT_PALETTE);
  const sizeRef = useRef({ width: 160, height: 34 });
  const redrawRef = useRef<(() => void) | null>(null);
  const animStateRef = useRef<{
    values: number[];
    maxVal: number;
    arrivalPulse: number;
    lastLen: number;
    lastTail: number | undefined;
  }>({
    values: [...values],
    maxVal: Math.max(10, ...values, 1),
    arrivalPulse: 0,
    lastLen: values.length,
    lastTail: values[values.length - 1],
  });

  useEffect(() => {
    targetValuesRef.current = values;
    const tail = values[values.length - 1];
    if (
      values.length !== animStateRef.current.lastLen ||
      tail !== animStateRef.current.lastTail
    ) {
      animStateRef.current.arrivalPulse = 1;
      animStateRef.current.lastLen = values.length;
      animStateRef.current.lastTail = tail;
    }
    redrawRef.current?.();
  }, [values]);

  useEffect(() => {
    referenceRef.current = referenceValue;
    redrawRef.current?.();
  }, [referenceValue]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const refreshPalette = () => {
      paletteRef.current = readCrtPalette(host);
      if (prefersReducedMotion()) {
        redrawRef.current?.();
      }
    };
    refreshPalette();

    const updateSize = () => {
      const rect = host.getBoundingClientRect();
      const width = Math.max(60, Math.floor(rect.width));
      const height = Math.max(24, Math.floor(rect.height));
      sizeRef.current = { width, height };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (prefersReducedMotion()) {
        redrawRef.current?.();
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(host);

    const mo = new MutationObserver(refreshPalette);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-scheme'],
    });

    let rafId = 0;
    let lastTs = performance.now();
    const reduced = prefersReducedMotion();

    const drawFrame = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const ctx = canvas.getContext('2d');
      if (ctx) {
        const { width, height } = sizeRef.current;
        const dpr = canvas.width / Math.max(1, width);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const pal = paletteRef.current;
        const strokeColor =
          colorToken === 'secondary'
            ? pal.secondary
            : colorToken === 'highlight'
              ? pal.highlight
              : pal.ink;

        const target = targetValuesRef.current;
        const st = animStateRef.current;
        const lerpFactor = reduced ? 1 : 1 - Math.exp(-dt * 10);

        if (target.length > 0) {
          st.values = syncArrayLerp(st.values, target, lerpFactor);
          const peak = Math.max(
            4,
            ...st.values,
            referenceRef.current ?? 0,
            1
          );
          const targetMax = peak * 1.18;
          st.maxVal += (targetMax - st.maxVal) * lerpFactor;
          st.arrivalPulse = Math.max(0, st.arrivalPulse - dt * 1.6);

          const padX = 3;
          const padTop = 4;
          const padBottom = 3;
          const plotW = width - padX * 2;
          const plotH = height - padTop - padBottom;
          const floorY = height - padBottom;

          // Subtle baseline grid
          ctx.strokeStyle = withAlpha(pal.borderDim, 0.35);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padX, floorY);
          ctx.lineTo(width - padX, floorY);
          ctx.stroke();

          const vals = st.values;
          const pts: CanvasPoint[] = vals.map((v, idx) => {
            const x =
              vals.length === 1
                ? padX + plotW
                : padX + (idx / Math.max(1, vals.length - 1)) * plotW;
            const norm = Math.max(0, Math.min(1, v / Math.max(1, st.maxVal)));
            const y = floorY - norm * plotH;
            return { x, y };
          });

          // Optional histogram bars behind curve (encrypted traffic)
          if (showBars && pts.length > 1) {
            const barW = Math.max(1.5, Math.min(5, plotW / Math.max(8, pts.length * 1.8)));
            ctx.fillStyle = withAlpha(strokeColor, 0.22);
            for (const pt of pts) {
              const bh = Math.max(1, floorY - pt.y);
              ctx.fillRect(pt.x - barW * 0.5, pt.y, barW, bh);
            }
          }

          // Optional dashed reference line (AVG RTT)
          if (referenceRef.current !== null && referenceRef.current >= 0) {
            const refNorm = Math.max(0, Math.min(1, referenceRef.current / Math.max(1, st.maxVal)));
            const refY = floorY - refNorm * plotH;
            ctx.save();
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = withAlpha(pal.inkDim, 0.55);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(padX, refY);
            ctx.lineTo(width - padX, refY);
            ctx.stroke();
            ctx.restore();
          }

          if (pts.length === 1) {
            ctx.strokeStyle = withAlpha(strokeColor, 0.5);
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(padX, pts[0].y);
            ctx.lineTo(pts[0].x, pts[0].y);
            ctx.stroke();
          } else {
            // Area gradient fill
            const grad = ctx.createLinearGradient(0, padTop, 0, floorY);
            grad.addColorStop(0, withAlpha(strokeColor, pal.isDark ? 0.34 : 0.24));
            grad.addColorStop(1, withAlpha(strokeColor, 0.02));

            ctx.beginPath();
            traceSmoothSpline(ctx, pts, floorY, padTop);
            ctx.lineTo(pts[pts.length - 1].x, floorY);
            ctx.lineTo(pts[0].x, floorY);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();

            // Crisp waveform stroke
            ctx.save();
            ctx.strokeStyle = strokeColor;
            ctx.lineWidth = 1.6;
            if (pal.isDark && !reduced) {
              ctx.shadowColor = withAlpha(strokeColor, 0.55);
              ctx.shadowBlur = 6;
            }
            ctx.beginPath();
            traceSmoothSpline(ctx, pts, floorY, padTop);
            ctx.stroke();
            ctx.restore();
          }

          // Trailing live phosphor beacon on newest point
          const lastPt = pts[pts.length - 1];
          if (lastPt) {
            if (!reduced) {
              const ambientCycle = (now * 0.00085) % 1;
              const ringRadius = 2.5 + ambientCycle * 6.5 + st.arrivalPulse * 3;
              const ringAlpha = (1 - ambientCycle) * (0.45 + st.arrivalPulse * 0.4);
              ctx.beginPath();
              ctx.arc(lastPt.x, lastPt.y, ringRadius, 0, Math.PI * 2);
              ctx.strokeStyle = withAlpha(strokeColor, ringAlpha);
              ctx.lineWidth = 1.2;
              ctx.stroke();
            }

            ctx.beginPath();
            ctx.arc(lastPt.x, lastPt.y, 2.3, 0, Math.PI * 2);
            ctx.fillStyle = strokeColor;
            ctx.fill();
          }
        } else {
          // Idle flatline pulse
          const midY = Math.round(height * 0.65);
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = withAlpha(pal.borderDim, 0.55);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(4, midY);
          ctx.lineTo(width - 4, midY);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (!reduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    if (reduced) {
      redrawRef.current = () => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(drawFrame);
      };
    }

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      redrawRef.current = null;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
    };
  }, [colorToken, showBars]);

  return (
    <div ref={hostRef} className="mt-2 h-8 w-full relative overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-label={label}
        className="w-full h-full block"
      />
    </div>
  );
};

export const NetworkTelemetryChart: React.FC<NetworkTelemetryChartProps> = ({
  history,
  wsStatus,
  currentRttMs,
  onMeasureNow,
  t = TRANSLATIONS.es,
}) => {
  const [metricView, setMetricView] = useState<'latency' | 'throughput'>('latency');
  const [hoverInfo, setHoverInfo] = useState<{
    index: number;
    x: number;
    y: number;
    width: number;
    point: NetworkTelemetryPoint;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const historyRef = useRef<NetworkTelemetryPoint[]>(history);
  const metricViewRef = useRef<'latency' | 'throughput'>(metricView);
  const paletteRef = useRef<CrtPalette>(DEFAULT_PALETTE);
  const sizeRef = useRef({ width: 640, height: 260 });
  const redrawMainRef = useRef<(() => void) | null>(null);
  const pointerTargetRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  const animRef = useRef<{
    rtt: number[];
    jitter: number[];
    kbps: number[];
    leftMax: number;
    rightMax: number;
    viewMix: number; // 0 = latency (jitter), 1 = throughput (kbps)
    smoothHoverX: number | null;
    pulseAge: number;
    lastPointTs: number | null;
    lastHoverIdx: number | null;
  }>({
    rtt: history.map((p) => p.rttMs),
    jitter: history.map((p) => p.jitterMs),
    kbps: history.map((p) => p.throughputKbps),
    leftMax: niceCeiling(Math.max(20, ...history.map((p) => p.rttMs)), 20),
    rightMax: niceCeiling(Math.max(10, ...history.map((p) => p.jitterMs)), 10),
    viewMix: 0,
    smoothHoverX: null,
    pulseAge: 0,
    lastPointTs: history[history.length - 1]?.ts ?? null,
    lastHoverIdx: null,
  });

  useEffect(() => {
    historyRef.current = history;
    const latestTs = history[history.length - 1]?.ts ?? null;
    if (latestTs !== null && latestTs !== animRef.current.lastPointTs) {
      animRef.current.pulseAge = 1;
      animRef.current.lastPointTs = latestTs;
    }
    redrawMainRef.current?.();
  }, [history]);

  useEffect(() => {
    metricViewRef.current = metricView;
    redrawMainRef.current?.();
  }, [metricView]);

  const stats = useMemo(() => {
    if (history.length === 0) {
      return { avgRtt: 0, maxRtt: 0, avgJitter: 0, peakKbps: 0 };
    }
    const rtts = history.map((p) => p.rttMs);
    const jitters = history.map((p) => p.jitterMs);
    const kbps = history.map((p) => p.throughputKbps);
    return {
      avgRtt: Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length),
      maxRtt: Math.max(...rtts),
      avgJitter: Math.round(jitters.reduce((a, b) => a + b, 0) / jitters.length),
      peakKbps: Number(Math.max(...kbps).toFixed(1)),
    };
  }, [history]);

  const rttSeries = useMemo(() => history.map((p) => p.rttMs), [history]);
  const jitterSeries = useMemo(() => history.map((p) => p.jitterMs), [history]);
  const kbpsSeries = useMemo(() => history.map((p) => p.throughputKbps), [history]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const refreshPalette = () => {
      paletteRef.current = readCrtPalette(stage);
      if (prefersReducedMotion()) {
        redrawMainRef.current?.();
      }
    };
    refreshPalette();

    const updateSize = () => {
      const rect = stage.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(180, Math.floor(rect.height));
      sizeRef.current = { width, height };
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      if (prefersReducedMotion()) {
        redrawMainRef.current?.();
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(stage);

    const mo = new MutationObserver(refreshPalette);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-scheme'],
    });

    let rafId = 0;
    let lastTs = performance.now();
    const reduced = prefersReducedMotion();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const ctx = canvas.getContext('2d');
      const data = historyRef.current;

      if (ctx && data.length > 0) {
        const { width, height } = sizeRef.current;
        const dpr = canvas.width / Math.max(1, width);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const pal = paletteRef.current;
        const anim = animRef.current;
        const lerpFast = reduced ? 1 : 1 - Math.exp(-dt * 9.5);
        const lerpScale = reduced ? 1 : 1 - Math.exp(-dt * 7.5);

        const targetRtt = data.map((p) => p.rttMs);
        const targetJitter = data.map((p) => p.jitterMs);
        const targetKbps = data.map((p) => p.throughputKbps);

        anim.rtt = syncArrayLerp(anim.rtt, targetRtt, lerpFast);
        anim.jitter = syncArrayLerp(anim.jitter, targetJitter, lerpFast);
        anim.kbps = syncArrayLerp(anim.kbps, targetKbps, lerpFast);

        const targetMix = metricViewRef.current === 'throughput' ? 1 : 0;
        anim.viewMix += (targetMix - anim.viewMix) * lerpFast;
        if (Math.abs(targetMix - anim.viewMix) < 0.002) {
          anim.viewMix = targetMix;
        }

        const rawLeftPeak = Math.max(10, ...anim.rtt, ...targetRtt);
        const targetLeftCeil = niceCeiling(rawLeftPeak, 20);
        anim.leftMax += (targetLeftCeil - anim.leftMax) * lerpScale;

        const rawJitterPeak = Math.max(5, ...anim.jitter, ...targetJitter);
        const rawKbpsPeak = Math.max(2, ...anim.kbps, ...targetKbps);
        const jitterCeil = niceCeiling(rawJitterPeak, 10);
        const kbpsCeil = niceCeiling(rawKbpsPeak, 5);
        const targetRightCeil =
          jitterCeil * (1 - anim.viewMix) + kbpsCeil * anim.viewMix;
        anim.rightMax += (targetRightCeil - anim.rightMax) * lerpScale;

        anim.pulseAge = Math.max(0, anim.pulseAge - dt * 1.25);

        const padLeft = 48;
        const padRight = 54;
        const padTop = 14;
        const padBottom = 26;
        const plotW = Math.max(40, width - padLeft - padRight);
        const plotH = Math.max(40, height - padTop - padBottom);
        const floorY = padTop + plotH;

        // Subtle CRT Oscilloscope Scan Sweep behind curves
        if (!reduced) {
          const sweepProg = (now * 0.00018) % 1;
          const sweepX = padLeft + sweepProg * plotW;
          const sweepTrail = Math.min(72, plotW * 0.2);
          const sweepGrad = ctx.createLinearGradient(sweepX - sweepTrail, 0, sweepX, 0);
          sweepGrad.addColorStop(0, withAlpha(pal.ink, 0));
          sweepGrad.addColorStop(1, withAlpha(pal.ink, pal.isDark ? 0.07 : 0.05));

          ctx.save();
          ctx.beginPath();
          ctx.rect(padLeft, padTop, plotW, plotH);
          ctx.clip();
          ctx.fillStyle = sweepGrad;
          ctx.fillRect(sweepX - sweepTrail, padTop, sweepTrail, plotH);

          ctx.strokeStyle = withAlpha(pal.ink, pal.isDark ? 0.16 : 0.12);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(sweepX, padTop);
          ctx.lineTo(sweepX, floorY);
          ctx.stroke();
          ctx.restore();
        }

        // Gridlines & Y-axis labels (Left: RTT ms, Right: Jitter ms / Traffic kbps)
        const rows = 4;
        ctx.font = '10px "IBM Plex Mono", monospace';
        ctx.textBaseline = 'middle';

        for (let r = 0; r <= rows; r++) {
          const ratio = r / rows;
          const y = floorY - ratio * plotH;

          ctx.save();
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = withAlpha(pal.borderDim, r === 0 ? 0.8 : 0.45);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(padLeft, y);
          ctx.lineTo(padLeft + plotW, y);
          ctx.stroke();
          ctx.restore();

          const leftTickVal = Math.round(anim.leftMax * ratio);
          ctx.fillStyle = pal.inkDim;
          ctx.textAlign = 'right';
          ctx.fillText(`${leftTickVal}ms`, padLeft - 7, y);

          const rightTickRaw = anim.rightMax * ratio;
          const rightLabel =
            anim.viewMix < 0.5
              ? `${Math.round(rightTickRaw)}ms`
              : `${rightTickRaw < 10 ? rightTickRaw.toFixed(1) : Math.round(rightTickRaw)}kb`;
          ctx.fillStyle = anim.viewMix < 0.5 ? pal.highlight : pal.secondary;
          ctx.textAlign = 'left';
          ctx.fillText(rightLabel, padLeft + plotW + 7, y);
        }

        // Compute X positions and both Y coordinate curves
        const count = anim.rtt.length;
        const rttPts: CanvasPoint[] = [];
        const secPts: CanvasPoint[] = [];

        for (let i = 0; i < count; i++) {
          const x =
            count === 1
              ? padLeft + plotW * 0.5
              : padLeft + (i / (count - 1)) * plotW;

          const rttNorm = Math.max(0, Math.min(1.05, anim.rtt[i] / Math.max(1, anim.leftMax)));
          const rttY = floorY - rttNorm * plotH;
          rttPts.push({ x, y: rttY });

          const jitterNorm = Math.max(0, Math.min(1.05, anim.jitter[i] / Math.max(1, jitterCeil)));
          const kbpsNorm = Math.max(0, Math.min(1.05, anim.kbps[i] / Math.max(1, kbpsCeil)));
          const blendedNorm =
            jitterNorm * (1 - anim.viewMix) + kbpsNorm * anim.viewMix;
          const secY = floorY - blendedNorm * plotH;
          secPts.push({ x, y: secY });
        }

        // X-Axis Time Labels
        ctx.fillStyle = pal.inkDim;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const maxLabels = Math.max(2, Math.floor(plotW / 76));
        const labelStep = Math.max(1, Math.ceil(count / maxLabels));
        for (let i = 0; i < count; i++) {
          if (i === 0 || i === count - 1 || i % labelStep === 0) {
            const pt = rttPts[i];
            if (i > 0 && i < count - 1 && rttPts[count - 1].x - pt.x < 48) {
              continue;
            }
            ctx.fillText(data[i].timeLabel, pt.x, floorY + 7);
          }
        }

        // Clip curves cleanly inside plot bounds
        ctx.save();
        ctx.beginPath();
        ctx.rect(padLeft - 2, padTop - 4, plotW + 4, plotH + 6);
        ctx.clip();

        // Primary RTT Area Gradient
        if (rttPts.length >= 2) {
          const areaGrad = ctx.createLinearGradient(0, padTop, 0, floorY);
          areaGrad.addColorStop(0, withAlpha(pal.ink, pal.isDark ? 0.34 : 0.22));
          areaGrad.addColorStop(0.75, withAlpha(pal.ink, 0.06));
          areaGrad.addColorStop(1, withAlpha(pal.ink, 0.01));

          ctx.beginPath();
          traceSmoothSpline(ctx, rttPts, floorY, padTop);
          ctx.lineTo(rttPts[rttPts.length - 1].x, floorY);
          ctx.lineTo(rttPts[0].x, floorY);
          ctx.closePath();
          ctx.fillStyle = areaGrad;
          ctx.fill();
        }

        // Secondary Curve (Jitter <-> Throughput smooth morph)
        const secColor = anim.viewMix < 0.5 ? pal.highlight : pal.secondary;
        if (secPts.length >= 2) {
          ctx.save();
          if (anim.viewMix > 0.35) {
            const dashAlpha = Math.min(1, (anim.viewMix - 0.35) / 0.65);
            ctx.setLineDash([5, 3 * dashAlpha + 0.01]);
          }
          ctx.strokeStyle = secColor;
          ctx.lineWidth = 1.9;
          if (pal.isDark && !reduced) {
            ctx.shadowColor = withAlpha(secColor, 0.45);
            ctx.shadowBlur = 7;
          }
          ctx.beginPath();
          traceSmoothSpline(ctx, secPts, floorY, padTop);
          ctx.stroke();
          ctx.restore();
        }

        // Secondary vertex dots
        for (let i = 0; i < secPts.length; i++) {
          ctx.beginPath();
          ctx.arc(secPts[i].x, secPts[i].y, 2, 0, Math.PI * 2);
          ctx.fillStyle = secColor;
          ctx.fill();
        }

        // Primary RTT Curve
        if (rttPts.length >= 2) {
          ctx.save();
          ctx.strokeStyle = pal.ink;
          ctx.lineWidth = 2.2;
          if (pal.isDark && !reduced) {
            ctx.shadowColor = withAlpha(pal.ink, 0.65);
            ctx.shadowBlur = 9;
          }
          ctx.beginPath();
          traceSmoothSpline(ctx, rttPts, floorY, padTop);
          ctx.stroke();
          ctx.restore();
        }

        // Live Phosphor Beacon Pulse on Latest Sample
        const headRtt = rttPts[rttPts.length - 1];
        const headSec = secPts[secPts.length - 1];
        if (headRtt) {
          if (!reduced) {
            const idleRing = (now * 0.0007) % 1;
            const pulseR = 3.5 + idleRing * 9 + anim.pulseAge * 6;
            const pulseAlpha = (1 - idleRing) * (0.45 + anim.pulseAge * 0.45);
            ctx.beginPath();
            ctx.arc(headRtt.x, headRtt.y, pulseR, 0, Math.PI * 2);
            ctx.strokeStyle = withAlpha(pal.ink, pulseAlpha);
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(headRtt.x, headRtt.y, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = pal.ink;
          ctx.fill();
        }
        if (headSec) {
          ctx.beginPath();
          ctx.arc(headSec.x, headSec.y, 2.8, 0, Math.PI * 2);
          ctx.fillStyle = secColor;
          ctx.fill();
        }

        // Interactive Hover Crosshair & Target Reticles
        const ptr = pointerTargetRef.current;
        if (ptr.active && rttPts.length > 0) {
          let nearestIdx = 0;
          let bestDist = Infinity;
          for (let i = 0; i < rttPts.length; i++) {
            const d = Math.abs(rttPts[i].x - ptr.x);
            if (d < bestDist) {
              bestDist = d;
              nearestIdx = i;
            }
          }

          const targetX = rttPts[nearestIdx].x;
          if (anim.smoothHoverX === null) {
            anim.smoothHoverX = targetX;
          } else {
            anim.smoothHoverX += (targetX - anim.smoothHoverX) * (reduced ? 1 : 1 - Math.exp(-dt * 24));
          }

          const crossX = anim.smoothHoverX;
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = withAlpha(pal.border, 0.85);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(crossX, padTop);
          ctx.lineTo(crossX, floorY);
          ctx.stroke();
          ctx.restore();

          const hRtt = rttPts[nearestIdx];
          const hSec = secPts[nearestIdx];

          // Target ring on RTT
          ctx.beginPath();
          ctx.arc(hRtt.x, hRtt.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = pal.bg;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = pal.ink;
          ctx.stroke();

          // Target ring on secondary trace
          if (hSec) {
            ctx.beginPath();
            ctx.arc(hSec.x, hSec.y, 4.5, 0, Math.PI * 2);
            ctx.fillStyle = pal.bg;
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = secColor;
            ctx.stroke();
          }

          if (anim.lastHoverIdx !== nearestIdx) {
            anim.lastHoverIdx = nearestIdx;
            setHoverInfo({
              index: nearestIdx,
              x: hRtt.x,
              y: Math.min(hRtt.y, hSec?.y ?? hRtt.y),
              width,
              point: data[nearestIdx],
            });
          }
        } else if (anim.lastHoverIdx !== null) {
          anim.lastHoverIdx = null;
          anim.smoothHoverX = null;
          setHoverInfo(null);
        }

        ctx.restore();
      } else if (ctx) {
        const { width, height } = sizeRef.current;
        const dpr = canvas.width / Math.max(1, width);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
      }

      if (!reduced) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    if (reduced) {
      redrawMainRef.current = () => {
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(renderFrame);
      };
    }

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      redrawMainRef.current = null;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerTargetRef.current = {
      active: true,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
    redrawMainRef.current?.();
  };

  const handlePointerLeave = () => {
    pointerTargetRef.current.active = false;
    animRef.current.lastHoverIdx = null;
    animRef.current.smoothHoverX = null;
    setHoverInfo(null);
    redrawMainRef.current?.();
  };

  return (
    <div className="border border-[var(--crt-border)] bg-[var(--crt-surface)] p-4 sm:p-5 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--crt-border-dim)] pb-3">
        <div className="flex items-center gap-2.5">
          <Activity className="w-4 h-4 text-[var(--crt-ink)] shrink-0" />
          <div>
            <h3 className="font-bold text-xs sm:text-sm tracking-wider">
              {t.networkTelemetryTitle}
            </h3>
            <p className="text-[11px] text-[var(--crt-ink-dim)]">
              {t.networkTelemetryDesc}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-[var(--crt-border)] bg-[var(--crt-bg)]">
            <button
              type="button"
              onClick={() => setMetricView('latency')}
              className={`px-2.5 py-1 text-[11px] font-terminal cursor-pointer whitespace-nowrap ${
                metricView === 'latency'
                  ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                  : 'text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
              }`}
            >
              Latencia + Jitter
            </button>
            <button
              type="button"
              onClick={() => setMetricView('throughput')}
              className={`px-2.5 py-1 text-[11px] font-terminal cursor-pointer whitespace-nowrap ${
                metricView === 'throughput'
                  ? 'bg-[var(--crt-accent)] text-[var(--crt-accent-fg)] font-bold'
                  : 'text-[var(--crt-ink)] hover:bg-[var(--crt-surface)]'
              }`}
            >
              Latencia + Tráfico
            </button>
          </div>

          <button
            type="button"
            disabled={wsStatus !== 'connected'}
            onClick={onMeasureNow}
            className="px-3 py-1 border border-[var(--crt-border)] bg-[var(--crt-bg)] hover:bg-[var(--crt-accent)] hover:text-[var(--crt-accent-fg)] text-[11px] font-terminal font-bold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap transition-colors"
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t.measureNow}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip with Tabular Numerals & Live Animated Canvas Sparklines */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-terminal">
        <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 flex flex-col justify-between">
          <div>
            <div className="text-[11px] text-[var(--crt-ink-dim)]">{t.currentLatency}</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">
              {currentRttMs !== null ? `${currentRttMs} ms` : '--'}
            </div>
          </div>
          <CanvasSparkline
            values={rttSeries}
            colorToken="ink"
            label={t.currentLatency}
          />
        </div>

        <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 flex flex-col justify-between">
          <div>
            <div className="text-[11px] text-[var(--crt-ink-dim)]">{t.avgPeak}</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">
              {history.length > 0 ? `${stats.avgRtt} / ${stats.maxRtt} ms` : '--'}
            </div>
          </div>
          <CanvasSparkline
            values={rttSeries}
            colorToken="secondary"
            referenceValue={history.length > 0 ? stats.avgRtt : null}
            label={t.avgPeak}
          />
        </div>

        <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 flex flex-col justify-between">
          <div>
            <div className="text-[11px] text-[var(--crt-ink-dim)]">{t.avgJitter}</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">
              {history.length > 0 ? `${stats.avgJitter} ms` : '--'}
            </div>
          </div>
          <CanvasSparkline
            values={jitterSeries}
            colorToken="highlight"
            label={t.avgJitter}
          />
        </div>

        <div className="border border-[var(--crt-border-dim)] bg-[var(--crt-bg)] p-3 flex flex-col justify-between">
          <div>
            <div className="text-[11px] text-[var(--crt-ink-dim)]">{t.peakEncrypted}</div>
            <div className="text-lg font-bold tabular-nums mt-0.5">
              {history.length > 0 ? `${stats.peakKbps} kbps` : '--'}
            </div>
          </div>
          <CanvasSparkline
            values={kbpsSeries}
            colorToken="secondary"
            showBars
            label={t.peakEncrypted}
          />
        </div>
      </div>

      {/* Real-Time Canvas Oscilloscope Chart Area */}
      <div className="border border-[var(--crt-border)] bg-[var(--crt-bg)] p-3 space-y-2">
        {/* Live Legend & Stream State */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-terminal px-1">
          <div className="flex flex-wrap items-center gap-4">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-[var(--crt-ink)] inline-block" />
              <span className="text-[var(--crt-ink)] font-bold">RTT (ms)</span>
            </span>
            {metricView === 'latency' ? (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[var(--crt-highlight)] inline-block" />
                <span className="text-[var(--crt-highlight)] font-bold">Jitter (ms)</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-[var(--crt-secondary)] inline-block" />
                <span className="text-[var(--crt-secondary)] font-bold">Tráfico E2E (kbps)</span>
              </span>
            )}
          </div>
          <span className="flex items-center gap-1.5 text-[10px] text-[var(--crt-ink-dim)]">
            <span
              className={`w-1.5 h-1.5 ${
                wsStatus === 'connected'
                  ? 'bg-[var(--crt-ink)] animate-pulse'
                  : 'bg-[var(--crt-warn)]'
              }`}
            />
            <span>{wsStatus === 'connected' ? 'CANVAS LIVE · 60FPS' : 'WS SYNC...'}</span>
          </span>
        </div>

        <div
          ref={stageRef}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          className="relative h-[250px] w-full select-none touch-none"
        >
          <canvas
            ref={canvasRef}
            aria-label={t.networkTelemetryTitle}
            className="w-full h-full block cursor-crosshair"
          />
          {history.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-xs text-[var(--crt-ink-dim)] gap-2 text-center bg-[var(--crt-bg)]/80">
              <span>
                {wsStatus === 'connected'
                  ? 'Esperando primera muestra de latencia WebSocket...'
                  : 'Conectando al servidor de señalización para medir latencia real...'}
              </span>
            </div>
          ) : (
            hoverInfo && (
              <div
                style={{
                  left:
                    hoverInfo.x > hoverInfo.width * 0.62
                      ? Math.max(8, hoverInfo.x - 188)
                      : Math.min(hoverInfo.width - 188, hoverInfo.x + 14),
                  top: Math.max(8, Math.min(130, hoverInfo.y - 12)),
                }}
                className="pointer-events-none absolute z-10 w-[176px] border border-[var(--crt-border)] bg-[var(--crt-bg)]/95 p-2.5 text-[11px] font-terminal space-y-1 shadow-lg"
              >
                <div className="font-bold text-[var(--crt-ink)] border-b border-[var(--crt-border-dim)] pb-1">
                  HORA: {hoverInfo.point.timeLabel}
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--crt-ink-dim)]">Latencia RTT:</span>
                  <span className="font-bold tabular-nums">{hoverInfo.point.rttMs} ms</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--crt-ink-dim)]">Jitter:</span>
                  <span className="font-bold tabular-nums text-[var(--crt-highlight)]">
                    {hoverInfo.point.jitterMs} ms
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--crt-ink-dim)]">Tráfico E2E:</span>
                  <span className="font-bold tabular-nums text-[var(--crt-secondary)]">
                    {hoverInfo.point.throughputKbps} kbps
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[var(--crt-ink-dim)]">Paquetes AES:</span>
                  <span className="font-bold tabular-nums">
                    {hoverInfo.point.encryptedPackets}
                  </span>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
