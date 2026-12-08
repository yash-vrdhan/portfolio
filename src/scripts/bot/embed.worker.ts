// Module worker: loads Transformers.js (3.8.1, same version as the index build) and embeds queries
// with Xenova/all-MiniLM-L6-v2 (mean pooling, normalised). The model is fetched from the Hugging Face hub once
// and cached by the browser.
import { pipeline, env } from '@huggingface/transformers';

const MODEL = 'Xenova/all-MiniLM-L6-v2';
env.allowLocalModels = false;
// Load the ONNX runtime from the CDN copy of the same pinned version; the 21 MB local copy Vite emits is
// removed after the build (scripts/postbuild.mjs) so the deploy stays small.
if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/';

let extractor: any = null;
let loading: Promise<void> | null = null;

function load() {
  loading ??= (async () => {
    const files = new Map<string, { loaded: number; total: number }>();
    extractor = await pipeline('feature-extraction', MODEL, {
      dtype: 'q8',
      progress_callback: (p: any) => {
        if (p.status === 'progress' && p.file) {
          files.set(p.file, { loaded: p.loaded, total: p.total });
          let loaded = 0, total = 0;
          for (const f of files.values()) { loaded += f.loaded; total += f.total; }
          (self as any).postMessage({ type: 'progress', loaded, total });
        }
      },
    });
  })();
  return loading;
}

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      await load();
      (self as any).postMessage({ type: 'ready' });
    } else if (m.type === 'embed') {
      await load();
      const out = await extractor(m.text, { pooling: 'mean', normalize: true });
      const v = Float32Array.from(out.data as ArrayLike<number>);
      (self as any).postMessage({ type: 'vec', id: m.id, vec: v }, [v.buffer]);
    }
  } catch (err: any) {
    loading = null;
    (self as any).postMessage({ type: 'error', id: m.id, message: String(err?.message ?? err) });
  }
};
