# ask worker

A small Cloudflare Worker behind the "Ask me" panel. The browser does all retrieval; this worker only
turns the retrieved passages into a short, cited answer. If it is down, over budget or not deployed, the
panel falls back to showing the passages themselves.

`POST /ask` with `{ question, chunkIds, mode }`:

1. checks `Origin` against `ALLOWED_ORIGINS`
2. optional Turnstile check (only when `TURNSTILE_SECRET` is set; send `turnstileToken` in the body)
3. per-IP limit, 10 a minute and 40 a day (a Durable Object keeps exact counters)
4. daily token budget in KV; once spent it answers `429` with a fallback message
5. looks the chunk text up itself from `SITE_URL/index/chunks.json` by id (max 8), ignoring any text the client sends
6. streams the answer from the Anthropic Messages API as server-sent events (`data: {"text": "..."}`, then `data: [DONE]`)

The system prompt is fixed: answer only from the passages, cite them as `[n]`, say plainly when they do not
contain the answer, third person, short.

## Deploy (nothing here has been run for you)

You need a Cloudflare account (the free plan is enough) and an Anthropic API key.

```bash
cd worker
npm install
npx wrangler login

# 1. the daily budget store
npx wrangler kv namespace create BUDGET
#    copy the printed id into wrangler.toml under [[kv_namespaces]]

# 2. edit wrangler.toml [vars]: ALLOWED_ORIGINS and SITE_URL must match where the site is served

# 3. secrets (never commit these)
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put TURNSTILE_SECRET      # optional; leave unset until the page sends a token

# 4. deploy
npx wrangler deploy
```

Wrangler prints the worker URL, for example `https://portfolio-ask.<you>.workers.dev`. Point the site at it by
setting `PUBLIC_BOT_URL` to `<that url>/ask` at build time:

- locally: put `PUBLIC_BOT_URL=...` in `.env` (see `.env.example`)
- in CI: add a repository variable `PUBLIC_BOT_URL`; the workflow passes it to `npm run build`

Without `PUBLIC_BOT_URL` the site builds and runs in retrieval-only mode.

## Cost control

- `DAILY_TOKEN_BUDGET` (default 300000 tokens a day, input plus output) is the hard stop.
- The model is `claude-haiku-5-5`, answers are capped at 400 tokens, and thinking is off.
- Rate limits are per IP. Tune `RATE_PER_MIN` and `RATE_PER_DAY` in `wrangler.toml`.
- Set a spend limit in the Anthropic console as a second guard.

## Local test

```bash
cd worker
echo 'ANTHROPIC_API_KEY=...' > .dev.vars     # gitignored
npx wrangler dev                              # http://localhost:8787/ask
```

Run the site with `PUBLIC_BOT_URL=http://localhost:8787/ask npm run dev`; `http://localhost:4321` is already an allowed origin.
