---
title: "Lattice"
summary: "A small C++17 vector search engine with exact (Flat) and HNSW indexes that compiles to a 93 KB (gzipped) WebAssembly module, so semantic search over private documents runs in the browser with no server and no API key."
date: 2026-07-17
end: 2026-12-05
cluster: systems
featured: true
role: "Sole author"
stack: [C++17, CMake, Catch2, WebAssembly, Emscripten, JavaScript, Transformers.js]
tags: [vector-search, hnsw, cpp, webassembly, retrieval, benchmarks]
links:
  repo: https://github.com/yash-vrdhan/lattice
  demo: https://yash-vrdhan.github.io/lattice/
edges:
  - { rel: written-in, to: cpp }
  - { rel: implements, to: hnsw }
  - { rel: uses, to: vector-search }
  - { rel: deployed-on, to: webassembly }
  - { rel: made-with, to: webassembly }
  - { rel: learned, to: rag }
  - { rel: inspired-by, to: rag-design-flaw }
  - { rel: written-up-in, to: hnsw-from-scratch }
  - { rel: led-to, to: this-site }
facts:
  - "Lattice is a C++17 vector search engine with two indexes: Flat (exact, brute force) and HNSW (approximate)."
  - "On SIFT 100k (L2, k=10, single-threaded, Apple M2), HNSW with M=16 and ef_search=50 reaches recall@10 of 0.9844 at 14,038.8 QPS. Flat does 545.6 QPS, so HNSW is 25.7x faster."
  - "At ef_search=100 on the same data, HNSW reaches recall@10 of 0.9972 at 8,117.3 QPS (14.9x Flat). At ef_search=20 it reaches 0.9232 at 27,842.7 QPS (51.0x Flat)."
  - "HNSW build parameters for the headline numbers: M=16, ef_construction=200."
  - "The WebAssembly module lattice.wasm is 250,602 bytes raw and 93,462 bytes gzipped."
  - "In Node on the same SIFT 100k workload, the non-SIMD WASM build is 1.85x slower than native for HNSW at ef_search 50 and 2.29x slower for Flat. The SIMD build is 1.46x and 1.36x slower."
  - "Lattice has three subsystems kept behind interfaces: Collection (documents, metadata, filters), Storage (Memory and Binary), and SearchEngine (Flat and HNSW)."
  - "Cosine is handled by normalizing vectors at insert and queries at search, so scoring is a plain dot product."
  - "HNSW is insert-only, seeded and deterministic: the same insertion order always builds the same graph."
  - "The HNSW graph is not stored on disk. Vectors and metadata are saved (LATC format) and the graph is rebuilt when a collection loads."
  - "The neighbour-selection heuristic from the HNSW paper lifted recall@10 at ef_search 50 from 0.8890 to 0.9830 on synthetic 100k cosine data, at about 12% lower QPS and a longer build."
  - "Lattice is tested with Catch2 and a sanitizer job in CI. A Node test checks that WASM results match native top-10 ids."
  - "The browser demo embeds text with Transformers.js (all-MiniLM-L6-v2) in a Web Worker and feeds the vectors to Lattice."
  - "In the browser demo, embedding one query took 15 to 27 ms, while an HNSW search took about 0.2 ms at 10k to 50k vectors."
  - "Known limits: HNSW has no delete, no quantization, single-threaded, and the metadata filter is exact-match AND only."
  - "Lattice is the retrieval engine behind the chatbot on this site."
chat: { priority: high }
---

## Why I built it

Vector search is the layer under every RAG system. I had used it through libraries for months. I could say "HNSW is approximate nearest neighbour" and I could tune `ef`. But I could not say what the graph looked like, or why recall fell off a cliff when I turned a knob.

So I built the layer myself, and measured it.

The goal was small and specific: a C++17 engine with an exact index and an approximate one, a plain C API, and a build that runs in the browser. No server. No API key. Your documents never leave the tab.

## The design: three subsystems

I kept three things apart so I could swap each one without touching the others.

```
            +--------------------------+
            |        Collection        |  documents, metadata, filters
            +------+-------------+-----+
                   |             |
        +----------v---+     +---v-----------------+
        |   Storage    |     |   SearchEngine      |
        | Binary/Memory|     |  FlatSearch (exact) |
        +--------------+     |  HnswSearch (ANN)   |
                             +---------------------+
```

- **Collection** owns the logical data: ids, metadata, and the id-to-slot map. It turns a metadata filter into a slot filter.
- **Storage** saves and loads. A `StorageEngine` interface, with memory and binary backends. The binary format has a `LATC` magic number.
- **SearchEngine** owns the vectors, one contiguous copy per vector, and does retrieval. `FlatSearch` and `HnswSearch` implement the same interface.

The rule I wrote at the top of the design doc: start with brute force before approximate indexing. That rule paid for itself many times.

