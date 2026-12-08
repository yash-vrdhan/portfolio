import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';

export default defineConfig({
  // Cloudflare Pages project `yash-portfolio`. Moving to a custom domain? Change this and worker/wrangler.toml (see worker/README.md).
  site: 'https://yash-portfolio.pages.dev',
  integrations: [mdx()],
  prefetch: { prefetchAll: false, defaultStrategy: 'hover' },
  vite: { worker: { format: 'es' } },
});
