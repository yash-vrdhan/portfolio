# Working on this site

All content is Markdown in `content/`. There is no admin dashboard: adding a file and
pushing is how the site, the 3D map, the knowledge graph and the bot all learn about it.

## Content schema

Every file in `content/{projects,roles,writing,sidequests}` has the same frontmatter
(defined in `src/content.config.ts`, validated at build time):

```yaml
title: "Lattice"
summary: "One or two sentences. Embedded as the node's own vector, so it decides where the point sits on the map."
date: 2025-11-01          # when it started (or was published)
end: 2025-12-05           # optional
cluster: systems          # agents | graphs | systems | sidequests | writing
tags: [vector-search, cpp]
edges:                    # typed links into the knowledge graph
  - { rel: written-in, to: cpp }
  - { rel: implements, to: hnsw }
facts:                    # short, precise lines; each becomes its own tiny chunk for the bot
  - "HNSW recall@10 0.984 at 14k QPS on SIFT 100k (25.7x Flat)."
links: { repo: https://github.com/..., demo: https://..., external: https://... }
chat: { priority: normal } # high | normal | low (side quests are low, so the bot only mentions them when asked)
featured: false
draft: false
```

Writing also takes `series`, `part`, `partTitle`, `readingMinutes`. A multi-part series is
a folder: `content/writing/<series>/part-1.md`, `part-2.md` and so on.

## Relations

Only these relation names are allowed (anything else fails the build):
`uses, built, built-at, worked-at, studied-at, learned, led-to, written-up-in, inspired-by,
part-of, competed-in, deployed-on, implements, written-in, teaches, made-with`.

`to` must be a node id (the file path under its collection without extension, for example
`lattice` or `draw-it-on-one-sheet/part-2`) or an entity id from `content/entities.yaml`.

## Rules

- Cognida work is told as what I built, with no company numbers or client names.
- A.G.E.N.T. is a team project: GDG Agentathon 2025, 2nd runner-up, team of four.
- No "open to work" wording anywhere.
- Side quests use my own words and original chalk drawings, never official art.
- Colours have fixed jobs (see `src/styles/global.css`); don't add a hue without one.

## Index

`npm run index` builds `public/index/` (chunks, vectors, graph, layout, meta). CI runs it on
every push with the pinned model `Xenova/all-MiniLM-L6-v2` and `@huggingface/transformers@3.8.1`.
The browser must embed queries with the same model and version.
