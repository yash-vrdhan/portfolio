---
title: "This site"
summary: "The portfolio you are reading, built as content-as-code. Every page is a Markdown file that becomes a node in a knowledge graph, a point on a 3D map, and a chunk the site's bot can retrieve, using Lattice compiled to WebAssembly."
date: 2026-11-15
cluster: systems
role: "Sole author"
stack: [Astro, TypeScript, Lattice, WebAssembly, Transformers.js, GitHub Actions]
tags: [portfolio, content-as-code, graph-rag, webassembly, retrieval]
edges:
  - { rel: uses, to: lattice }
  - { rel: uses, to: webassembly }
  - { rel: uses, to: typescript }
  - { rel: implements, to: rag }
  - { rel: implements, to: knowledge-graphs }
  - { rel: inspired-by, to: rag-design-flaw }
  - { rel: inspired-by, to: lattice }
  - { rel: written-up-in, to: three-signs-your-rag-problem-is-a-search-problem }
facts:
  - "This site is content-as-code: every project, role, post and side quest is a Markdown file with typed frontmatter."
  - "Frontmatter edges (such as built-at, uses, implements, written-up-in) form a knowledge graph. A bad relation name or an edge that points nowhere fails the build."
  - "On every push, CI runs an indexing step that makes chunks, vectors, a graph and a 3D layout."
  - "The indexer and the browser embed text with the same pinned model, Xenova/all-MiniLM-L6-v2, with the same Transformers.js version, so query vectors and chunk vectors live in the same space."
  - "The site's bot searches in the browser with Lattice compiled to WebAssembly. Nothing is sent to a server for retrieval."
  - "The bot uses graph RAG: after vector search finds chunks, it follows edges in the knowledge graph to related nodes."
  - "Each node's summary is embedded as its own vector, which decides where the point sits on the 3D map."
  - "Each line in a node's facts list becomes its own small chunk, so answers can be precise."
  - "There is no admin dashboard. Adding a file and pushing is how the site, the map, the graph and the bot learn about it."
chat: { priority: normal }
---

## Why

A portfolio is usually a list. I wanted mine to be a small system that shows how I think, and that I could extend by adding a file.

I also had an engine sitting in a drawer. Lattice is a vector search engine that runs in the browser. A site's own chatbot is the perfect first customer.

## The idea: content as code

Every page is Markdown with typed frontmatter. A project says what it was built at, what it uses and what it implements:

```yaml
edges:
  - { rel: built-at, to: cognida }
  - { rel: implements, to: hnsw }
facts:
  - "A short, precise line the bot can quote."
```

The relation names come from a fixed list. A typo fails the build. So does an edge that points nowhere. The graph cannot rot quietly.

## From files to a map

On every push, CI runs one indexing step:

1. Split each page into chunks, one per fact and one per section.
2. Embed every chunk, and each page's summary, with a pinned model.
3. Write the graph of edges.
4. Lay the nodes out in 3D, so similar pages sit near each other.

The model and its library version are pinned. The browser must embed a question with exactly the same model, or the numbers mean nothing. This is the kind of detail that bites you months later.

## The bot

When you ask a question, three things happen in your browser.

1. The question is embedded.
2. Lattice, compiled to WebAssembly, finds the nearest chunks.
3. The bot follows graph edges from those chunks to related nodes, and answers from them.

That third step is graph RAG, and it is why I could say "search finds the passage, edges find the context". Search for "HNSW" and the graph also pulls in Lattice, the post that explains it, and the language it is written in. It is the idea from my RAG article, used on myself.

## What was hard

- **Keeping the two sides in agreement.** Build-time and browser-time embeddings must match. Pinning solved it.
- **Writing facts that stand alone.** A chunk is read without its page. Each fact has to make sense by itself.
- **Not over-building.** A graph is only useful if the relations carry meaning. I kept the list short.

## What I would do next

Evals for the bot in CI: a fixed list of questions with expected sources, so a content change cannot quietly break an answer.

**Takeaway: the best test of your own tools is to depend on them.**
