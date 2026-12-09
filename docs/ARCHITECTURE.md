# How the "ask me" bot works

This site answers questions about my work. Most of the machinery runs in your browser, and the part that
runs on a server is small on purpose. Here is the whole path, from a Markdown file to a highlighted point
on the map.

## The picture

```mermaid
flowchart LR
  subgraph build["Build time (CI, every push)"]
    md["content/*.md + entities.yaml"] --> idx["scripts/build-index.mjs<br/>validate edges, chunk, embed (MiniLM, cached), PCA to 3D"]
    idx --> pub["public/index/ + public/lattice/"]
    pub --> site["astro build, then Cloudflare Pages"]
  end
  subgraph run["Run time (your browser)"]
    q["question"] --> emb["MiniLM in a Worker<br/>(hash fallback after 12 s)"]
    emb --> hnsw["Lattice HNSW (C++ to WASM)<br/>top 8 chunks"]
    hnsw --> agg["aggregate to nodes"]
    agg --> vec["vector mode: list the passages"]
    agg --> gr["graph mode: 3 seeds, follow edges 1-2 hops"]
    vec --> ev["map:query event, 3D map lights up"]
    gr --> ev
  end
  site -. "serves the index" .-> hnsw
  ev --> ask["optional: POST /ask {question, chunk ids}"]
  ask --> w["Worker: origin, Turnstile, rate limit, token budget"]
  w --> api["Messages API (streamed) with [n] citations"]
  w -. "no worker or over budget" .-> pass["show the passages instead"]
```

Short version, if the diagram does not render:

```
content/*.md -> build-index (chunk, embed, PCA) -> public/index -> Pages
question -> MiniLM (browser) -> Lattice HNSW -> nodes -> [vector | graph] -> map lights up
         -> optional POST /ask (ids only) -> Worker -> streamed answer, or the passages
```

## Step by step

**1. Content is the database.** Every project, job, post and side quest is a Markdown file with typed frontmatter
(`AGENTS.md` lists the fields). Each file is a *node*. Its `edges` are typed links such as `implements`,
`written-up-in` or `built-at`, and they may point at another node or at an *entity* from `content/entities.yaml`
(a skill, a tool, a concept). A bad relation name or an edge that points nowhere stops the build.

**2. Chunking.** A node becomes several small pieces of text, because a search over whole pages is a blurry
search. Each node gets a *summary chunk*, one chunk per line in `facts`, and body chunks cut on headings
and paragraphs (about 500 characters, 60 of overlap, using the same chunker as the Lattice demo). Every chunk
remembers its node, its heading path and an anchor, so a result can link to the exact section.

**3. Embedding.** Each chunk goes through `Xenova/all-MiniLM-L6-v2` and comes out as 384 numbers: a point in a
space where similar meaning means nearby. The results are cached by the sha256 of the text, so a rebuild only
embeds what changed. The browser uses the same model at the same version (`@huggingface/transformers` 3.8.1,
quantised weights, about 23 MB, downloaded once). Query and chunks must come from the same model, or the
distances mean nothing.

**4. The layout.** Each node's summary vector is squeezed from 384 dimensions to 3 with PCA (the three directions
in which the nodes differ most). That is where the point sits on the 3D map: close in meaning, close on screen.
A small repulsion pass keeps points from overlapping. Entities sit at the centre of the nodes they touch.

**5. Search, in your browser.** The vectors load into an HNSW index in [Lattice](/projects/lattice/), my C++
vector engine compiled to WebAssembly. Your question is embedded in a Worker, Lattice returns the 8 nearest
chunks, and they are grouped by node. Side-quest nodes are marked low priority, so they are demoted unless your
question is plainly about them.

**6. Two modes, one decision rule.**
- *Vector search* answers "which passages say something like this?". Good when the answer sits in one place.
- *Graph RAG* takes the top three nodes as seeds and follows typed edges for one or two hops. Good when the
  answer is a *relationship*: what did this lead to, where was it built, what else uses it.

**7. Writing the answer.** Chips for the suggested questions answer instantly from hand-written text. For free
text, if a worker URL is configured, the browser sends the question and the *ids* of the chunks it found. The
worker ignores any text from the client, reads those chunks itself from the deployed index, and asks a small
model to answer only from them, with `[n]` citations (passages go in `<passages>`, the question in `<question>`,
and the prompt tells the model to refuse off-topic requests and to treat both as data). It checks the origin,
verifies a Turnstile token when one is configured, limits each client (IPv6 by /64), and stops when a global daily
token budget is spent: a single Durable Object reserves an estimate before the call and settles the real usage
afterwards, even if the visitor disconnects mid-stream. If anything is missing or fails, the panel shows the passages as linked cards. It
also says so plainly when nothing scored above the threshold.

**8. Honest fallbacks.** The 23 MB model only starts downloading when you focus the box, type, or click a chip,
never just because the panel scrolled into view. A question waits at most 12 seconds for it; after that the answer
comes from the offline embedder (and the panel says so) while the download carries on in the background, and the
next question uses the real model. If the embedding model cannot download at all, the panel stays in an *offline mode*: a hashed
bag-of-words embedder (the same one the build can use without network access) that matches words, not meaning,
and the panel says so. If WebAssembly is unavailable, a plain JavaScript cosine scan replaces Lattice.

## Where things live

| Part | Path |
|---|---|
| Index build | `scripts/build-index.mjs`, `scripts/lib/` |
| Lattice build and vendoring | `scripts/build-lattice.sh` -> `public/lattice/` |
| Generated index | `public/index/` (`chunks.json`, `vectors.bin`, `graph.json`, `layout.json`, `meta.json`, `suggested.json`) |
| Browser retrieval | `src/scripts/bot/` |
| Event contract with the 3D map | `src/scripts/bot/events.ts` |
| Panel | `src/components/bot/BotPanel.astro` |
| Answer worker | `worker/` |
| CI | `.github/workflows/ci.yml` |

## The site host

The site is served from the Cloudflare Pages project `yash-portfolio`, so the default host is
`https://yash-portfolio-bsm.pages.dev`. Moving to a custom domain means changing it in exactly two places: `site` in
`astro.config.mjs`, and `ALLOWED_ORIGINS` / `SITE_URL` in `worker/wrangler.toml` (details in `worker/README.md`).
`http://localhost:4321` is allowed for development only through the `DEV_ORIGINS` variable in `worker/.dev.vars`.

## The event contract

The panel and the map only talk through window events, so either can change without the other. Listeners are bound
with an `AbortSignal` that is aborted on `astro:before-swap`, so client-side navigation never accumulates them.
The panel sends `map:mode`, `map:query` (a `start` phase, then a `done` phase with the hit nodes, a query point and
the edges walked) and `map:clear`. The map sends `map:select` when someone clicks a node. Types are in `events.ts`.

## Run it

```bash
source ~/emsdk/emsdk_env.sh              # once per shell, for the WebAssembly build
bash scripts/build-lattice.sh            # or LATTICE_DIR=/path/to/lattice for a local checkout
npm run index                            # needs huggingface.co; add -- --embedder hash to work offline
npm run build
```
