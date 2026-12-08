# portfolio

My personal site: an embedding-space map of my work that turns into a knowledge graph, a bot that
answers questions about it, my career told as gradient descent, and writing about when (not just how)
to use agents, RAG and knowledge graphs.

- **Astro** static site, content as Markdown in `content/` with typed frontmatter and graph edges ([AGENTS.md](AGENTS.md)).
- **CI indexing**: every push chunks and embeds the content (MiniLM), builds the graph and the 3D layout ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
- **Retrieval in the browser** on [Lattice](https://github.com/yash-vrdhan/lattice), my C++ vector engine compiled to WebAssembly.
- **Answers** from a small Cloudflare Worker with a rate limit and a daily budget ([worker/README.md](worker/README.md)); without it the bot falls back to showing the passages it found.
- **three.js** scenes for the map and the loss surface; chalk sketches drawn in SVG.

## Run it

```sh
npm ci
bash scripts/build-lattice.sh     # needs Emscripten (or set LATTICE_DIR to a local lattice checkout)
npm run index                     # add -- --embedder hash to work offline
npm run dev
```