## Flat first, because you need ground truth

`FlatSearch` scores every vector and keeps the best k in a bounded heap. It is exact. It is also slow: 545.6 queries per second at 100k vectors.

But it is the judge. Every recall number in this project is "what fraction of the true top 10 did HNSW find", and the truth comes from Flat on the same data. If I had built HNSW first, I would have had nothing to check it against.

One trick lives here. For cosine, I normalize vectors when they are inserted and queries when they are searched. After that, cosine similarity is a dot product. Together with the bounded heap, that made flat search 6.6x faster in a micro-benchmark (11.8 ms down to 1.8 ms per query), and it keeps the distance kernels simple enough for the compiler to vectorize.

## HNSW, in one paragraph

HNSW is a stack of graphs. The bottom layer holds every vector, each linked to its near neighbours. Each layer above holds a random, smaller sample. A search enters at the top, hops greedily toward the query, drops a layer, and repeats. At the bottom it keeps a candidate list of size `ef_search` and returns the best k.

Three knobs matter:

- `M`: how many links a node keeps (level 0 keeps `2*M`).
- `ef_construction`: how wide the candidate list is while inserting.
- `ef_search`: how wide it is at query time. This is your recall-versus-speed dial.

My levels come from a seeded random generator, so the same insertion order always builds the same graph. That made bugs reproducible.

## The benchmark

SIFT1M, first 100,000 vectors, L2, k=10, 1,000 queries, single-threaded, Apple M2. HNSW with M=16, ef_construction=200.

| index | ef_search | recall@10 | QPS | p50 ms | vs Flat |
|---|---|---|---|---|---|
| flat | - | 1.0000 | 545.6 | 1.829 | 1.0x |
| hnsw | 20 | 0.9232 | 27,842.7 | 0.036 | 51.0x |
| hnsw | 50 | 0.9844 | 14,038.8 | 0.073 | 25.7x |
| hnsw | 100 | 0.9972 | 8,117.3 | 0.127 | 14.9x |
| hnsw | 200 | 0.9997 | 4,642.7 | 0.220 | 8.5x |

Read it like a teacher reads a graph. Going from ef 50 to ef 100 costs you 42% of your speed and buys you 1.3 points of recall. Whether that is worth it depends on your product, not on the algorithm.

I also ran ablations on synthetic clustered data. Doubling `M` from 16 to 32 took recall@10 at ef 50 from 0.9830 to 0.9986, but build time doubled from about 15.7 s to 32.6 s. And the neighbour-selection heuristic from the paper lifted recall at ef 50 from 0.8890 to 0.9830. It costs some QPS and some build time. It is worth it.

## Compiling to WebAssembly

The engine has a plain C API on top, so Emscripten can export it without any C++ binding machinery. A small ES module, `web/lattice.js`, wraps it.

- `lattice.wasm` is 250,602 bytes raw and **93,462 bytes gzipped**.
- In Node, on the SIFT workload, WASM runs 1.85x slower than native for HNSW at ef 50, and 2.29x slower for Flat. With `-msimd128`, that drops to 1.46x and 1.36x.
- A Node test checks that flat and HNSW top-10 ids match the native build on a fixed dataset.

The demo page embeds text with Transformers.js (MiniLM) inside a Web Worker. That is where I learned something humbling. Embedding one query took 15 to 27 ms. Searching 50,000 vectors with HNSW took about 0.2 ms. In the browser, the model is the slow part, not the index.

## What was hard

- **Recall is sneaky.** Simple neighbour selection (just keep the M closest) gave recall@10 of 0.8890 at ef 50 on 100k vectors. The paper's heuristic gave 0.9830 on the same synthetic data. Small tests would never have shown me that gap, which is why the benchmark harness exists.
- **Tests that could not fail.** My early tests used `assert`. In a Release build, `NDEBUG` compiles them out, so they passed by not running. I ported everything to Catch2 and added a sanitizer job.
- **Build time.** HNSW inserts are slow, about 5,300 per second on SIFT. In the browser, building 50,000 random vectors took 74.8 s. I dropped the 100k option from the demo.
- **A weak spot I report honestly.** On random 384-dimension distractors, one query got 0% recall at 50k vectors. Random vectors have no cluster structure, so the true neighbours are near-ties. It says little about real text, but I left it in the docs.

## What it cannot do yet

HNSW is insert-only: no delete, no embedding update. It is single-threaded. The metadata filter is exact-match AND only. There is no quantization.

## What's next

SIMD by default in the WASM build. Deletes with tombstones. Filtered-search benchmarks. Hybrid search that mixes keyword and vector scores.

And it already has a job: Lattice is the retrieval engine behind the chatbot on this site. The story is on the this-site page.

**Takeaway: build the exact index first. It is slow, but it is the only thing that tells you whether your fast index is right.**
