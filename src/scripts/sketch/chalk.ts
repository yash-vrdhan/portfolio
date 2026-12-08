/**
 * Chalk helpers. The builder (class Chalk) is pure: it runs at build time and returns
 * SVG markup whose strokes are normalised with pathLength="1", so the browser only has to
 * animate stroke-dashoffset. The runtime half (armSketches, openLightbox) runs in the page.
 * Same seed, same wobble, so the drawings are stable between builds.
 */
export const INK = '#ece9e1';
export const COL = { ink: INK, yel: '#f7d96f', blue: '#58c4dd', teal: '#5cd0b3', red: '#fc6255', org: '#ff9f43', grn: '#83c167', mute: '#9da3ad' };

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pt = [number, number];
export interface StrokeOpts { c?: string; w?: number; dash?: boolean; j?: number; pause?: number; fast?: boolean; faint?: boolean }
export interface TextOpts { c?: string; size?: number; anchor?: 'start' | 'middle' | 'end'; italic?: boolean; sans?: boolean; pause?: number; rotate?: number }

const f = (n: number) => (Math.round(n * 10) / 10).toString();
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();
/** Total draw time we allow one figure (or one panel of a multi-panel figure); delays and durations are scaled to fit. */
const DRAW_CAP = 2.5;
const PANEL_CAP = 1.4;
// timings are written as tokens and scaled once the whole figure is known
const tok = (gid: number, v: number) => `\u0001${gid}:${v.toFixed(3)}\u0002`;

export class Chalk {
  w: number; h: number;
  private r: () => number;
  private out: string[] = [];
  private t = 0.15;
  private gid = 0;
  private groups = 0;
  private open = false;
  /** Latest end time per group, in unscaled seconds. */
  private ends: number[] = [0];
  constructor(seed: number, w: number, h: number) { this.r = rng(seed); this.w = w; this.h = h; }

  private jit(j: number) { return (this.r() - 0.5) * 2 * j; }

  /** Emit a path as one chalk stroke (a bright pass and a faint ghost pass). */
  path(d: string, len: number, o: StrokeOpts = {}) {
    const c = o.c ?? INK, w = o.w ?? 2.4;
    const dur = Math.min(1.1, Math.max(0.22, len / (o.fast ? 900 : 520)));
    if (o.pause) this.t += o.pause;
    const st = `style="--t:${tok(this.gid, this.t)}s;--d:${tok(this.gid, dur)}s"`;
    this.ends[this.gid] = Math.max(this.ends[this.gid], this.t + dur);
    const dash = o.dash ? ' data-dash="1"' : '';
    this.out.push(`<path class="st${o.faint ? ' ft' : ''}"${dash} pathLength="1" d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${st}/>`);
    this.t += dur * 0.7;
    return this;
  }

