import * as THREE from 'three';

export const COLORS = {
  bg: 0x16181d,
  board: 0x1b1e24,
  chalk: 0xece9e1,
  blue: 0x58c4dd,
  teal: 0x5cd0b3,
  red: 0xfc6255,
  yel: 0xf7d96f,
  org: 0xff9f43,
  grn: 0x83c167,
};

export const CLUSTER_HEX: Record<string, number> = {
  agents: 0x58c4dd,
  graphs: 0x5cd0b3,
  systems: 0xfc6255,
  sidequests: 0xff9f43,
  writing: 0xe8e3d6,
};

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isSmallScreen = () => typeof matchMedia === 'function' && matchMedia('(max-width: 760px)').matches;

let webglCache: boolean | null = null;
export function hasWebGL(): boolean {
  if (webglCache !== null) return webglCache;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null;
    webglCache = !!(window.WebGLRenderingContext && gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglCache = false;
  }
  return webglCache;
}

/**
 * Runs `init` on every Astro page load and its returned cleanup on before-swap.
 * `init` should return null when its markup is not on the page.
 */
export function mountOnPages(init: () => (() => void) | null | undefined) {
  let cleanup: (() => void) | null = null;
  const run = () => {
    if (cleanup) return;
    try {
      cleanup = init() || null;
    } catch (err) {
      console.warn('[three] init failed', err);
    }
  };
  const stop = () => {
    if (cleanup) {
      try { cleanup(); } catch { /* ignore */ }
      cleanup = null;
    }
  };
  document.addEventListener('astro:page-load', run);
  document.addEventListener('astro:before-swap', stop);
  if (document.readyState !== 'loading') run();
  else document.addEventListener('DOMContentLoaded', run, { once: true });
}

export function makeRenderer(canvas: HTMLCanvasElement, opts: { antialias?: boolean; alpha?: boolean } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: opts.antialias ?? true,
    alpha: opts.alpha ?? true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

export function disposeScene(root: THREE.Object3D) {
  root.traverse((o: any) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if ((v as any)?.isTexture) (v as THREE.Texture).dispose();
      m.dispose();
    }
  });
}

export function disposeRenderer(r: THREE.WebGLRenderer) {
  r.setAnimationLoop(null);
  r.dispose();
  r.forceContextLoss();
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const damp = (cur: number, target: number, lambda: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-lambda * dt));

/** Seeded PRNG so point layouts are stable between visits. */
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

export function emit<T>(name: string, detail: T) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}
