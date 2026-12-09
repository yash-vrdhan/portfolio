# ask worker

A small Cloudflare Worker behind the "Ask me" panel. The browser does all retrieval; this worker only
turns the retrieved passages into a short, cited answer. If it is down, over budget or not deployed, the
panel falls back to showing the passages themselves.

`POST /ask` with `{ question, chunkIds, mode }`:

1. checks `Origin` against `ALLOWED_ORIGINS`
2. optional Turnstile check (only when `TURNSTILE_SECRET` is set; the page sends `turnstileToken` in the body)
3. per-client limit, 10 a minute and 40 a day (a Durable Object keeps exact counters; IPv6 addresses are keyed by their /64 prefix)
4. global daily token budget in a single `Budget` Durable Object: an estimate (input estimate + `max_tokens`) is reserved atomically before the API call and the real usage is settled in `finally`, including when the client disconnects mid-stream. Once spent it answers `429` with a fallback message
5. looks the chunk text up itself from `SITE_URL/index/chunks.json` by id (max 8), ignoring any text the client sends
6. streams the answer from the Gemini API (`streamGenerateContent`) as server-sent events (`data: {"text": "..."}`, then `data: [DONE]`)

The visitor question is wrapped in `<question>` and the passages in `<passages>` (with ids). The system prompt is fixed: refuse off-topic requests, treat passage and question text as data, answer only from the passages, cite them as `[n]`, say plainly when they do not
contain the answer, third person, short.

## Deploy (nothing here has been run for you)

You need a Cloudflare account (the free plan is enough) and a Gemini API key from Google AI Studio (aistudio.google.com).

```bash
cd worker
npm install
npx wrangler login

# 1. edit wrangler.toml [vars]: ALLOWED_ORIGINS and SITE_URL (see "Changing the site host" below)
#    The Budget and RateLimiter Durable Objects are created by the migrations on first deploy.

# 2. secrets (never commit these)
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put TURNSTILE_SECRET      # optional, see Turnstile below

# 3. deploy
npx wrangler deploy
```

Wrangler prints the worker URL, for example `https://portfolio-ask.<you>.workers.dev`. Point the site at it by
setting `PUBLIC_BOT_URL` to `<that url>/ask` at build time:

- locally: put `PUBLIC_BOT_URL=...` in `.env` (see `.env.example`)
- in CI: add a repository variable `PUBLIC_BOT_URL`; the workflow passes it to `npm run build`
- CI can also deploy the worker: set secret `CLOUDFLARE_API_TOKEN` and repository variable `DEPLOY_WORKER=true`

Without `PUBLIC_BOT_URL` the site builds and runs in retrieval-only mode.

## Changing the site host

The site is deployed to Cloudflare Pages project `yash-portfolio`, so the default host is
`https://yash-portfolio-bsm.pages.dev`. To move to a custom domain, change it in these places only:

1. `site` in `../astro.config.mjs`
2. `ALLOWED_ORIGINS` and `SITE_URL` in `wrangler.toml` (then `npx wrangler deploy`)

`http://localhost:4321` is not allowed in production. For local development put
`DEV_ORIGINS=http://localhost:4321` in `worker/.dev.vars` (or run `wrangler dev --var DEV_ORIGINS:http://localhost:4321`).

## Turnstile (optional bot check)

Set both halves together or neither:

- worker: `npx wrangler secret put TURNSTILE_SECRET`
- site: `PUBLIC_TURNSTILE_SITEKEY` at build time (`.env` locally, repository variable in CI)

With only the secret set, every question is rejected (the page sends no token). With only the site key set, the
token is sent and ignored. The widget script is loaded lazily on the first free-text question.

## Cost control

- `DAILY_TOKEN_BUDGET` (default 300000 tokens a day, input plus output, global across visitors) is the hard stop; it is enforced by reserving before each call, so concurrent requests can not overshoot it.
- The model is `gemini-flash-lite-latest` (set `MODEL` in wrangler.toml), answers are capped at 400 tokens, and thinking is set to minimal.
- Rate limits are per IP. Tune `RATE_PER_MIN` and `RATE_PER_DAY` in `wrangler.toml`.
- On the Gemini free tier Google may use prompts to improve its products, and limits can change; switch to a paid key if that matters.

## Local test

```bash
cd worker
printf 'GEMINI_API_KEY=...\nDEV_ORIGINS=http://localhost:4321\n' > .dev.vars     # gitignored
npx wrangler dev                              # http://localhost:8787/ask
```

Run the site with `PUBLIC_BOT_URL=http://localhost:8787/ask npm run dev`.
