// Browser retrieval over public/index/*. Vectors go into an HNSW index in Lattice (WebAssembly);
// if the wasm cannot load, a plain JS cosine scan over the same vectors takes over.
import { Embedder } from './embedder';
import { hashEmbed, terms } from '../../../scripts/lib/hash-embed.js';
import type { Mode, Vec3 } from './events';

const DIM = 384;
const K = 8;

export interface Chunk { i: number; node: string; heading: string; url: string; text: string }
export interface GNode { id: string; collection: string; kind: 'node' | 'entity'; title: string; summary: string; cluster: string | null; url: string | null; date: string | null; tags: string[]; priority: 'high' | 'normal' | 'low' }
export interface GEdge { from: string; rel: string; to: string; date?: string }
export interface Meta { chunks: number; nodes: number; edges: number; bytes: number; seconds: number; commit: string; model: string; builtAt: string; embedder: 'minilm' | 'hash' }
export interface ChunkHit { chunk: Chunk; score: number }
export interface NodeHit { id: string; score: number; best: ChunkHit; count: number }
export interface WalkEdge { from: string; rel: string; to: string; hop: number }
export interface Result {
  mode: Mode;
  query: string;
  space: 'model' | 'hash';
  backend: 'lattice-hnsw' | 'js-cosine';
  chunkHits: ChunkHit[];
  nodeHits: NodeHit[];
  edges: WalkEdge[];
  mapHits: { id: string; score: number }[];
  /** chunk ids to send to the answer endpoint (max 8) */
  chunkIds: number[];
  queryPoint: Vec3;
  /** false when nothing scored above the threshold: the panel then says it could not find the answer */
  enough: boolean;
}

interface Space { search(q: Float32Array, k: number): { i: number; score: number }[]; backend: 'lattice-hnsw' | 'js-cosine' }
interface Data {
  chunks: Chunk[]; graph: { nodes: GNode[]; edges: GEdge[] }; layout: Record<string, Vec3>; meta: Meta;
  byId: Map<string, GNode>; adj: Map<string, { e: GEdge; other: string }[]>; summaryChunk: Map<string, number>;
  vecs: Float32Array;
}

// thresholds on the best chunk's cosine similarity
const MIN_SCORE = { model: 0.3, hash: 0.15 };

