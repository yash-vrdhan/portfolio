---
title: "HNSW from scratch: what I learned building Lattice"
summary: "I built a vector search engine in C++ with an exact index first, then HNSW, then compiled it to WebAssembly. Here is what the knobs M and ef really do, what the benchmark says, and what surprised me."
date: 2026-11-28
cluster: writing
readingMinutes: 9
featured: true
tags: [hnsw, vector-search, cpp, webassembly, benchmarks, retrieval]
edges:
  - { rel: teaches, to: hnsw }
  - { rel: teaches, to: vector-search }
  - { rel: teaches, to: webassembly }
  - { rel: inspired-by, to: lattice }
  - { rel: inspired-by, to: research-rabbit-holes }
facts:
  - "Post on building Lattice: write the exact Flat index first as ground truth, then HNSW, then compile to WebAssembly."
  - "On SIFT 100k (L2, k=10), HNSW with M=16, ef_construction=200 and ef_search=50 got recall@10 of 0.9844 at 14,038.8 QPS versus 545.6 for Flat (25.7x)."
  - "Doubling M from 16 to 32 raised recall@10 at ef_search 50 from 0.9830 to 0.9986 on synthetic 100k data, and build time went from about 15.7 s to 32.6 s."
  - "The paper's neighbour-selection heuristic lifted recall@10 at ef_search 50 from 0.8890 to 0.9830 on synthetic 100k data."
  - "The WebAssembly build is 93,462 bytes gzipped and runs 1.85x slower than native for HNSW at ef_search 50."
chat: { priority: normal }
---

I had used vector search for a long time before I understood it.

I could say "HNSW is approximate nearest neighbour search". I could set `ef`. But if you had asked me what the graph looks like, or why recall drops when I lower a number, I would have waved my hands.

