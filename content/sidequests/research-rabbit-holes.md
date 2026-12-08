---
title: "Research rabbit holes"
summary: "I read until things click. Papers, docs and old blog posts, usually at night. One rabbit hole, how vector search finds neighbours so fast, turned into Lattice."
date: 2024-01-01
cluster: sidequests
kind: research
accent: orange
tags: [research, reading, papers, learning, curiosity]
edges:
  - { rel: led-to, to: lattice }
  - { rel: led-to, to: hnsw-from-scratch }
  - { rel: learned, to: vector-search }
  - { rel: learned, to: teaching }
facts:
  - "Yash reads papers and docs until an idea clicks, then builds a small version to prove it to himself."
  - "One rabbit hole, how HNSW vector search works, turned into the Lattice project."
  - "He tests whether he understands something by explaining it with a diagram."
chat: { priority: low }
---

I have a habit. I read something, and one sentence does not quite make sense. So I follow it. Then the thing it points to. Then three tabs later I am reading a paper at midnight.

I call these rabbit holes. I used to feel guilty about them. Now I think they are my best way to learn.

<!-- sketch: rabbit-hole -->

## How I read

My rule: **read until it clicks, not until the page ends.**

1. Read the idea once, quickly, to know what the question is.
2. Try to draw it on paper. If I cannot draw it, I do not understand it.
3. Build the smallest version that works. Tiny, ugly, mine.
4. Explain it to someone, or write it down.

Step two is the real test. It is also where "Draw it on one sheet of paper" came from.

## The one that became Lattice

I had used vector search for months. I could tune it. I could not say how it worked. One night I read the HNSW paper, and a single picture stopped me: a stack of graphs, sparse at the top, dense at the bottom. You enter high, move along the long jumps, and land near what you want.

That picture sat in my head for weeks. I wanted to know if I could build it. So I did, with an exact index beside it to keep me honest. Lattice is the result, and "HNSW from scratch" is the write-up.

## Other holes

- How gossip protocols spread a message without a server.
- Why a changed key should be a loud warning.
- How a knowledge graph can remember when something was true.

Most of those found their way into projects or posts. Some did not, and that is fine. Not every hole needs a deliverable.

## A warning

Rabbit holes can be procrastination wearing a nice coat. My test: at the end, can I explain it or build a small piece of it? If yes, it was research. If no, it was a long evening.
