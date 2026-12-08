/**
 * One player for the whole site. LofiDock is transition:persist-ed, and this module is shared
 * by the dock and the lo-fi page, so there is exactly one of these however you navigate.
 * Two sources: "Chalkboard beats" (Web Audio, drives a live visualiser) and "Lofi stream"
 * (a YouTube embed that only exists after you press play).
 */
import { Synth } from './synth';

export type Source = 'synth' | 'stream';
// Lofi Girl live stream. Re-check that this id still points at a live, embeddable stream before launch.
const STREAM_ID = 'jfKfPfyJRdk';

export interface LofiState { source: Source; playing: boolean; started: boolean; volume: number; videoShown: boolean }

class Lofi {
  state: LofiState = { source: 'synth', playing: false, started: false, volume: 0.8, videoShown: true };
  private synth = new Synth();
  private subs = new Set<(s: LofiState) => void>();
  private host: HTMLElement | null = null;
  private frame: HTMLIFrameElement | null = null;
  private t0 = performance.now();

  attach(host: HTMLElement) { this.host = host; }
  on(fn: (s: LofiState) => void) { this.subs.add(fn); fn(this.state); return () => this.subs.delete(fn); }
  private set(p: Partial<LofiState>) { this.state = { ...this.state, ...p }; this.subs.forEach((f) => f(this.state)); }

  setSource(s: Source) {
    if (s === this.state.source) return;
    if (this.state.started) this.stop();
    this.set({ source: s });
  }

  async play() {
    const { source } = this.state;
    if (source === 'synth') {
      await this.synth.start();
    } else {
      if (!this.frame) this.mountFrame(); else this.cmd('playVideo');
    }
    this.set({ playing: true, started: true });
  }
  async pause() {
    if (this.state.source === 'synth') await this.synth.pause(); else this.cmd('pauseVideo');
    this.set({ playing: false });
  }
  toggle() { return this.state.playing ? this.pause() : this.play(); }
  async stop() {
    await this.synth.stop();
    this.frame?.remove(); this.frame = null;
    this.set({ playing: false, started: false });
  }
  setVolume(v: number) {
    this.synth.setVolume(v); this.cmd('setVolume', [Math.round(v * 100)]);
    this.set({ volume: v });
  }
  showVideo(b: boolean) { this.set({ videoShown: b }); }

  private mountFrame() {
    if (!this.host) return;
    const f = document.createElement('iframe');
    f.title = 'Lofi stream (YouTube)';
    f.allow = 'autoplay; encrypted-media; picture-in-picture';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.src = `https://www.youtube-nocookie.com/embed/${STREAM_ID}?autoplay=1&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&origin=${encodeURIComponent(location.origin)}`;
    this.host.appendChild(f); this.frame = f;
    f.addEventListener('load', () => this.cmd('setVolume', [Math.round(this.state.volume * 100)]));
  }
  private cmd(func: string, args: unknown[] = []) {
    this.frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube-nocookie.com');
  }

  /** n bars from 0 to 1. Real analyser data for the synth; a gentle decorative sway for the stream. */
  levels(n: number): number[] {
    if (this.state.source === 'synth') return this.synth.levels(n);
    const t = (performance.now() - this.t0) / 1000;
    return Array.from({ length: n }, (_, i) => this.state.playing ? 0.25 + 0.2 * Math.sin(t * 2.1 + i * 0.7) + 0.15 * Math.sin(t * 3.7 + i * 1.9) : 0);
  }
}

let inst: Lofi | null = null;
export function getLofi(): Lofi { return (inst ??= new Lofi()); }
export type { Lofi };

/** Chalk-stick bars on a canvas. */
export function drawBars(cv: HTMLCanvasElement, levels: number[], color = '#ff9f43') {
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  const n = levels.length, gap = w / n;
  ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, gap * 0.45);
  levels.forEach((v, i) => {
    const bh = Math.max(3, v * (h - 6)); const x = gap * (i + 0.5);
    ctx.globalAlpha = 0.45 + v * 0.55;
    ctx.beginPath(); ctx.moveTo(x, h - 3); ctx.lineTo(x + (i % 2 ? 0.6 : -0.6), h - 3 - bh); ctx.stroke();
  });
  ctx.globalAlpha = 1;
}
