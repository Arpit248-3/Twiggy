// Flowing voice ribbons for Genie's voice mode: four layered, glowing waves on a <canvas>.
//
// While Genie is listening and a `read` function is given, each ribbon follows a different part of
// the microphone's spectrum (low bands move the wide slow ribbon, high bands the fine fast one).
// In every other case the motion is the component's own and is not presented as sound: a slow
// breathing line when idle, a travelling wave while thinking, syllable-like pulses while Genie
// speaks (the browser's speech voice cannot be measured).
//
// Colours are the theme's CSS variables as computed on the canvas, re-read when <html data-theme>
// changes. The animation loop stops when the tab is hidden or the component unmounts, and with
// reduced motion (system setting or <html data-motion="off">) a single still frame is drawn.
import { useEffect, useRef } from "react";
import { loudness } from "./voiceFocus";

export type VoiceWavesMode = "idle" | "listening" | "thinking" | "speaking";

export interface VoiceWavesProps {
  /** Per-frame meter reading (linear RMS level 0..1 and speech bands 0..1), or null for none. */
  read: (() => { level: number; bands: number[] }) | null;
  mode: VoiceWavesMode;
  /** CSS height in px. Default 140. The width follows the container. */
  height?: number;
  className?: string;
}

type Rgb = [number, number, number];
interface Palette {
  colors: Rgb[];
  light: boolean;
}

// One entry per ribbon, widest and slowest first. `from`/`to` pick its share of the band array.
const RIBBONS = [
  { from: 0, to: 0.3, cycles: 1.15, speed: 0.55, phase: 0.4, alpha: 0.5, gain: 1 },
  { from: 0.2, to: 0.55, cycles: 1.9, speed: -0.85, phase: 2.1, alpha: 0.46, gain: 0.86 },
  { from: 0.45, to: 0.8, cycles: 3.05, speed: 1.35, phase: 4.2, alpha: 0.42, gain: 0.7 },
  { from: 0.7, to: 1, cycles: 4.6, speed: -2.05, phase: 5.6, alpha: 0.5, gain: 0.52 },
] as const;

const FALLBACK: Palette = {
  colors: [[255, 115, 61], [255, 189, 96], [255, 189, 96], [255, 245, 230]],
  light: false,
};

function parseColor(ctx: CanvasRenderingContext2D, raw: string): Rgb | null {
  const value = raw.trim();
  if (!value) return null;
  // The canvas normalises any CSS colour it accepts to "#rrggbb" or "rgba(r, g, b, a)".
  ctx.fillStyle = "#010203";
  ctx.fillStyle = value;
  const out = String(ctx.fillStyle);
  if (out === "#010203" && value.replace(/\s/g, "").toLowerCase() !== "#010203") return null;
  if (out.startsWith("#") && out.length === 7) {
    return [parseInt(out.slice(1, 3), 16), parseInt(out.slice(3, 5), 16), parseInt(out.slice(5, 7), 16)];
  }
  const parts = out.match(/[\d.]+/g);
  if (!parts || parts.length < 3) return null;
  return [Number(parts[0]), Number(parts[1]), Number(parts[2])];
}

function readPalette(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): Palette {
  const css = getComputedStyle(canvas);
  const pick = (name: string) => parseColor(ctx, css.getPropertyValue(name));
  const brand = pick("--brand") ?? FALLBACK.colors[0];
  const gold = pick("--gold") ?? FALLBACK.colors[1];
  const hot = pick("--hot") ?? gold;
  const ink = pick("--ink") ?? FALLBACK.colors[3];
  const bg = pick("--bg");
  const light = bg ? (0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2]) / 255 > 0.6 : false;
  return { colors: [brand, hot, gold, ink], light };
}

const rgba = (c: Rgb, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);

function bandShare(bands: number[], from: number, to: number): number {
  const n = bands.length;
  if (!n) return 0;
  const a = Math.min(n - 1, Math.floor(from * n));
  const b = Math.max(a + 1, Math.min(n, Math.ceil(to * n)));
  let sum = 0;
  for (let i = a; i < b; i += 1) sum += bands[i] || 0;
  return sum / (b - a);
}

/** Where each ribbon's height wants to be right now (0..1), before easing. */
function targets(mode: VoiceWavesMode, reading: { level: number; bands: number[] } | null, t: number): number[] {
  return RIBBONS.map((ribbon, i) => {
    if (mode === "listening" && reading) {
      const band = clamp01((bandShare(reading.bands, ribbon.from, ribbon.to) - 0.1) * 1.45);
      const loud = loudness(reading.level);
      return clamp01(0.05 + 0.95 * (0.68 * band + 0.32 * loud * band + 0.12 * loud));
    }
    if (mode === "listening") return 0.1 + 0.035 * Math.sin(t * 1.3 + i * 1.7); // waiting, no meter
    if (mode === "thinking") return 0.3 + 0.05 * Math.sin(t * 0.8 + i);
    if (mode === "speaking") {
      const syllable = Math.pow(Math.abs(Math.sin(t * 4.3 + i * 0.9)), 1.4);
      const phrase = 0.55 + 0.45 * Math.sin(t * 0.95 + i * 1.7);
      return 0.16 + 0.62 * syllable * phrase;
    }
    return 0.035 + 0.015 * Math.sin(t * 0.9 + i * 1.3); // idle: a near-flat breathing line
  });
}