  /** A hand-drawn segment sequence through points (not smoothed): used for lines, boxes, arrows. */
  private seg(pts: Pt[], j: number, over = 0): { d: string; len: number } {
    let d = '', len = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      let [x1, y1] = pts[i]; let [x2, y2] = pts[i + 1];
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
      len += L;
      const ux = dx / L, uy = dy / L;
      if (i === 0 && over) { x1 -= ux * over; y1 -= uy * over; }
      if (i === pts.length - 2 && over) { x2 += ux * over; y2 += uy * over; }
      const k = Math.min(j, L / 14);
      const mx = (x1 + x2) / 2 - uy * this.jit(k * 1.6), my = (y1 + y2) / 2 + ux * this.jit(k * 1.6);
      const sx = x1 + this.jit(k * 0.5), sy = y1 + this.jit(k * 0.5);
      if (i === 0) d += `M${f(sx)} ${f(sy)}`; else d += ` L${f(sx)} ${f(sy)}`;
      d += ` Q${f(mx)} ${f(my)} ${f(x2 + this.jit(k * 0.5))} ${f(y2 + this.jit(k * 0.5))}`;
    }
    return { d, len };
  }

  line(x1: number, y1: number, x2: number, y2: number, o: StrokeOpts = {}) {
    const j = o.j ?? 1.6;
    const a = this.seg([[x1, y1], [x2, y2]], j, 2);
    return this.path(a.d, a.len, o);
  }
  poly(pts: Pt[], o: StrokeOpts & { close?: boolean } = {}) {
    const p = o.close ? [...pts, pts[0]] : pts;
    const a = this.seg(p, o.j ?? 1.5, o.close ? 3 : 1.5);
    return this.path(a.d, a.len, o);
  }
  box(x: number, y: number, w: number, h: number, o: StrokeOpts = {}) {
    return this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { ...o, close: true });
  }
  diamond(cx: number, cy: number, w: number, h: number, o: StrokeOpts = {}) {
    return this.poly([[cx, cy - h / 2], [cx + w / 2, cy], [cx, cy + h / 2], [cx - w / 2, cy]], { ...o, close: true });
  }
  /** Ellipse drawn a little past closing, like a real hand. */
  ellipse(cx: number, cy: number, rx: number, ry: number, o: StrokeOpts & { a0?: number; a1?: number } = {}) {
    const a0 = o.a0 ?? -Math.PI / 2 + this.jit(0.2), a1 = o.a1 ?? a0 + Math.PI * 2 + 0.25;
    const n = Math.max(10, Math.round((a1 - a0) * 8));
    const j = o.j ?? 0.9;
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n, g = 1 + (i / n) * 0.04;
      pts.push([cx + Math.cos(a) * rx * g + this.jit(j * 0.4), cy + Math.sin(a) * ry * g + this.jit(j * 0.4)]);
    }
    return this.smooth(pts, o);
  }
  circle(cx: number, cy: number, r: number, o: StrokeOpts = {}) { return this.ellipse(cx, cy, r, r, o); }
  arc(cx: number, cy: number, r: number, a0: number, a1: number, o: StrokeOpts = {}) { return this.ellipse(cx, cy, r, r, { ...o, a0, a1 }); }

  /** Smooth curve through points (Catmull-Rom to Bezier) with a touch of hand shake. */
  smooth(pts: Pt[], o: StrokeOpts = {}) {
    let d = `M${f(pts[0][0])} ${f(pts[0][1])}`, len = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
      const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
      len += Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    }
    return this.path(d, len, o);
  }
  /** Gentle bowed curve between two points (for loop arrows). */
  bow(x1: number, y1: number, x2: number, y2: number, bend: number, o: StrokeOpts & { head?: boolean } = {}) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    const cx = mx - (dy / L) * bend, cy = my + (dx / L) * bend;
    const d = `M${f(x1)} ${f(y1)} Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)}`;
    this.path(d, L * 1.1, o);
    if (o.head !== false) {
      const ang = Math.atan2(y2 - cy, x2 - cx);
      this.head(x2, y2, ang, o);
    }
    return this;
  }
  private head(x: number, y: number, ang: number, o: StrokeOpts) {
    const s = 11, sp = 0.5;
    const a: Pt = [x - Math.cos(ang - sp) * s, y - Math.sin(ang - sp) * s], b: Pt = [x - Math.cos(ang + sp) * s, y - Math.sin(ang + sp) * s];
    const d = `M${f(a[0])} ${f(a[1])} L${f(x)} ${f(y)} L${f(b[0])} ${f(b[1])}`;
    const keep = this.t; this.path(d, 24, { ...o, w: o.w, fast: true }); this.t = Math.max(keep, this.t - 0.05);
  }
  arrow(x1: number, y1: number, x2: number, y2: number, o: StrokeOpts = {}) {
    this.line(x1, y1, x2, y2, o);
    this.head(x2, y2, Math.atan2(y2 - y1, x2 - x1), o);
    return this;
  }
  /** Filled dot that pops in. */
  dot(x: number, y: number, r = 5, c = INK) {
    this.out.push(`<circle class="pop" cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${c}" style="--t:${tok(this.gid, this.t)}s"/>`);
    this.ends[this.gid] = Math.max(this.ends[this.gid], this.t + 0.5);
    this.t += 0.08;
    return this;
  }
  text(x: number, y: number, s: string, o: TextOpts = {}) {
    if (o.pause) this.t += o.pause;
    const fam = o.sans ? "var(--sans)" : "var(--serif)";
    const rot = o.rotate ? ` transform="rotate(${o.rotate} ${f(x)} ${f(y)})"` : '';
    const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    this.out.push(`<text class="tx" x="${f(x)}" y="${f(y)}" text-anchor="${o.anchor ?? 'start'}" font-size="${o.size ?? 18}" fill="${o.c ?? INK}" font-family="${fam}"${o.italic ? ' font-style="italic"' : ''}${rot} style="--t:${tok(this.gid, this.t)}s">${esc}</text>`);
    this.ends[this.gid] = Math.max(this.ends[this.gid], this.t + 0.5);
    this.t += 0.18;
    return this;
  }
  /** Start a new panel: it gets its own clock and is drawn when it scrolls into view. */
  group() {
    if (this.open) this.out.push('</g>');
    this.groups++;
    this.gid++;
    this.ends[this.gid] = 0;
    this.t = 0.15;
    this.out.push(`<g class="sk-g" data-g="${this.gid}">`);
    this.open = true;
    return this;
  }
  wait(s: number) { this.t += s; return this; }
  now() { return this.t; }
  svg(label: string) {
    if (this.open) { this.out.push('</g>'); this.open = false; }
    const cap = this.groups > 1 ? PANEL_CAP : DRAW_CAP;
    const scale = this.ends.map((e) => (e > cap ? cap / e : 1));
    const body = this.out.join('').replace(/\u0001(\d+):([\d.]+)\u0002/g, (_m, g, v) => f2(Number(v) * scale[Number(g)]));
    return `<svg class="sk-svg" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${label.replace(/"/g, '&quot;')}" xmlns="http://www.w3.org/2000/svg"><defs><filter id="chalk-rough" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6"/></filter></defs><g filter="url(#chalk-rough)">${body}</g></svg>`;
  }
}

