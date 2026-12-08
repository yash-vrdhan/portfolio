import { getCollection, type CollectionEntry } from 'astro:content';
import { nodeUrl } from './site';

export type Coll = 'projects' | 'roles' | 'writing' | 'sidequests';
export interface NodeRef { collection: Coll; id: string; title: string; summary: string; date: Date; cluster: string; url: string }

const COLLS: Coll[] = ['projects', 'roles', 'writing', 'sidequests'];

let cache: Promise<{ nodes: NodeRef[]; entries: Record<string, CollectionEntry<any>>; entities: Map<string, { name: string; kind: string }> }> | null = null;

async function load() {
  cache ??= (async () => {
    const nodes: NodeRef[] = [];
    const entries: Record<string, CollectionEntry<any>> = {};
    for (const c of COLLS) {
      const list = (await getCollection(c as any)) as CollectionEntry<any>[];
      for (const e of list) {
        if (e.data.draft) continue;
        entries[`${c}:${e.id}`] = e;
        nodes.push({ collection: c, id: e.id, title: e.data.title, summary: e.data.summary, date: e.data.date, cluster: e.data.cluster, url: nodeUrl(c, e.id) });
      }
    }
    const ents = new Map<string, { name: string; kind: string }>();
    for (const e of (await getCollection('entities')) as any[]) ents.set(e.id, { name: e.data.name, kind: e.data.kind });
    return { nodes, entries, entities: ents };
  })();
  return cache;
}

/** Every published node across all four collections. */
export async function allNodes() { return (await load()).nodes; }

export async function getEntries<T extends Coll>(c: T): Promise<CollectionEntry<T>[]> {
  const { entries } = await load();
  return Object.entries(entries).filter(([k]) => k.startsWith(c + ':')).map(([, v]) => v) as CollectionEntry<T>[];
}

const byDateDesc = (a: { data: { date: Date } }, b: { data: { date: Date } }) => +b.data.date - +a.data.date;

export async function posts() { return (await getEntries('writing')).sort(byDateDesc); }