const url = (p: string) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}${p}`;

async function jget<T>(p: string): Promise<T> {
  const r = await fetch(url(p));
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
}

let latticePromise: Promise<any> | null = null;
function loadLattice() {
  latticePromise ??= (async () => {
    // Files in public/ are not part of the module graph. In dev Vite rewrites any dynamic import() it can see
    // (adding ?import, which 500s for public files), so the import is built at runtime where Vite can't touch it.
    const importUrl = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
    const mod = await importUrl(new URL(url('/lattice/lattice-api.js'), location.href).href);
    return mod.Lattice.load();
  })();
  return latticePromise;
}

async function makeSpace(vecs: Float32Array): Promise<Space> {
  const n = vecs.length / DIM;
  try {
    const lattice = await loadLattice();
    const index = lattice.createIndex({ dim: DIM, metric: 'cosine', index: 'hnsw', M: 16, efConstruction: 200, seed: 42 });
    index.addBatch(Array.from({ length: n }, (_, i) => String(i)), vecs);
    return {
      backend: 'lattice-hnsw',
      search: (q, k) => index.search(q, k, { efSearch: 64 }).map((h: { id: string; score: number }) => ({ i: Number(h.id), score: h.score })),
    };
  } catch (err) {
    console.warn('Lattice wasm unavailable, using plain JS cosine search:', err);
    return {
      backend: 'js-cosine',
      search: (q, k) => {
        const top: { i: number; score: number }[] = [];
        for (let i = 0; i < n; i++) {
          let s = 0;
          const o = i * DIM;
          for (let j = 0; j < DIM; j++) s += vecs[o + j] * q[j];
          if (top.length < k || s > top[top.length - 1].score) {
            top.push({ i, score: s });
            top.sort((a, b) => b.score - a.score);
            if (top.length > k) top.pop();
          }
        }
        return top;
      },
    };
  }
}

const words = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
const SIDE_WORDS = ['side', 'quest', 'quests', 'hobby', 'hobbies', 'anime', 'music', 'lofi', 'fun', 'outside', 'free', 'naruto', 'titan', 'attack', 'rabbit'];

export class Retrieval {
  readonly embedder = new Embedder();
  private data: Promise<Data> | null = null;
  private spaces: { model?: Promise<Space>; hash?: Promise<Space> } = {};
  meta: Meta | null = null;
  private loaded: Data | null = null;

  /** Graph node or entity by id, once the index has loaded. */
  info(id: string): GNode | undefined { return this.loaded?.byId.get(id); }
  chunk(i: number): Chunk | undefined { return this.loaded?.chunks[i]; }

  load(): Promise<Data> {
    this.data ??= (async () => {
      const [chunks, graph, layout, meta, vecBuf] = await Promise.all([
        jget<Chunk[]>('/index/chunks.json'), jget<Data['graph']>('/index/graph.json'), jget<Record<string, Vec3>>('/index/layout.json'),
        jget<Meta>('/index/meta.json'), fetch(url('/index/vectors.bin')).then((r) => { if (!r.ok) throw new Error('vectors.bin'); return r.arrayBuffer(); }),
      ]);
      this.meta = meta;
      const vecs = new Float32Array(vecBuf);
      if (vecs.length !== chunks.length * DIM) throw new Error('vectors.bin does not match chunks.json');
      const byId = new Map(graph.nodes.map((n) => [n.id, n]));
      const adj = new Map<string, { e: GEdge; other: string }[]>();
      const link = (a: string, e: GEdge, b: string) => { (adj.get(a) ?? adj.set(a, []).get(a)!).push({ e, other: b }); };
      for (const e of graph.edges) { link(e.from, e, e.to); link(e.to, e, e.from); }
      const summaryChunk = new Map<string, number>();
      for (const c of chunks) if (c.heading === 'Summary' && !summaryChunk.has(c.node)) summaryChunk.set(c.node, c.i);
      return (this.loaded = { chunks, graph, layout, meta, byId, adj, summaryChunk, vecs });
    })();
    return this.data;
  }

  /** The real model vectors only exist when the index was built with the model. */
  private space(kind: 'model' | 'hash', d: Data): Promise<Space> {
    if (kind === 'model') return (this.spaces.model ??= makeSpace(d.vecs));
    return (this.spaces.hash ??= (async () => {
      if (d.meta.embedder === 'hash') return makeSpace(d.vecs);
      const v = new Float32Array(d.chunks.length * DIM); // offline mode: re-embed the chunk text locally
      for (const c of d.chunks) v.set(hashEmbed(`${d.byId.get(c.node)?.title ?? ''}${c.heading ? ' > ' + c.heading : ''}\n${c.text}`), c.i * DIM);
      return makeSpace(v);
    })());
  }

  /** Warm everything: data, wasm index and (when the index needs it) the embedding model. */
  async warm() {
    const d = await this.load();
    if (d.meta.embedder === 'minilm') { void this.space('model', d); await this.embedder.start(); }
    else await this.space('hash', d);
  }

  /** True when answers come from the hashed fallback instead of the real model. */
  async offline(): Promise<boolean> {
    const d = await this.load();
    return d.meta.embedder === 'hash' || this.embedder.state === 'offline';
  }

  /** `searchText` lets a suggested question search with its answer text while `text` stays what the user asked. */
  async query(text: string, mode: Mode, searchText = text): Promise<Result> {
    const d = await this.load();
    let space: 'model' | 'hash' = 'hash';
    let vec: Float32Array;
    if (d.meta.embedder === 'minilm') {
      const r = await this.embedder.embed(searchText);
      vec = r.vec; space = r.space;
    } else vec = hashEmbed(searchText);
    const sp = await this.space(space, d);
    let chunkHits: ChunkHit[] = sp.search(vec, K).map((h) => ({ chunk: d.chunks[h.i], score: h.score }));
    if (space === 'hash') {
      // hashed vectors collide by chance; only trust a hit that really shares a word with the question
      const want = new Set(terms(searchText));
      chunkHits = chunkHits.filter((h) => terms(`${d.byId.get(h.chunk.node)?.title ?? ''} ${h.chunk.text}`).some((t) => want.has(t)));
    }

    // aggregate chunks to nodes; low-priority (side quest) nodes are demoted unless the query is clearly about them
    const q = new Set(words(searchText));
    const sideAsked = SIDE_WORDS.some((w) => q.has(w));
    const per = new Map<string, NodeHit>();
    for (const h of chunkHits) {
      const cur = per.get(h.chunk.node);
      if (!cur) per.set(h.chunk.node, { id: h.chunk.node, score: h.score, best: h, count: 1 });
      else { cur.count++; cur.score = Math.max(cur.score, h.score) + 0.02; }
    }
    for (const n of per.values()) {
      const g = d.byId.get(n.id)!;
      if (g.priority === 'low') {
        const named = words(`${g.title} ${g.tags.join(' ')}`).some((w) => w.length > 3 && q.has(w));
        if (!named && !sideAsked) n.score -= 0.1;
      }
    }
    const nodeHits = [...per.values()].sort((a, b) => b.score - a.score);
    const enough = (chunkHits[0]?.score ?? 0) >= MIN_SCORE[space] && nodeHits.length > 0;

    let edges: WalkEdge[] = [];
    let mapHits = nodeHits.slice(0, 5).map((n) => ({ id: n.id, score: clamp(n.score) }));
    let chunkIds = chunkHits.slice(0, 6).map((h) => h.chunk.i);
    if (mode === 'graph' && enough) {
      const g = this.walk(d, nodeHits.slice(0, 3).map((n) => n.id));
      edges = g.edges;
      const seedScore = new Map(nodeHits.map((n) => [n.id, n.score]));
      const m = new Map<string, number>();
      for (const [id, hop] of g.reached) m.set(id, hop === 0 ? clamp(seedScore.get(id) ?? 0.5) : clamp((seedScore.get(nodeHits[0].id) ?? 0.5) * Math.pow(0.6, hop)));
      mapHits = [...m].map(([id, score]) => ({ id, score }));
      const near = new Set([...g.reached].filter(([, hop]) => hop <= 1).map(([id]) => id));
      chunkIds = [];
      for (const h of chunkHits) if (near.has(h.chunk.node) && chunkIds.length < 5) chunkIds.push(h.chunk.i);
      for (const id of near) {
        const s = d.summaryChunk.get(id);
        if (s !== undefined && !chunkIds.includes(s) && chunkIds.length < 8) chunkIds.push(s);
      }
    }
    return { mode, query: text, space, backend: sp.backend, chunkHits, nodeHits, edges, mapHits: enough ? mapHits : [], chunkIds: enough ? chunkIds : [], queryPoint: enough ? this.point(d, mapHits) : [0, 0, 0], enough };
  }

  /** Seeds, then 1 to 2 hops. Edges are prioritised so the list stays short and readable. */
  private walk(d: Data, seeds: string[]) {
    const reached = new Map<string, number>(seeds.map((s) => [s, 0]));
    const edges: WalkEdge[] = [];
    const seen = new Set<string>();
    const key = (e: GEdge) => `${e.from}|${e.rel}|${e.to}`;
    const isNode = (id: string) => d.byId.get(id)?.kind === 'node';
    const take = (frontier: string[], hop: number, cap: number, perSource: number) => {
      const cand: { e: GEdge; src: string; other: string; w: number }[] = [];
      for (const src of frontier) {
        const list = (d.adj.get(src) ?? []).filter(({ e, other }) => !seen.has(key(e)) && other !== 'me');
        list.sort((a, b) => Number(isNode(b.other)) - Number(isNode(a.other)));
        for (const { e, other } of list.slice(0, perSource)) {
          const bridge = reached.has(other) ? 2 : 0; // an edge that joins two things we already have is the interesting kind
          cand.push({ e, src, other, w: bridge + (isNode(other) ? 1 : 0) });
        }
      }
      cand.sort((a, b) => b.w - a.w);
      for (const c of cand.slice(0, cap)) {
        if (seen.has(key(c.e))) continue;
        seen.add(key(c.e));
        edges.push({ from: c.e.from, rel: c.e.rel, to: c.e.to, hop });
        if (!reached.has(c.other)) reached.set(c.other, hop);
      }
    };
    take(seeds, 1, 14, 6);
    const hop1 = [...reached].filter(([, h]) => h === 1).map(([id]) => id).filter((id) => (d.adj.get(id)?.length ?? 0) <= 10);
    take(hop1, 2, 8, 2);
    return { edges, reached };
  }

  private point(d: Data, hits: { id: string; score: number }[]): Vec3 {
    const top = hits.filter((h) => d.layout[h.id]).slice(0, 3);
    if (!top.length) return [0, 0, 0];
    const w = top.reduce((s, h) => s + h.score, 0) || 1;
    const p: Vec3 = [0, 0, 0];
    for (const h of top) for (let a = 0; a < 3; a++) p[a] += (d.layout[h.id][a] * h.score) / w;
    return [p[0] + 0.3, p[1] + 0.35, p[2] - 0.25];
  }
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