/* ---------------- runtime (browser only) ---------------- */

let io: IntersectionObserver | null = null;
let swapHooked = false;

function reduced() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }

/** A figure with panels draws each `.sk-g` as it enters view; otherwise the figure itself is the unit. */
const units = (fig: Element): Element[] => { const g = [...fig.querySelectorAll('.sk-g')]; return g.length ? g : [fig]; };
const reveal = (fig: Element) => { fig.classList.add('drawn'); fig.querySelectorAll('.sk-g').forEach((g) => g.classList.add('drawn')); };

export function replay(fig: Element) {
  fig.classList.remove('drawn');
  fig.querySelectorAll('.sk-g').forEach((g) => g.classList.remove('drawn'));
  void (fig as HTMLElement).offsetWidth;
  requestAnimationFrame(() => units(fig).forEach((u) => u.classList.add('drawn')));
}

/** Mark figures so strokes start hidden, then draw each when it scrolls into view. */
export function armSketches(root: ParentNode = document) {
  const figs = root.querySelectorAll<HTMLElement>('figure.sk:not([data-armed])');
  if (!figs.length) return;
  if (reduced()) { figs.forEach((f) => { f.dataset.armed = '1'; reveal(f); f.classList.add('static'); }); return; }
  if (!swapHooked) {
    swapHooked = true;
    // The observer holds every figure it watches; drop it before the old page is replaced and make a fresh one on the next page.
    document.addEventListener('astro:before-swap', () => { io?.disconnect(); io = null; });
  }
  io ??= new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('drawn'); io?.unobserve(e.target); }
  }, { threshold: 0.35 });
  figs.forEach((fig) => {
    fig.dataset.armed = '1';
    fig.classList.add('armed');
    units(fig).forEach((u) => io!.observe(u));
  });
}

/** Replace `<!-- sketch: name -->` comments inside a container with pre-rendered templates. */
export function injectSketches(container: Element, skip: Set<string> = new Set()) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_COMMENT);
  const found: Comment[] = [];
  while (walker.nextNode()) found.push(walker.currentNode as Comment);
  const used = new Set<string>();
  for (const c of found) {
    const m = /^\s*sketch:\s*([\w-]+)\s*$/.exec(c.data);
    if (!m) continue;
    const name = m[1];
    if (skip.has(name) || used.has(name)) { c.remove(); continue; }
    const tpl = document.querySelector<HTMLTemplateElement>(`template[data-sketch-name="${name}"]`);
    if (!tpl) { c.remove(); continue; }
    used.add(name);
    const node = tpl.content.firstElementChild!.cloneNode(true) as HTMLElement;
    // keep a figure out of an inline paragraph: put it after the paragraph that held the comment
    const host = c.parentElement && c.parentElement !== container && c.parentElement.tagName === 'P' ? c.parentElement : null;
    if (host) host.after(node); else c.replaceWith(node);
    if (host && !host.textContent!.trim()) host.remove();
    if (host) c.remove();
  }
  return used;
}

function openLightbox(fig: HTMLElement) {
  let dlg = document.getElementById('sk-lightbox') as HTMLDialogElement | null;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'sk-lightbox';
    dlg.setAttribute('aria-label', 'Sketch, enlarged');
    dlg.innerHTML = '<button type="button" class="sk-close" aria-label="Close">Close ✕</button><div class="sk-stage"></div><p class="sk-hint">Click anywhere or press Esc to close</p>';
    dlg.addEventListener('click', () => dlg!.close());
    document.body.appendChild(dlg);
  }
  const stage = dlg.querySelector('.sk-stage')!;
  const clone = fig.cloneNode(true) as HTMLElement;
  clone.removeAttribute('data-armed'); clone.classList.remove('drawn', 'zoomable'); clone.classList.add('armed', 'in-box');
  clone.querySelector('.sk-zoom')?.remove();
  stage.replaceChildren(clone);
  if (!dlg.open) dlg.showModal();
  if (reduced()) reveal(clone); else setTimeout(() => reveal(clone), 60);
}

export function wireZoom(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('figure.sk:not([data-zoom]):not(.in-box)').forEach((fig) => {
    fig.dataset.zoom = '1';
    fig.classList.add('zoomable');
    fig.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('a')) return;
      openLightbox(fig);
    });
    const btn = fig.querySelector<HTMLButtonElement>('.sk-zoom');
    btn?.addEventListener('click', (e) => { e.stopPropagation(); openLightbox(fig); });
  });
}
