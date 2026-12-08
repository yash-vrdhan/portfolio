// Deterministic hashed bag-of-words embedder, 384-d, L2-normalised. Pure ES module shared by
// scripts/build-index.mjs and the browser. It is the offline fallback only: it matches words,
// not meaning, so the real model (Xenova/all-MiniLM-L6-v2) is used whenever it can be loaded.

export const HASH_DIM = 384;

const STOP = new Set(('a an and are as at be but by can do does for from has have he her his how i if in into is it its of on or ' +
  'our she so that the their them then there these they this to was we were what when where which who why will with you your').split(' '));

function stem(w) {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

function fnv(str, seed) {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Content words, lower-cased and crudely stemmed. */
export function terms(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => !STOP.has(w)).map(stem);
}

export function hashEmbed(text) {
  const v = new Float32Array(HASH_DIM);
  const words = terms(text);
  const tf = new Map();
  const bump = (t, wgt) => tf.set(t, (tf.get(t) || 0) + wgt);
  for (let i = 0; i < words.length; i++) {
    bump(words[i], 1);
    if (i + 1 < words.length) bump(words[i] + '_' + words[i + 1], 0.5);
  }
  for (const [t, c] of tf) {
    const w = 1 + Math.log(c);
    const h = fnv(t, 0);
    v[h % HASH_DIM] += (fnv(t, 7) & 1 ? 1 : -1) * w;
  }
  let n = 0;
  for (let i = 0; i < HASH_DIM; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1;
  for (let i = 0; i < HASH_DIM; i++) v[i] /= n;
  return v;
}
