#!/usr/bin/env node
// Builds the retrieval index into public/index/ :
//   chunks.json   [{i,node,heading,url,text}]
//   vectors.bin   Float32 LE, chunks x 384
//   graph.json    {nodes, edges}
//   layout.json   {id:[x,y,z]}
//   meta.json     build stats
//   suggested.json  the suggested questions with static answers
// Usage: node scripts/build-index.mjs [--embedder minilm|hash]
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, relative, extname, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import GithubSlugger from 'github-slugger';
import YAML from 'yaml';
import { chunkText } from './lib/chunker.js';
import { hashEmbed, HASH_DIM } from './lib/hash-embed.js';
import { pca3, scaleToRadius, spread, jitter } from './lib/layout.js';
import { SUGGESTED } from './lib/suggested.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const OUT = join(ROOT, 'public', 'index');
const CACHE_DIR = join(ROOT, '.cache');
const CACHE_FILE = join(CACHE_DIR, 'embeddings.json');
const MODEL = 'Xenova/all-MiniLM-L6-v2';
const DIM = 384;
const t0 = Date.now();

const RELATIONS = new Set(['uses', 'built', 'built-at', 'worked-at', 'studied-at', 'learned', 'led-to', 'written-up-in',
  'inspired-by', 'part-of', 'competed-in', 'deployed-on', 'implements', 'written-in', 'teaches', 'made-with']);
const COLLECTIONS = ['projects', 'roles', 'writing', 'sidequests'];
// same rules as src/lib/site.ts nodeUrl
const nodeUrl = (c, id) => ({ projects: `/projects/${id}/`, writing: `/writing/${id}/`, sidequests: `/side-quests/${id}/`, roles: `/story/#${id}` })[c] ?? '/';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const lenient = argv.includes('--lenient'); // local only: drop dangling edges and unknown suggested ids with a warning
const wanted = flag('--embedder') ?? process.env.EMBEDDER ?? 'minilm';

const fail = (msgs) => { console.error('\nindex build failed:\n' + [].concat(msgs).map((m) => '  - ' + m).join('\n') + '\n'); process.exit(1); };
const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d) : undefined);

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : /\.(md|mdx)$/.test(e.name) ? [p] : [];
  });
}

