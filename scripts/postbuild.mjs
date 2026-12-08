// Removes the ONNX runtime wasm that Vite copies out of Transformers.js. The embed worker loads the runtime
// from the CDN (same pinned version), so this 21 MB file is never requested.
import { readdir, rm } from 'node:fs/promises';
const dir = 'dist/_astro';
for (const f of await readdir(dir)) if (/^ort-wasm.*\.wasm$/.test(f)) { await rm(`${dir}/${f}`); console.log(`postbuild: removed ${f}`); }