export function slugify(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

/** Series key: the folder in the id when there is one, otherwise a slug of the series name. */
export function seriesSlug(e: CollectionEntry<'writing'>): string | undefined {
  if (!e.data.series) return undefined;
  return e.id.includes('/') ? e.id.split('/')[0] : slugify(e.data.series);
}
function prettySeries(s: string) { return /\s/.test(s) ? s : s.replace(/-/g, ' ').replace(/^./, (m) => m.toUpperCase()); }

export interface Series { slug: string; title: string; parts: CollectionEntry<'writing'>[]; date: Date; summary: string; featured: boolean }
export type ListItem = { kind: 'post'; post: CollectionEntry<'writing'>; date: Date } | { kind: 'series'; series: Series; date: Date };

export async function seriesList(): Promise<Series[]> {
  const map = new Map<string, CollectionEntry<'writing'>[]>();
  for (const p of await posts()) { const s = seriesSlug(p); if (s) map.set(s, [...(map.get(s) ?? []), p]); }
  return [...map.entries()].map(([slug, parts]) => {
    parts.sort((a, b) => (a.data.part ?? 0) - (b.data.part ?? 0) || +a.data.date - +b.data.date);
    const first = parts[0];
    return { slug, title: prettySeries(first.data.series!), parts, date: new Date(Math.max(...parts.map((p) => +p.data.date))), summary: first.data.summary, featured: parts.some((p) => p.data.featured) };
  });
}
export async function seriesOf(e: CollectionEntry<'writing'>) { const s = seriesSlug(e); return s ? (await seriesList()).find((x) => x.slug === s) : undefined; }

/** What the writing index lists: standalone posts and one card per series, newest first. */
export async function writingItems(): Promise<ListItem[]> {
  const items: ListItem[] = [];
  for (const p of await posts()) if (!seriesSlug(p)) items.push({ kind: 'post', post: p, date: p.data.date });
  for (const s of await seriesList()) items.push({ kind: 'series', series: s, date: s.date });
  return items.sort((a, b) => +b.date - +a.date);
}

/** The series to feature on home and on the writing index. */
export async function featuredSeries() { const l = await seriesList(); return l.find((s) => s.featured) ?? l[0]; }

export function wordsOf(body: string | undefined) { return (body ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\s+/).filter(Boolean).length; }
export function readingTime(e: CollectionEntry<any>) { return e.data.readingMinutes ?? Math.max(1, Math.round(wordsOf(e.body) / 220)); }

/** Previous/next across the writing list; series parts walk their own parts first. */
export async function neighbours(e: CollectionEntry<'writing'>) {
  const items = await writingItems();
  const slug = seriesSlug(e);
  const idx = items.findIndex((i) => (i.kind === 'post' ? i.post.id === e.id : i.series.slug === slug));
  const toRef = (i?: ListItem) => !i ? undefined : i.kind === 'post' ? { title: i.post.data.title, url: nodeUrl('writing', i.post.id) } : { title: i.series.title + ' (series)', url: nodeUrl('writing', i.series.parts[0].id) };
  // items are newest first: "previous" in reading order is the older one
  let newer = toRef(items[idx - 1]), older = toRef(items[idx + 1]);
  if (slug) {
    const s = items.find((i) => i.kind === 'series' && i.series.slug === slug) as Extract<ListItem, { kind: 'series' }> | undefined;
    const parts = s?.series.parts ?? [];
    const k = parts.findIndex((p) => p.id === e.id);
    if (k > 0) older = { title: `Part ${parts[k - 1].data.part ?? k}: ${parts[k - 1].data.partTitle ?? parts[k - 1].data.title}`, url: nodeUrl('writing', parts[k - 1].id) };
    if (k >= 0 && k < parts.length - 1) newer = { title: `Part ${parts[k + 1].data.part ?? k + 2}: ${parts[k + 1].data.partTitle ?? parts[k + 1].data.title}`, url: nodeUrl('writing', parts[k + 1].id) };
  }
  return { prev: older, next: newer };
}

export interface Related { kind: 'node' | 'entity'; id: string; label: string; rel: string; dir: 'out' | 'in'; url?: string; cluster?: string; entityKind?: string }

/** Related nodes from edges, both directions. Entities (skills, tools, concepts) come along as plain chips. */
export async function related(collection: Coll, id: string): Promise<Related[]> {
  const { entries, entities, nodes } = await load();
  const me = entries[`${collection}:${id}`];
  const res: Related[] = [];
  const seen = new Set<string>();
  const findNode = (to: string) => nodes.find((n) => n.id === to);
  for (const ed of me?.data.edges ?? []) {
    const n = findNode(ed.to);
    const key = `${ed.rel}:${ed.to}`;
    if (seen.has(key)) continue; seen.add(key);
    if (n) res.push({ kind: 'node', id: n.id, label: n.title, rel: ed.rel, dir: 'out', url: n.url, cluster: n.cluster });
    else if (entities.has(ed.to)) res.push({ kind: 'entity', id: ed.to, label: entities.get(ed.to)!.name, rel: ed.rel, dir: 'out', entityKind: entities.get(ed.to)!.kind });
  }
  for (const [k, e] of Object.entries(entries)) {
    if (k === `${collection}:${id}`) continue;
    for (const ed of e.data.edges ?? []) {
      if (ed.to !== id) continue;
      const key = `in:${k}:${ed.rel}`;
      if (seen.has(key)) continue; seen.add(key);
      const n = nodes.find((x) => `${x.collection}:${x.id}` === k)!;
      res.push({ kind: 'node', id: n.id, label: n.title, rel: ed.rel, dir: 'in', url: n.url, cluster: n.cluster });
    }
  }
  return res;
}

/** A sketch that belongs in a post even when its Markdown carries no marker (placed before the first heading). */
export function autoSketch(id: string, body = ''): string | undefined {
  if (/<!--\s*sketch:/.test(body)) return undefined;
  if (id === 'rag-design-flaw') return 'rag-patterns';
  if (/hnsw/.test(id)) return 'hnsw-layers';
  if (/gossip/.test(id)) return 'gossip';
  if (/temporal|knowledge-graph/.test(id)) return 'kg-time';
  return undefined;
}
export function markerNames(body = '') { return [...body.matchAll(/<!--\s*sketch:\s*([\w-]+)\s*-->/g)].map((m) => m[1]); }

export const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
