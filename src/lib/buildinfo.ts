import { readFileSync, existsSync } from 'node:fs';

export type BuildMeta = { chunks: number; nodes: number; edges: number; bytes: number; seconds: number; commit: string; model: string; builtAt: string; embedder: 'minilm' | 'hash' };

/** Reads public/index/meta.json written by scripts/build-index.mjs, if the index was built. */
export function buildMeta(): BuildMeta | null {
  const p = 'public/index/meta.json';
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
}
