---
title: "Software Developer (AI Solutions), Cognida.ai"
summary: "Full-time AI engineer at Cognida.ai since July 2025. I design and build a temporal knowledge graph system, an agentic multimodal RAG workflow, and the Kubernetes deployment pipelines that run AI services on AKS."
date: 2025-07-01
cluster: agents
org: "Cognida.ai"
place: "Hyderabad, India"
tags: [ai-engineer, knowledge-graph, agentic-rag, kubernetes, aks]
edges:
  - { rel: worked-at, to: cognida }
  - { rel: built, to: cognida-knowledge-graph }
  - { rel: built, to: cognida-agentic-rag }
  - { rel: built, to: cognida-aks }
  - { rel: led-to, to: rag-design-flaw }
  - { rel: led-to, to: temporal-knowledge-graphs }
facts:
  - "Since July 2025, Yash has been a Software Developer (AI Solutions) at Cognida.ai in Hyderabad."
  - "He designed and built a temporal, incremental knowledge graph system that turns heterogeneous unstructured data into structured semantic graphs."
  - "He designed an agentic RAG workflow with multimodal input and output for the company's RAG platform."
  - "He authors and maintains Kubernetes manifests and deployment pipelines that run AI services on Azure Kubernetes Service (AKS)."
chat: { priority: high }
---

In July 2025 my internship at Cognida.ai became a full-time role: Software Developer on the AI Solutions team.

## The work

Three things, and they connect.

- **A temporal knowledge graph.** Turns unstructured data of mixed types into a graph that keeps updating, and remembers when facts were true.
- **An agentic RAG workflow.** Adds planning, checking and multimodal input and output to an existing RAG platform, with clear limits.
- **Deployment on AKS.** The manifests and pipelines that make these services run the same way each time.

The graph is for questions about relationships. The RAG workflow is for questions that need more than one look. The deployment work is what makes either of them a product.

## What the job taught me

Most RAG failures are design failures, not model failures. In January 2026 I wrote that down in "The RAG design flaw". Then I wrote the other posts on this site, and built Lattice and GhostChat to understand the layers under my work.

What I'm working toward: agents that are durable, with checkpoints, cached model calls, and evals that run in CI.

**Takeaway: the work is rarely the model. It is the system around it.**
