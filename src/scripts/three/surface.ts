/** The loss surface shared by the story scenes and the background sheet. Domain x,z in [-4,4]. */
export const DOMAIN = 4;

export function loss(x: number, z: number): number {
  const bowl = 0.1 * ((x - 1) ** 2 + 1.4 * (z + 1.2) ** 2);
  const ripple = 0.32 * Math.sin(1.6 * x + 0.4) * Math.cos(1.3 * z - 0.3) * Math.exp(-0.07 * (x * x + z * z));
  const ridge = 0.55 * Math.exp(-((x + 0.2) ** 2 + (z - 0.3) ** 2) / 1.8);
  return bowl + ripple + ridge + 0.55;
}

export function grad(x: number, z: number): [number, number] {
  const h = 1e-3;
  return [(loss(x + h, z) - loss(x - h, z)) / (2 * h), (loss(x, z + h) - loss(x, z - h)) / (2 * h)];
}

/** `s` is the (fractional) gradient step a resampled point corresponds to. */
export interface PathPoint { x: number; z: number; l: number; s?: number }

/** Momentum gradient descent from a high-loss start; returns the visited points. */
export function descentPath(steps = 260, lr = 0.05, beta = 0.9): PathPoint[] {
  let x = -3.3, z = 2.9, vx = 0, vz = 0;
  const pts: PathPoint[] = [{ x, z, l: loss(x, z) }];
  for (let i = 0; i < steps; i++) {
    const [gx, gz] = grad(x, z);
    vx = beta * vx - lr * gx;
    vz = beta * vz - lr * gz;
    x = Math.max(-DOMAIN + 0.1, Math.min(DOMAIN - 0.1, x + vx));
    z = Math.max(-DOMAIN + 0.1, Math.min(DOMAIN - 0.1, z + vz));
    pts.push({ x, z, l: loss(x, z) });
  }
  return pts;
}

/** Resample a path to roughly equal arc length (in x,z) so a ball moves at an even speed. */
export function resample(pts: PathPoint[], n: number): PathPoint[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const total = cum[cum.length - 1];
  const out: PathPoint[] = [];
  let j = 1;
  for (let i = 0; i < n; i++) {
    const d = (i / (n - 1)) * total;
    while (j < cum.length - 1 && cum[j] < d) j++;
    const span = cum[j] - cum[j - 1] || 1;
    const f = (d - cum[j - 1]) / span;
    const x = pts[j - 1].x + (pts[j].x - pts[j - 1].x) * f;
    const z = pts[j - 1].z + (pts[j].z - pts[j - 1].z) * f;
    out.push({ x, z, l: loss(x, z), s: j - 1 + f });
  }
  return out;
}

export const DEFAULT_LR = 0.05;
export interface Descent { raw: PathPoint[]; path: PathPoint[] }

/** Runs the momentum descent for a learning rate and trims the tail once the loss has settled. */
export function simulate(lr = DEFAULT_LR): Descent {
  const all = descentPath(400, lr);
  const settled = all[all.length - 1].l;
  let end = all.length - 1;
  while (end > 20 && Math.abs(all[end].l - settled) < 0.02) end--;
  end = Math.min(all.length - 1, end + 10);
  const raw = all.slice(0, end + 1);
  return { raw, path: resample(raw, 240) };
}

let cached: PathPoint[] | null = null;
export function getPath(): PathPoint[] {
  return (cached ??= simulate().path);
}
