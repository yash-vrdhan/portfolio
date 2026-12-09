import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

export default defineConfig({
  // Cloudflare Pages project `yash-portfolio`. Moving to a custom domain? Change this and worker/wrangler.toml (see worker/README.md).
  site: 'https://yash-portfolio-bsm.pages.dev',
  integrations: [mdx()],
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  vite: {
    worker: { format: 'es' },
    // Pre-bundle the heavy deps at dev-server start. Without this, the first question in `npm run dev` makes Vite
    // discover Transformers.js, re-optimise and force a full page reload, which looks like the site hanging.
    optimizeDeps: { include: ['three', 'roughjs', '@huggingface/transformers'] },
  },
});
