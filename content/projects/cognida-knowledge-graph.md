---
title: "Temporal knowledge graph from unstructured data"
summary: "A knowledge graph system that turns messy documents, notes and conversations into a structured graph, and keeps it current as new data arrives. Facts carry time, so the graph can answer what was true then, not just what is true now."
date: 2025-07-01
cluster: graphs
role: "Designed and built the system"
stack: [Python, LLM extraction, graph database]
tags: [knowledge-graph, temporal, incremental, extraction, graph-rag]
edges:
  - { rel: built-at, to: cognida }
  - { rel: implements, to: knowledge-graphs }
  - { rel: written-in, to: python }
  - { rel: learned, to: knowledge-graphs }
  - { rel: written-up-in, to: temporal-knowledge-graphs }
  - { rel: led-to, to: cognida-agentic-rag }
facts:
  - "Yash designed and built a temporal, incremental knowledge graph system at Cognida.ai from mid-2025."
  - "The input is heterogeneous unstructured data. The output is a structured semantic graph of entities and relationships."
  - "It is incremental: new data updates the graph, and the system does not rebuild from scratch."
  - "It is temporal: facts carry time, so the graph supports questions about what was true at a given moment."
  - "It supports continuous updates and reasoning over the graph."
chat: { priority: high }
---

## The problem

Companies hold knowledge in places that do not look like a database: documents, notes, emails, call transcripts. Search over them finds passages. It does not tell you how things connect.

A question like "which topics came up with the customers who asked about X?" is not about one passage. It is about relationships across many. I wrote about this gap in "The RAG design flaw". This project was where I lived inside it.

## The design

The system takes unstructured data of mixed types and builds a graph: entities as nodes, relationships as edges, each with a source back to the text it came from.

Three decisions shaped it.

1. **Extract, then resolve.** An LLM reads text and proposes entities and relations. A second step decides whether "the Hyderabad office" and "HYD site" are the same node. Without resolution, a graph fills with duplicates and stops being useful.
2. **Incremental, not batch.** Data keeps arriving. Rebuilding the whole graph for every new document is slow and wasteful. New facts are merged into the existing graph.
3. **Time is part of the fact.** A fact is true for a period. When something changes, the old fact is not deleted. It is closed, and the new one is opened. That lets the graph answer questions about the past.

The temporal part is the one people skip, and the one that matters most once the data is a year old.

## What was hard

- **Extraction is noisy.** The same idea gets named five ways. Schema and resolution rules took more care than the extraction prompt did.
- **Updates are harder than builds.** Merging a new fact means deciding whether it adds, repeats or contradicts what is there.
- **Knowing when a graph is the wrong tool.** Not every question needs one. A lot of design time went into deciding which questions go to the graph and which go to plain retrieval.

## What I would do next

Evals for the graph itself: a fixed set of questions with known answers, run on every change. Better provenance in answers, so a user can click from a claim to the source text.

**Takeaway: a knowledge graph is a model of the world that changes. Design for change first, and size second.**
