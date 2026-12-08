// Query embedding. Tries the real model in a module Worker; if it cannot load (offline, blocked, no WASM),
// falls back to the hashed bag-of-words embedder and reports 'offline' so the UI can say so.
import { hashEmbed } from '../../../scripts/lib/hash-embed.js';

export type EmbedState = 'idle' | 'loading' | 'ready' | 'offline';

export class Embedder {
  state: EmbedState = 'idle';
  error = '';
  onProgress: (loaded: number, total: number) => void = () => {};
  onState: (s: EmbedState) => void = () => {};
  private worker: Worker | null = null;
  private ready: Promise<boolean> | null = null;
  private pending = new Map<number, { ok: (v: Float32Array) => void; no: (e: Error) => void }>();
  private seq = 0;

  private set(s: EmbedState) { this.state = s; this.onState(s); }

  /** Starts loading the model once. Resolves true when ready, false when we are in offline mode. */
  start(): Promise<boolean> {
    this.ready ??= new Promise<boolean>((resolve) => {
      this.set('loading');
      let w: Worker;
      try {
        w = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' });
      } catch (e: any) {
        this.error = String(e?.message ?? e); this.set('offline'); resolve(false); return;
      }
      this.worker = w;
      w.onmessage = (ev) => {
        const m = ev.data;
        if (m.type === 'progress') this.onProgress(m.loaded, m.total);
        else if (m.type === 'ready') { this.set('ready'); resolve(true); }
        else if (m.type === 'vec') { this.pending.get(m.id)?.ok(m.vec); this.pending.delete(m.id); }
        else if (m.type === 'error') {
          if (this.state === 'loading') { this.error = m.message; this.fallback(); resolve(false); }
          else { this.pending.get(m.id)?.no(new Error(m.message)); this.pending.delete(m.id); }
        }
      };
      w.onerror = (ev) => { this.error = ev.message || 'worker error'; this.fallback(); resolve(false); };
      w.postMessage({ type: 'init' });
    });
    return this.ready;
  }

  private fallback() {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.no(new Error('model unavailable'));
    this.pending.clear();
    this.set('offline');
  }

  /** `space` says which vector space the result lives in: the real model, or the hashed fallback. */
  async embed(text: string, timeoutMs = 12_000): Promise<{ vec: Float32Array; space: 'model' | 'hash' }> {
    let ok = this.state === 'ready';
    if (!ok) {
      // Race the model against a timeout so a slow download never leaves the panel on "Searching…".
      // The download keeps going in the background; the next question uses the model once it is ready.
      let timer: ReturnType<typeof setTimeout> | undefined;
      ok = await Promise.race([this.start(), new Promise<boolean>((r) => { timer = setTimeout(() => r(false), timeoutMs); })]);
      clearTimeout(timer);
    }
    if (ok && this.worker) {
      const id = ++this.seq;
      try {
        const vec = await new Promise<Float32Array>((resolve, reject) => {
          this.pending.set(id, { ok: resolve, no: reject });
          this.worker!.postMessage({ type: 'embed', id, text });
        });
        return { vec, space: 'model' };
      } catch { /* fall through */ }
    }
    return { vec: hashEmbed(text), space: 'hash' };
  }
}
