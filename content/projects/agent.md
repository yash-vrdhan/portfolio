---
title: "A.G.E.N.T."
summary: "A multi-agent system built with Google ADK that audits government procurement invoices: extraction, validation (deterministic GST checks plus policy RAG), research, scoring and a final report with an evidence trail. Team of four, 2nd runner-up at GDG Agentathon 2025."
date: 2025-12-20
end: 2025-12-21
cluster: agents
featured: true
role: "Team of four. I wrote the ADK orchestration, root orchestrator, PDF pipeline, execution logging and ADK wrapper."
stack: [Python, Google ADK, Gemini, ChromaDB, FastAPI, Streamlit, PostgreSQL]
tags: [multi-agent, google-adk, rag, governance, hackathon, evidence-trail]
edges:
  - { rel: uses, to: google-adk }
  - { rel: uses, to: chromadb }
  - { rel: uses, to: fastapi }
  - { rel: written-in, to: python }
  - { rel: competed-in, to: gdg-agentathon-2025 }
  - { rel: learned, to: multi-agent }
  - { rel: learned, to: rag }
  - { rel: led-to, to: draw-it-on-one-sheet/part-1 }
  - { rel: written-up-in, to: draw-it-on-one-sheet/part-1 }
  - { rel: written-up-in, to: draw-it-on-one-sheet/part-2 }
  - { rel: written-up-in, to: workflow-graph-or-react-agent }
  - { rel: deployed-on, to: cloud-run }
facts:
  - "A.G.E.N.T. is a team project by four people, built for GDG Agentathon 2025 in December 2025. It placed 2nd runner-up."
  - "Yash wrote the Google ADK orchestration refactor, the root orchestrator, the PDF pipeline, the execution logging and the ADK wrapper."
  - "The agents are: extraction (Gemini vision), validation (6 deterministic GST checks plus GFR policy RAG on ChromaDB), research (web search), scoring (4 integrity scores) and writer."
  - "The root agent is a SequentialAgent: extraction runs first, then validation and research run in a ParallelAgent, then scoring, then the writer."
  - "The four integrity scores are financial, compliance, risk and technical."
  - "Every agent returns a reasoning field. These flow through session state into the final report as an evidence trail."
  - "The final decision is one of APPROVE, REJECT or REVIEW_REQUIRED."
  - "The system is designed to run serverless on Google Cloud Run."
  - "The deterministic GST checks are plain code, not LLM calls: format, existence, status, name match, registration validity and HSN/SAC alignment."
chat: { priority: high }
---

## The problem

Government procurement invoices are checked by hand. A reviewer opens a PDF, looks up the vendor's GST registration, compares the amounts to the policy rules, and writes a note. It is slow. It is also hard to audit later, because the reasoning lives in someone's head.

We wanted a system that does the first pass and shows its work.

## What we built

A.G.E.N.T. is a multi-agent system on Google ADK. One invoice goes in. A report comes out, with a decision (approve, reject, review required), four integrity scores, a list of anomalies, and an evidence trail.

```
Root (SequentialAgent)
 1. Extraction   - reads the invoice with Gemini vision
 2. ParallelAgent
      Validation - 6 GST checks, then policy RAG (ChromaDB)
      Research   - vendor profile via web search
 3. Scoring      - financial, compliance, risk, technical
 4. Writer       - the final report
```

Notice what is *not* an agent loop here. The path is known in advance. Extraction always comes first. Validation and research never depend on each other, so they run in parallel. This is a workflow with a few fuzzy steps, not a free-roaming agent. I wrote about that idea in the "Draw it on one sheet" series.

## The design choices I care about

- **Deterministic where it can be.** Six GST checks are plain code: format, existence, status, name matching, registration validity, and HSN/SAC alignment. An LLM does not get to decide whether a registration number has 15 characters.
- **RAG only where the rules are text.** Policy compliance (GFR rules) is the part that needs retrieval, so that is where ChromaDB lives.
- **Reasoning as a field.** Every agent has to say why. Those reasons travel through session state and end up in the report. A reviewer can read the trail and disagree with a specific step.

## My part

This was a team of four. I wrote:

- the Google ADK orchestration refactor and the root orchestrator,
- the PDF pipeline that gets an invoice into the extraction agent,
- execution logging, so every run leaves a readable record,
- the ADK wrapper that the API and UI call.

The rest of the system was team work, and I am not going to claim it as mine.

## What was hard

- **Agents sharing state.** ADK agents talk through session state with an `output_key`. When agents run in parallel, you have to decide which agent owns which key. Clear ownership keeps the evidence trail readable.
- **Debugging a pipeline you cannot see.** That is why I built execution logging early. When a score looked wrong, I could replay what each agent saw.
- **Time.** It was a hackathon. We shipped a mock GST API behind a clean client, so a real one can replace it.

## What I would do next

Checkpoint each step so a failed run resumes, not restarts. Cache repeated LLM calls. Put evals in CI, with a set of invoices that have known answers. The system is designed to run serverless on Cloud Run, and the next step is proving that with a real deployment.

**Takeaway: when the path is known, draw it as a workflow, and spend your LLM calls only on the fuzzy steps.**