function draw(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  dpr: number,
  palette: Palette,
  mode: VoiceWavesMode,
  amps: number[],
  t: number,
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (width < 2 || height < 2) return;
  const mid = height / 2;
  const reach = height * 0.44;
  const step = Math.max(2, width / 220);
  ctx.globalCompositeOperation = palette.light ? "source-over" : "lighter";
  ctx.lineJoin = "round";

  RIBBONS.forEach((ribbon, i) => {
    const color = palette.colors[i % palette.colors.length];
    const amp = amps[i] * reach * ribbon.gain;
    const a = t * ribbon.speed + ribbon.phase;
    const b = t * ribbon.speed * 1.3 + ribbon.phase + 1.1;
    const bump = ((t * 0.24 + i * 0.11) % 1.4) - 0.2; // thinking: a swell that travels across
    const top: number[] = [];
    const bottom: number[] = [];
    const xs: number[] = [];
    for (let x = 0; x <= width + step; x += step) {
      const u = Math.min(1, x / width);
      let env = Math.pow(Math.sin(Math.PI * u), 1.6); // pinched at both ends
      if (mode === "thinking") env *= 0.3 + 0.7 * Math.exp(-((u - bump) * (u - bump)) / 0.03);
      const k = 2 * Math.PI * ribbon.cycles * u;
      xs.push(Math.min(width, x));
      top.push(mid + amp * env * Math.sin(k + a));
      bottom.push(mid - amp * 0.58 * env * Math.sin(k * 0.9 + b));
    }

    const fill = ctx.createLinearGradient(0, 0, width, 0);
    const alpha = ribbon.alpha * (palette.light ? 0.8 : 1);
    fill.addColorStop(0, rgba(color, 0));
    fill.addColorStop(0.22, rgba(color, alpha * 0.75));
    fill.addColorStop(0.5, rgba(color, alpha));
    fill.addColorStop(0.78, rgba(color, alpha * 0.75));
    fill.addColorStop(1, rgba(color, 0));

    ctx.beginPath();
    ctx.moveTo(xs[0], top[0]);
    for (let j = 1; j < xs.length; j += 1) ctx.lineTo(xs[j], top[j]);
    for (let j = xs.length - 1; j >= 0; j -= 1) ctx.lineTo(xs[j], bottom[j]);
    ctx.closePath();
    ctx.shadowBlur = 0;
    ctx.fillStyle = fill;
    ctx.fill();

    // A bright edge with a soft glow on top of each ribbon.
    ctx.beginPath();
    ctx.moveTo(xs[0], top[0]);
    for (let j = 1; j < xs.length; j += 1) ctx.lineTo(xs[j], top[j]);
    ctx.shadowColor = rgba(color, palette.light ? 0.55 : 0.9);
    ctx.shadowBlur = 12 * dpr; // shadows ignore the transform, so scale by hand
    ctx.lineWidth = i === RIBBONS.length - 1 ? 1.2 : 1.8;
    ctx.strokeStyle = fill;
    ctx.stroke();
  });
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = "source-over";
}

function motionOff(): boolean {
  if (document.documentElement.dataset.motion === "off") return true;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function VoiceWaves({ read, mode, height = 140, className }: VoiceWavesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // The loop reads the latest props from here, so new props never restart it.
  const live = useRef({ read, mode });
  live.current = { read, mode };
  const redraw = useRef<() => void>(() => undefined);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas ? canvas.getContext("2d") : null;
    if (!canvas || !ctx) return;

    let palette = readPalette(canvas, ctx);
    let width = 0;
    let cssHeight = 0;
    let dpr = 1;
    let frame = 0;
    let last = 0;
    let t = 0;
    const amps = RIBBONS.map(() => 0.04);

    const fit = () => {
      const box = canvas.getBoundingClientRect();
      dpr = Math.min(3, window.devicePixelRatio || 1);
      width = box.width;
      cssHeight = box.height;
      const w = Math.max(1, Math.round(width * dpr));
      const h = Math.max(1, Math.round(cssHeight * dpr));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
    };

    const still = () => {
      // Reduced motion: one frame, at the height the mode rests at. The meter is not polled.
      const at = 1.2;
      draw(ctx, width, cssHeight, dpr, palette, live.current.mode, targets(live.current.mode, null, at), at);
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      t += dt;
      const { read: reader, mode: current } = live.current;
      let reading: { level: number; bands: number[] } | null = null;
      if (reader && current === "listening") {
        try {
          reading = reader();
        } catch {
          reading = null; // a broken meter must not stop the animation
        }
      }
      const want = targets(current, reading, t);
      for (let i = 0; i < amps.length; i += 1) {
        const rate = want[i] > amps[i] ? 0.07 : 0.24; // quick to rise, slow to settle: liquid, not jittery
        amps[i] += (want[i] - amps[i]) * (1 - Math.exp(-dt / rate));
      }
      draw(ctx, width, cssHeight, dpr, palette, current, amps, t);
    };

    const stop = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    };
    const sync = () => {
      stop();
      if (document.hidden) return;
      if (motionOff()) still();
      else frame = requestAnimationFrame(tick);
    };
    redraw.current = () => {
      if (!frame && !document.hidden) still();
    };

    fit();
    sync();

    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      fit();
      if (!frame) still();
    }) : null;
    resize?.observe(canvas);
    const theme = new MutationObserver(() => {
      palette = readPalette(canvas, ctx);
      sync();
    });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-motion"] });
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    media?.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);

    return () => {
      stop();
      redraw.current = () => undefined;
      resize?.disconnect();
      theme.disconnect();
      media?.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  // With motion off there is no loop, so a new mode has to repaint the still frame itself.
  useEffect(() => {
    redraw.current();
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      className={className}
      data-voice-waves={mode}
      aria-hidden="true"
      style={{ display: "block", width: "100%", height }}
    />
  );
}

export default VoiceWaves;