const plain = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/<[^>]+>/g, '').replace(/[*_`]+/g, '').replace(/\s+$/gm, '').trim();

/** Split a markdown body into sections by heading, tracking the heading path. Fenced code is left alone. */
function sections(body) {
  const slugger = new GithubSlugger();
  const out = [];
  const stack = [];
  let cur = { path: [], anchor: '', lines: [] };
  let fence = false;
  const push = () => { if (cur.lines.join('').trim()) out.push(cur); };
  for (const line of body.replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) {
      push();
      const level = m[1].length;
      const text = plain(m[2]);
      stack.length = Math.min(stack.length, level - 1);
      stack[level - 1] = text;
      cur = { path: stack.filter(Boolean), anchor: slugger.slug(text), lines: [line] };
    } else cur.lines.push(line);
  }
  push();
  return out;
}

// ---------- read content ----------
const errors = [];
const nodes = [];
for (const collection of COLLECTIONS) {
  const base = join(ROOT, 'content', collection);
  for (const file of walk(base).sort()) {
    const parsed = matter(readFileSync(file, 'utf8'));
    const d = parsed.data;
    const rel = relative(base, file).split(sep).join('/').replace(/\.(md|mdx)$/, '');
    // Astro's glob loader slugifies each path segment the same way
    const id = rel.split('/').map((s) => new GithubSlugger().slug(s)).join('/');
    if (d.draft) continue;
    for (const k of ['title', 'summary', 'cluster', 'date']) if (!d[k]) errors.push(`${relative(ROOT, file)}: missing "${k}"`);
    nodes.push({
      id, collection, file: relative(ROOT, file), title: d.title, summary: String(d.summary ?? '').trim(), cluster: d.cluster,
      url: nodeUrl(collection, id), date: iso(d.date), tags: d.tags ?? [], priority: d.chat?.priority ?? 'normal',
      edges: d.edges ?? [], facts: d.facts ?? [], body: ext(file) === '.mdx' ? stripMdx(parsed.content) : parsed.content,
    });
  }
}
function ext(f) { return extname(f); }
function stripMdx(s) { return s.replace(/^\s*(import|export)\s.+$/gm, ''); }

const nodeIdSet = new Set(nodes.map((n) => n.id));
const entities = (existsSync(join(ROOT, 'content', 'entities.yaml')) ? YAML.parse(readFileSync(join(ROOT, 'content', 'entities.yaml'), 'utf8')) ?? [] : [])
  .filter((e) => {
    if (!nodeIdSet.has(e.id)) return true;
    console.warn(`warning: entity "${e.id}" has the same id as a node; the node wins and the entity is dropped`);
    return false;
  });

// ---------- validate ----------
const nodeIds = new Set(nodes.map((n) => n.id));
const entityIds = new Set(entities.map((e) => e.id));
const seen = new Set();
for (const n of nodes) { if (seen.has(n.id)) errors.push(`duplicate node id "${n.id}" (${n.file})`); seen.add(n.id); }
const edges = [];
for (const n of nodes) {
  for (const e of n.edges) {
    if (!RELATIONS.has(e.rel)) errors.push(`${n.file}: unknown relation "${e.rel}" (allowed: ${[...RELATIONS].join(', ')})`);
    else if (!nodeIds.has(e.to) && !entityIds.has(e.to)) (lenient ? console.warn : errors.push.bind(errors))(`${n.file}: edge "${e.rel}" points at "${e.to}", which is neither a node id nor an entity id`);
    if (RELATIONS.has(e.rel) && (nodeIds.has(e.to) || entityIds.has(e.to))) edges.push({ from: n.id, rel: e.rel, to: e.to, ...(e.date ? { date: iso(e.date) } : {}) });
  }
}
const suggested = SUGGESTED.map((s) => {
  const missing = s.nodes.filter((id) => !nodeIds.has(id));
  if (missing.length) (lenient ? console.warn : errors.push.bind(errors))(`suggested question "${s.q}" cites unknown node(s): ${missing.join(', ')}`);
  return { q: s.q, answer: s.a, nodes: s.nodes.filter((id) => nodeIds.has(id)) };
});
if (errors.length) fail(errors);

// ---------- chunks ----------
const chunks = []; // {node, heading, url, text, embedText}
for (const n of nodes) {
  const add = (heading, anchor, text) => chunks.push({ node: n.id, heading, url: n.url + (anchor && n.collection !== 'roles' ? `#${anchor}` : ''), text, embedText: `${n.title}${heading ? ' > ' + heading : ''}\n${text}` });
  add('Summary', '', `${n.title}. ${n.summary}`);
  for (const f of n.facts) add('Facts', '', `${n.title}: ${f}`);
  for (const sec of sections(n.body)) {
    const text = plain(sec.lines.join('\n')).replace(/^#{1,6}\s+/gm, '');
    if (text.length < 30) continue;
    for (const c of chunkText(sec.lines.join('\n'), n.id, { target: 500, overlap: 60 })) {
      const t = plain(c.text).replace(/^#{1,6}\s+/gm, '');
      if (t.length >= 30) add(sec.path.join(' > '), sec.anchor, t);
    }
  }
}

// ---------- embeddings ----------
mkdirSync(CACHE_DIR, { recursive: true });
let cache = {};
try { cache = JSON.parse(readFileSync(CACHE_FILE, 'utf8')); } catch { /* cold cache */ }
const sha = (s) => createHash('sha256').update(s).digest('hex');
const hashed = new Map();

let embedder = wanted === 'hash' ? 'hash' : 'minilm';
let embedBatch = null;
async function loadModel() {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = join(CACHE_DIR, 'hf');
  const ex = await pipeline('feature-extraction', MODEL, { dtype: 'q8' }); // same quantised weights the browser loads (about 23 MB)
  return async (texts) => {
    const out = await ex(texts, { pooling: 'mean', normalize: true });
    return texts.map((_, j) => Float32Array.from(out.data.slice(j * DIM, (j + 1) * DIM)));
  };
}

const vectors = new Float32Array(chunks.length * DIM);
const sumVec = new Map();
async function embedAll(texts) {
  // returns Float32Array[] aligned with texts
  const res = new Array(texts.length);
  if (embedder === 'hash') { texts.forEach((t, i) => { res[i] = hashEmbed(t); }); return res; }
  const todo = [];
  texts.forEach((t, i) => {
    const hit = cache[sha(t)];
    if (hit) res[i] = Float32Array.from(hit); else todo.push(i);
  });
  if (todo.length) {
    embedBatch ??= await loadModel();
    for (let b = 0; b < todo.length; b += 16) {
      const idx = todo.slice(b, b + 16);
      const out = await embedBatch(idx.map((i) => texts[i]));
      idx.forEach((i, j) => { res[i] = out[j]; cache[sha(texts[i])] = Array.from(out[j], (x) => Math.round(x * 1e6) / 1e6); });
    }
  }
  return res;
}

let vecs;
try {
  vecs = await embedAll(chunks.map((c) => c.embedText));
} catch (err) {
  console.warn('\n' + '!'.repeat(72));
  console.warn(`WARNING: could not load ${MODEL} (${err?.message ?? err}).`);
  console.warn('WARNING: falling back to the hashed bag-of-words embedder. Retrieval will match words, not meaning.');
  console.warn('WARNING: do not publish this index; CI must reach huggingface.co.');
  console.warn('!'.repeat(72) + '\n');
  embedder = 'hash';
  vecs = await embedAll(chunks.map((c) => c.embedText));
}
vecs.forEach((v, i) => vectors.set(v, i * DIM));
if (embedder === 'minilm') writeFileSync(CACHE_FILE, JSON.stringify(cache));
if (HASH_DIM !== DIM) throw new Error('dimension mismatch');

// ---------- layout ----------
const summaryIdx = new Map();
chunks.forEach((c, i) => { if (c.heading === 'Summary' && !summaryIdx.has(c.node)) summaryIdx.set(c.node, i); });
const nodeVecs = nodes.map((n) => vecs[summaryIdx.get(n.id)]);
let pts = scaleToRadius(pca3(nodeVecs), 4);
// keep every cluster a bit apart: gentle pull of each point away from the global centre of other clusters is skipped;
// plain repulsion is enough at this size
spread(pts, 0.6);
const layout = {};
nodes.forEach((n, i) => { layout[n.id] = pts[i].map((x) => +x.toFixed(4)); });
for (const e of entities) {
  const nb = edges.flatMap((x) => (x.to === e.id ? [x.from] : x.from === e.id ? [x.to] : [])).filter((id) => layout[id]);
  const c = nb.length ? [0, 1, 2].map((a) => nb.reduce((s, id) => s + layout[id][a], 0) / nb.length) : [0, 0, 0];
  const j = jitter(e.id, 0.35);
  layout[e.id] = c.map((x, a) => x + j[a]);
}
{
  const ids = Object.keys(layout);
  const p = ids.map((id) => layout[id].slice());
  spread(p, 0.35, ids.map((id) => nodeIds.has(id)), 150);
  ids.forEach((id, i) => { layout[id] = p[i].map((x) => +x.toFixed(4)); });
}

// ---------- graph ----------
const graph = {
  nodes: [
    ...nodes.map((n) => ({ id: n.id, collection: n.collection, kind: 'node', title: n.title, summary: n.summary, cluster: n.cluster, url: n.url, date: n.date, tags: n.tags, priority: n.priority })),
    ...entities.map((e) => ({ id: e.id, collection: 'entities', kind: 'entity', title: e.name, summary: '', cluster: null, url: null, date: null, tags: [e.kind], priority: 'normal' })),
  ],
  edges,
};

// ---------- write ----------
mkdirSync(OUT, { recursive: true });
const files = {
  'chunks.json': JSON.stringify(chunks.map((c, i) => ({ i, node: c.node, heading: c.heading, url: c.url, text: c.text }))),
  'graph.json': JSON.stringify(graph),
  'layout.json': JSON.stringify(layout),
  'suggested.json': JSON.stringify(suggested, null, 1),
};
for (const [f, s] of Object.entries(files)) writeFileSync(join(OUT, f), s);
writeFileSync(join(OUT, 'vectors.bin'), Buffer.from(vectors.buffer));
let commit = process.env.GITHUB_SHA ?? '';
if (!commit) { try { commit = execSync('git rev-parse HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a git checkout */ } }
const bytes = ['chunks.json', 'graph.json', 'layout.json', 'suggested.json', 'vectors.bin'].reduce((s, f) => s + statSync(join(OUT, f)).size, 0);
const meta = {
  chunks: chunks.length, nodes: nodes.length, edges: edges.length, bytes,
  seconds: +((Date.now() - t0) / 1000).toFixed(2), commit,
  model: embedder === 'minilm' ? MODEL : 'hash-bow-384', builtAt: new Date().toISOString(), embedder,
};
writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 1));

console.log(`index built: ${meta.chunks} chunks, ${meta.nodes} nodes (+${entities.length} entities), ${meta.edges} edges`);
console.log(`  embedder ${meta.embedder} (${meta.model}), ${(bytes / 1024).toFixed(0)} KB in public/index, ${meta.seconds}s`);
if (embedder === 'hash') console.log('  NOTE: hash embedder, offline development only');
