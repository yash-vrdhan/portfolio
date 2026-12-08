---
title: "Agentic multimodal RAG workflow"
summary: "An agentic RAG workflow for an existing RAG platform that accepts and returns more than text. A defined set of steps decides what to retrieve, checks the answer, and stops, so responses get better without getting unpredictable."
date: 2025-08-01
cluster: agents
role: "Designed and built the workflow"
stack: [Python, vector search, multimodal LLMs]
tags: [rag, agentic-rag, multimodal, workflow, evaluation]
edges:
  - { rel: built-at, to: cognida }
  - { rel: implements, to: rag }
  - { rel: written-in, to: python }
  - { rel: learned, to: rag }
  - { rel: led-to, to: rag-design-flaw }
  - { rel: led-to, to: draw-it-on-one-sheet/part-1 }
facts:
  - "At Cognida.ai, Yash designed an agentic RAG workflow for the company's existing RAG platform."
  - "The workflow accepts multimodal input and produces multimodal output."
  - "The aim was better response quality and faster responses than plain retrieve-then-generate."
  - "The workflow is explicit: it has defined steps, scoped actions and exit conditions, so the agent is guided and not free-floating."
  - "This work is the source of the lessons in the article The RAG design flaw."
chat: { priority: high }
---

## The problem

The platform already did RAG: retrieve some chunks, send them to a model, answer. It worked for direct questions. It struggled when a question needed more than one look, when a first retrieval was weak, or when the input was not plain text.

The tempting fix was "add an agent". I had seen that go wrong. An agent with no boundaries loops, repeats calls, and adds latency without adding accuracy.

## The design

I treated it as a workflow first and an agent second. The steps are written down:

```
understand the input (text, image, document)
   -> decide what to retrieve, and from where
   -> retrieve
   -> check: is this enough to answer?
        no  -> refine the query, retry (bounded)
        yes -> answer, in the form the user needs
```

The agent decides inside that frame. It cannot call anything it likes, it cannot loop forever, and it has a clear place to stop. Multimodal input is handled at the front, so everything after it works on a common shape.

This is the idea behind my "Draw it on one sheet of paper" series: draw the path you know, and let the model decide only the parts you cannot.

## What was hard

- **Deciding where the agent is allowed to think.** Too much freedom made runs unpredictable. Too little made it a plain pipeline with extra steps.
- **Knowing if it was better.** Fluent answers fool you. You need a fixed set of questions and a way to score them, or you are just guessing.
- **Exit conditions.** The check step needs a real definition of "enough", or it never says yes, or always does.

## What I would do next

Evals in CI so a change cannot quietly make answers worse. Caching repeated model calls. Checkpoints, so a long run can resume.

**Takeaway: an agent in a RAG system should have a job description, with limits and a way to say "done".**