So I built one. This post is what I learned, in the order I learned it. The code is [Lattice](https://github.com/yash-vrdhan/lattice), a small C++17 engine. Every number below comes from its benchmark docs.

## Step 1: build the slow one first

The first thing I wrote was not HNSW. It was brute force.

```
for each vector v in the collection:
    score = similarity(query, v)
keep the best k
```

This is "Flat" search. It is exact. It is slow: at 100,000 vectors with 128 dimensions, it does 545.6 queries per second on my laptop.

Why start here? Because Flat is your **ground truth**. Every claim about an approximate index is really a claim like "it finds 98% of what Flat would find". That number is called recall. Without Flat you cannot compute it, and without recall you cannot tell a fast index from a fast wrong index.

I have seen people tune an ANN index for a week against no reference. Do not do that. Write the dumb thing first.

One small trick: normalize every vector when it is inserted, and the query when it is searched. Then cosine similarity is just a dot product. Together with a bounded heap for the top k, that made my flat search 6.6x faster in a micro-benchmark.

## Step 2: the idea behind HNSW

Flat looks at everything. HNSW tries to look at almost nothing.

Think of finding a house in a big city. You do not walk every street. You take a highway to the right region, then a main road to the right neighbourhood, then walk the last few streets.

HNSW builds exactly that.

```
layer 2:   o-----------------o                 few nodes, long jumps
layer 1:   o-----o-----o-----o-----o           more nodes, medium jumps
layer 0:   o-o-o-o-o-o-o-o-o-o-o-o-o-o-o       every node, short links
```

- The bottom layer contains every vector. Each one is linked to its near neighbours.
- Each layer above holds a random, smaller sample.
- To search, you start at the top, move greedily toward the query, drop down a layer, and repeat.
- At the bottom you keep a list of the best candidates found so far, and return the top k.

The levels are random. A vector's level is drawn from an exponential distribution, so most vectors are only on layer 0, and very few reach the top. I seeded the generator, so the same insertion order always builds the same graph. That was a gift for debugging.

## Step 3: the three knobs

There are three parameters you will meet. I will say what each really does.

**`M`: how many links each node keeps.** More links, a better connected graph, higher recall, more memory, slower build. At level 0 a node keeps up to `2*M`.

**`ef_construction`: how wide the search is while inserting.** When a new vector is added, it searches the graph for its neighbours first. A wider search finds better neighbours. This only costs you at build time. I used 200.

**`ef_search`: how wide the search is at query time.** This is the dial you turn in production. It is the width of the candidate list at the bottom layer. Wider means more nodes visited, more recall, less speed.

Here is the table that made it click for me. SIFT1M, first 100,000 vectors, L2, k=10, single-threaded on an Apple M2, with M=16:

| index | ef_search | recall@10 | QPS | vs Flat |
|---|---|---|---|---|
| flat | - | 1.0000 | 545.6 | 1.0x |
| hnsw | 20 | 0.9232 | 27,842.7 | 51.0x |
| hnsw | 50 | 0.9844 | 14,038.8 | 25.7x |
| hnsw | 100 | 0.9972 | 8,117.3 | 14.9x |
| hnsw | 200 | 0.9997 | 4,642.7 | 8.5x |

Look at the shape. Between ef 20 and ef 50, I gained six points of recall and lost half the speed. Between ef 100 and ef 200, I gained a quarter of a point and lost almost half the speed again. **Recall has diminishing returns. Speed does not.** Pick the knee of the curve for your product, and do not chase the last decimal.

## Step 4: neighbour selection is where recall hides

This one surprised me most.

When you insert a vector, you find a pool of candidate neighbours and must pick M of them to link. The simple way is to keep the M closest. It sounds right.

It is not. In clustered data, the M closest are often all in the same clump, so the node links to its own cluster and has no road to the next one. The graph gets dense inside clumps and fragile between them.

The paper's heuristic picks a candidate only if it is closer to the new node than to any neighbour already chosen. That naturally spreads links across directions.

On synthetic 100k clustered data at ef 50, simple selection gave recall@10 of 0.8890. The heuristic gave 0.9830. Same graph size. Same query code. The heuristic cost about 12% of the QPS and a longer build (9.4 s versus 15.7 s), and I would pay that every time.

And what about `M`? On the same data, M=8, 16 and 32 at ef 50 gave recall of 0.8893, 0.9830 and 0.9986. Build time went 10.3 s, 15.7 s, 32.6 s. Memory per vector went from about 610 to 673 to 801 bytes. So M is a memory-and-build-time knob as much as a recall one.

## Step 5: tests that cannot fail

A confession. My first tests used `assert`. In a Release build, `NDEBUG` removes every `assert`, so the tests passed by not running. I found out when I deliberately broke an expectation and the Release build still said "pass".

I moved everything to Catch2, added a sanitizer job in CI, and made the benchmark harness compare HNSW with Flat on the same data. If you write C++, do this on day one.

## Step 6: compile to WebAssembly

The engine has a plain C API. Emscripten exports it directly, and a small JavaScript wrapper makes it feel native. The result:

- `lattice.wasm` is 250,602 bytes raw and **93,462 bytes gzipped**.
- On the SIFT workload in Node, HNSW at ef 50 runs 1.85x slower than native. With SIMD (`-msimd128`) the gap is 1.46x.
- A Node test checks that top-10 ids match the native build.

What I did not expect was the real bottleneck. In the browser demo, embedding one query with MiniLM took 15 to 27 ms. An HNSW search over 50,000 vectors took about 0.2 ms. The index is not the slow part. The model is.

And a caveat I left in the docs: on random 384-dimension distractors, one query had 0% recall at 50k vectors. Random vectors have no structure, so the true neighbours are near-ties. It says little about real text, but it reminds me that HNSW is approximate and recall is a measurement, not a promise.

## What is still missing

HNSW in Lattice is insert-only. No deletes, no embedding updates. It is single-threaded. The graph is not saved to disk, so it is rebuilt on load. These are real limits, and they are on the roadmap.

## When to use this

- **Under ~10,000 vectors, use Flat.** It is exact and fast enough. In my runs, flat did over 5,600 QPS at 10,000 vectors.
- **Above that, use HNSW**, and start with M=16, ef_construction=200, ef_search=50. Then measure recall against Flat on your own data and move `ef_search` until the curve looks right.
- **If you need deletes or constant updates**, check that your index supports them before you commit.

**Takeaway: build the exact index first. It is slow, but it is the only thing that can tell you whether your fast index is right.**
