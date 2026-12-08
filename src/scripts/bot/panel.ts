// The ask-me panel: suggested questions, a free-text box, two retrieval modes and a streamed or retrieval-only answer.
import { Retrieval, type Result } from './retrieval';
import { emitMode, emitQuery, emitClear, type Mode } from './events';

const BOT_URL: string = (import.meta.env.PUBLIC_BOT_URL as string | undefined) ?? '';
const TURNSTILE_SITEKEY: string = (import.meta.env.PUBLIC_TURNSTILE_SITEKEY as string | undefined) ?? '';
// Module-level on purpose: the index and the embedding model survive ClientRouter navigations.
const retrieval = new Retrieval();
let warming: Promise<void> | null = null;

// ----- Turnstile (only when PUBLIC_TURNSTILE_SITEKEY is set; the script loads on the first free-text ask) -----
let tsScript: Promise<any> | null = null;
function loadTurnstile(): Promise<any> {
  tsScript ??= new Promise((resolve, reject) => {
    const w = window as any;
    if (w.turnstile) { resolve(w.turnstile); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve(w.turnstile);
    s.onerror = () => { tsScript = null; reject(new Error('turnstile script failed')); };
    document.head.append(s);
  });
  return tsScript;
}

const el = <T extends HTMLElement>(root: HTMLElement, sel: string) => root.querySelector(sel) as T;
const make = (tag: string, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const pct = (x: number) => x.toFixed(2);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s);

export function initBot(root: HTMLElement) {
  if (root.dataset.ready) return;
  root.dataset.ready = '1';
  const status = el<HTMLElement>(root, '[data-status]');
  const answer = el<HTMLElement>(root, '[data-out]');
  const hitsEl = el<HTMLElement>(root, '[data-hits]');
  const hitsTitle = el<HTMLElement>(root, '[data-hits-title]');
  const sel = el<HTMLElement>(root, '[data-selected]');
  const input = el<HTMLInputElement>(root, 'input[name=q]');
  const form = el<HTMLFormElement>(root, 'form');
  const how = el<HTMLElement>(root, '[data-how]');
  const modeBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  let mode: Mode = 'vector';
  let run = 0; // guards against overlapping questions
  let ctrl: AbortController | null = null;

  const setStatus = (t: string, offline = false) => { status.textContent = t; status.classList.toggle('warn', offline); };

  // Everything below that touches window/document is tied to this signal and torn down before the next page swaps in.
  const life = new AbortController();
  const { signal } = life;
  let widget: string | null = null;
  document.addEventListener('astro:before-swap', () => {
    life.abort();
    ctrl?.abort();
    run++;
    if (widget !== null) { try { (window as any).turnstile?.remove(widget); } catch { /* already gone */ } widget = null; }
    // the embedder is shared across pages; stop it talking to this page's (soon detached) status line
    retrieval.embedder.onProgress = () => {};
    retrieval.embedder.onState = () => {};
  }, { signal, once: true });

  const loadingMsg = 'Loading the embedding model, about 23 MB, once';
  const readyMsg = 'Ready. Pick a question or type your own.';
  const offlineMsg = 'Offline mode: the embedding model is not available, so matching uses word overlap instead of meaning. Results are rougher.';
  const fallbackMsg = 'Offline mode for now: the embedding model is still downloading, so matching uses word overlap. It switches to the model when it is ready.';

  /** Derive the status line from what the embedder is actually doing, so a second visit shows the truth. */
  const syncStatus = () => {
    const st = retrieval.embedder.state;
    const meta = retrieval.meta;
    if (meta?.embedder === 'hash' || st === 'offline') setStatus(offlineMsg, true);
    else if (st === 'loading') setStatus(loadingMsg);
    else setStatus(readyMsg);
  };
  retrieval.embedder.onProgress = (l, t) => { if (t) setStatus(`${loadingMsg} (${Math.round((l / t) * 100)}%)`); };
  retrieval.embedder.onState = syncStatus;
  syncStatus();

  /** Starts the index and model download. Called only on focus, typing or a chip click, never on scroll. */
  function warm() {
    warming ??= (async () => {
      try {
        setStatus('Loading the index…');
        await retrieval.load();
        syncStatus();
        await retrieval.warm();
        syncStatus();
      } catch (err) {
        warming = null;
        setStatus('The search index could not be loaded. Reload the page to try again.', true);
        console.warn('index load failed', err);
      }
    })();
    return warming;
  }
  root.addEventListener('focusin', () => void warm(), { signal });
  input.addEventListener('input', () => void warm(), { signal });

  async function turnstileToken(): Promise<string | undefined> {
    if (!TURNSTILE_SITEKEY) return undefined;
    try {
      const ts = await loadTurnstile();
      return await new Promise<string | undefined>((resolve) => {
        const timer = setTimeout(() => resolve(undefined), 20_000);
        const done = (t?: string) => { clearTimeout(timer); resolve(t); };
        if (widget === null) {
          const slot = make('div', 'ts-slot');
          root.append(slot);
          widget = ts.render(slot, {
            sitekey: TURNSTILE_SITEKEY, execution: 'execute', appearance: 'interaction-only',
            callback: (t: string) => done(t), 'error-callback': () => done(), 'timeout-callback': () => done(),
          });
        } else ts.reset(widget);
        ts.execute(widget);
      });
    } catch (err) {
      console.warn(err);
      return undefined;
    }
  }

  // ----- mode toggle -----
  const setMode = (m: Mode, announce = true) => {
    mode = m;
    modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
    how.textContent = m === 'vector'
      ? 'How it works: your question becomes 384 numbers in your browser, and Lattice (my C++ engine, compiled to WebAssembly) finds the nearest passages by HNSW search.'
      : 'How it works: the same search picks three starting nodes, then the answer follows typed edges one or two hops through the knowledge graph.';
    if (announce) emitMode(m);
  };
  modeBtns.forEach((b) => b.addEventListener('click', () => { setMode(b.dataset.mode as Mode); const q = lastChip ? lastChip.dataset.q ?? lastQ : input.value.trim() || lastQ; if (q && lastRes) void ask(q, lastChip, true); }, { signal }));
  let lastQ = '';
  let lastChip: HTMLButtonElement | undefined;
  // The map has its own Vectors/Graph toggle; keep both in step and re-run the last question in the new mode.
  const onMapMode = (e: Event) => {
    const d = (e as CustomEvent).detail ?? {};
    if (d.source !== 'map' || (d.mode !== 'vector' && d.mode !== 'graph') || d.mode === mode) return;
    setMode(d.mode, false);
    const q = lastChip ? lastChip.dataset.q ?? lastQ : lastQ;
    if (q && lastRes) void ask(q, lastChip, true);
  };
  window.addEventListener('map:mode', onMapMode, { signal });
  let lastRes: Result | null = null;
  setMode('vector', false);

  // ----- rendering -----
  const linkTo = (n: { url: string | null; title: string }, cls = 'cite') => {
    if (!n.url) return make('span', cls, n.title);
    const a = make('a', cls, n.title); a.href = n.url; return a;
  };
  const title = (id: string) => retrieval.info(id)?.title ?? id;

  function renderCited(target: HTMLElement, text: string) {
    target.replaceChildren();
    text.split(/(\[\d+\])/).forEach((part) => {
      const m = /^\[(\d+)\]$/.exec(part);
      if (m) { const a = make('a', 'ref', part); a.href = `#bot-src-${m[1]}`; a.setAttribute('aria-label', `Source ${m[1]}`); target.append(a); }
      else target.append(document.createTextNode(part));
    });
  }

  function renderHits(res: Result) {
    hitsEl.replaceChildren();
    if (!res.enough) { hitsTitle.textContent = ''; return; }
    if (res.mode === 'vector') {
      hitsTitle.textContent = `Closest passages (${res.backend === 'lattice-hnsw' ? 'Lattice HNSW' : 'plain cosine scan'}, similarity)`;
      res.chunkHits.slice(0, 6).forEach((h, n) => {
        const li = make('li', 'hit');
        const g = retrieval.info(h.chunk.node);
        const a = make('a', '', `${g?.title ?? h.chunk.node}${h.chunk.heading && h.chunk.heading !== 'Summary' ? ' › ' + h.chunk.heading : ''}`);
        a.href = h.chunk.url;
        const score = make('span', 'score', pct(h.score));
        const bar = make('span', 'bar'); bar.style.setProperty('--w', `${Math.round(Math.max(0, Math.min(1, h.score)) * 100)}%`);
        li.append(make('span', 'n', String(n + 1)), a, score, bar, make('p', 'snip', clip(h.chunk.text, 150)));
        hitsEl.append(li);
      });
    } else {
      hitsTitle.textContent = 'Starting points and the connections followed';
      res.nodeHits.slice(0, 3).forEach((n) => {
        const li = make('li', 'hit seed');
        const g = retrieval.info(n.id);
        li.append(make('span', 'n', '●'), g ? linkTo(g, '') : make('span', '', n.id), make('span', 'score', pct(n.score)), make('span', 'hop', 'start'));
        hitsEl.append(li);
      });
      res.edges.forEach((e) => {
        const li = make('li', 'hit edge');
        li.append(make('b', '', title(e.from)), make('i', 'rel', ` ${e.rel} `), make('b', '', title(e.to)), make('span', 'hop', `hop ${e.hop}`));
        hitsEl.append(li);
      });
    }
  }

  function passageCards(res: Result, note: string) {
    answer.replaceChildren(make('p', 'lead', 'Here is what I found.'));
    if (note) answer.append(make('p', 'note', note));
    const cards = make('div', 'cards');
    const seen = new Set<string>();
    for (const h of res.chunkHits) {
      if (cards.childElementCount >= 3) break;
      if (seen.has(h.chunk.url)) continue;
      seen.add(h.chunk.url);
      const a = make('a', 'card pass'); a.href = h.chunk.url;
      const g = retrieval.info(h.chunk.node);
      a.append(make('strong', '', g?.title ?? h.chunk.node), make('span', 'where', h.chunk.heading && h.chunk.heading !== 'Summary' ? h.chunk.heading : 'Overview'), make('span', 'snip', clip(h.chunk.text, 220)));
      cards.append(a);
    }
    answer.append(cards);
  }

  function notFound(res: Result) {
    answer.replaceChildren(make('p', 'lead', "I couldn't find that in my work."), make('p', 'note', 'Nothing in the index matched closely enough, so I would rather not guess. Try asking about a project, a job, a post or a side quest, or use one of the questions above.'));
    void res;
  }

  function sourcesList(res: Result) {
    const ol = make('ol', 'sources');
    res.chunkIds.forEach((i, n) => {
      const c = retrieval.chunk(i);
      if (!c) return;
      const li = make('li'); li.id = `bot-src-${n + 1}`;
      const a = make('a', '', `${title(c.node)}${c.heading && c.heading !== 'Summary' ? ' › ' + c.heading : ''}`); a.href = c.url;
      li.append(a); ol.append(li);
    });
    return ol;
  }

  async function streamAnswer(q: string, res: Result, my: number) {
    ctrl?.abort();
    ctrl = new AbortController();
    const token = await turnstileToken();
    if (my !== run) return;
    const body = make('p', 'streamed');
    answer.replaceChildren(body);
    let text = '';
    const r = await fetch(BOT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: q, chunkIds: res.chunkIds, mode: res.mode, ...(token ? { turnstileToken: token } : {}) }), signal: ctrl.signal });
    if (r.status === 429) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.message || 'limit'), { limit: true }); }
    if (!r.ok || !r.body) throw new Error(`answer service returned ${r.status}`);
    const sse = (r.headers.get('content-type') || '').includes('text/event-stream');
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    const push = (t: string) => { text += t; if (my === run) renderCited(body, text); };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = dec.decode(value, { stream: true });
      if (!sse) { push(chunk); continue; }
      buf += chunk;
      let k;
      while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim();
        if (d === '[DONE]') continue;
        try { const j = JSON.parse(d); if (j.error) throw new Error(j.error); push(j.text ?? j.t ?? ''); } catch (e) { if (e instanceof SyntaxError) push(d); else throw e; }
      }
    }
    if (!text.trim()) throw new Error('empty answer');
    if (my === run) answer.append(sourcesList(res));
  }

  // ----- ask -----
  async function ask(q: string, chip?: HTMLButtonElement, rerun = false) {
    ctrl?.abort(); // a new question or chip cancels any answer still streaming
    ctrl = null;
    const my = ++run;
    lastQ = q;
    lastChip = chip;
    emitQuery({ mode, phase: 'start' });
    root.setAttribute('aria-busy', 'true');
    sel.hidden = true;
    if (chip) {
      const nodes = (chip.dataset.nodes ?? '').split(',').filter(Boolean);
      answer.replaceChildren(make('p', 'q', q), make('p', 'streamed', chip.dataset.a ?? ''));
      const cites = make('p', 'cites');
      void retrieval.load().then(() => {
        if (my !== run) return;
        nodes.forEach((id) => { const g = retrieval.info(id); if (g) cites.append(linkTo(g)); });
      }).catch(() => {});
      answer.append(cites);
    } else if (!rerun) answer.replaceChildren(make('p', 'note', 'Searching…'));
    let res: Result;
    try {
      res = await retrieval.query(q, mode, chip ? `${q} ${chip.dataset.a ?? ''}` : q);
    } catch (err) {
      console.warn(err);
      if (my === run) { answer.replaceChildren(make('p', 'lead', 'Search is not available right now.'), make('p', 'note', 'The index failed to load. Reload the page to try again.')); emitClear(); root.removeAttribute('aria-busy'); }
      return;
    }
    if (my !== run) return;
    lastRes = res;
    if (res.space === 'hash' && retrieval.meta?.embedder === 'minilm') setStatus(retrieval.embedder.state === 'loading' ? fallbackMsg : offlineMsg, true);
    emitQuery({ mode, phase: 'done', query: q, queryPoint: res.queryPoint, hits: res.mapHits, edges: res.edges });
    renderHits(res);
    if (!chip) {
      if (!res.enough) notFound(res);
      else if (!BOT_URL) passageCards(res, '');
      else {
        try { await streamAnswer(q, res, my); }
        catch (err: any) {
          if (err?.name === 'AbortError') return;
          console.warn('answer service:', err);
          if (my === run) passageCards(res, err?.limit ? (err.message || 'The daily answer budget is used up, so here are the passages instead.') : 'The answer service is not reachable right now, so here are the passages themselves.');
        }
      }
    }
    if (my === run) root.removeAttribute('aria-busy');
  }

  root.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((b) => b.addEventListener('click', () => { input.value = ''; void warm(); void ask(b.dataset.q ?? b.textContent ?? '', b); }, { signal }));
  form.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (q) { void warm(); void ask(q); } }, { signal });
  el<HTMLButtonElement>(root, '[data-clear]').addEventListener('click', () => {
    run++; ctrl?.abort(); input.value = ''; lastQ = ''; lastRes = null;
    answer.replaceChildren(); hitsEl.replaceChildren(); hitsTitle.textContent = ''; sel.hidden = true; root.removeAttribute('aria-busy');
    emitClear(); input.focus();
  }, { signal });

  // ----- a node clicked on the map -----
  window.addEventListener('map:select', async (ev) => {
    try { await retrieval.load(); } catch { return; }
    const g = retrieval.info(ev.detail.id);
    if (!g) return;
    sel.hidden = false;
    sel.replaceChildren(make('p', 'kicker', g.kind === 'entity' ? `Graph entity · ${g.tags[0] ?? ''}` : (g.cluster ?? '')), make('strong', 'cm', g.title));
    if (g.summary) sel.append(make('p', '', g.summary));
    if (g.url) { const a = make('a', 'btn', `Open ${g.title}`); a.href = g.url; sel.append(a); }
    sel.tabIndex = -1;
  }, { signal });
}
