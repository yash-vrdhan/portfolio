// 3D layout: PCA (power iteration with deflation) of node summary vectors, scaled to a
// radius of about 4, then a small repulsion pass so points do not sit on top of each other.

function prng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** vecs: Float32Array[] (all the same length). Returns [x,y,z][] */
export function pca3(vecs) {
  const n = vecs.length, d = vecs[0]?.length ?? 0;
  if (!n) return [];
  const mean = new Float64Array(d);
  for (const v of vecs) for (let j = 0; j < d; j++) mean[j] += v[j] / n;
  const X = vecs.map((v) => Float64Array.from(v, (x, j) => x - mean[j]));
  const comps = [];
  const rnd = prng(12345);
  for (let c = 0; c < 3; c++) {
    let w = Float64Array.from({ length: d }, () => rnd() - 0.5);
    for (let it = 0; it < 80; it++) {
      const next = new Float64Array(d);
      for (const row of X) {
        let dot = 0;
        for (let j = 0; j < d; j++) dot += row[j] * w[j];
        for (let j = 0; j < d; j++) next[j] += dot * row[j];
      }
      let nm = 0;
      for (let j = 0; j < d; j++) nm += next[j] * next[j];
      nm = Math.sqrt(nm);
      if (nm < 1e-12) break;
      for (let j = 0; j < d; j++) next[j] /= nm;
      w = next;
    }
    // deflate
    for (const row of X) {
      let dot = 0;
      for (let j = 0; j < d; j++) dot += row[j] * w[j];
      for (let j = 0; j < d; j++) row[j] -= dot * w[j];
    }
    comps.push(w);
  }
  const pts = vecs.map((v) => comps.map((w) => {
    let s = 0;
    for (let j = 0; j < d; j++) s += (v[j] - mean[j]) * w[j];
    return s;
  }));
  // stable sign: largest-magnitude coordinate of each axis is positive
  for (let a = 0; a < 3; a++) {
    let big = 0;
    for (const p of pts) if (Math.abs(p[a]) > Math.abs(big)) big = p[a];
    if (big < 0) for (const p of pts) p[a] = -p[a];
  }
  return pts;
}

export function scaleToRadius(pts, radius = 4) {
  let max = 0;
  for (const p of pts) max = Math.max(max, Math.hypot(p[0], p[1], p[2]));
  const k = max > 1e-9 ? radius / max : 1;
  return pts.map((p) => p.map((x) => x * k));
}

/** Push apart any pair closer than minDist. `fixed[i]` points do not move. Deterministic. */
export function spread(pts, minDist, fixed = [], iters = 300) {
  const rnd = prng(777);
  for (let it = 0; it < iters; it++) {
    let moved = false;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        let dx = pts[j][0] - pts[i][0], dy = pts[j][1] - pts[i][1], dz = pts[j][2] - pts[i][2];
        let dist = Math.hypot(dx, dy, dz);
        if (dist >= minDist) continue;
        if (dist < 1e-6) { dx = rnd() - 0.5; dy = rnd() - 0.5; dz = rnd() - 0.5; dist = Math.hypot(dx, dy, dz); }
        const push = (minDist - dist) / 2 + 1e-3;
        const ux = dx / dist, uy = dy / dist, uz = dz / dist;
        const fi = fixed[i], fj = fixed[j];
        const wi = fi ? 0 : fj ? 1 : 0.5, wj = fj ? 0 : fi ? 1 : 0.5;
        pts[i][0] -= ux * push * 2 * wi; pts[i][1] -= uy * push * 2 * wi; pts[i][2] -= uz * push * 2 * wi;
        pts[j][0] += ux * push * 2 * wj; pts[j][1] += uy * push * 2 * wj; pts[j][2] += uz * push * 2 * wj;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return pts;
}

export function jitter(id, amount) {
  const r = prng(hashSeed(id));
  return [(r() - 0.5) * 2 * amount, (r() - 0.5) * 2 * amount, (r() - 0.5) * 2 * amount];
}
