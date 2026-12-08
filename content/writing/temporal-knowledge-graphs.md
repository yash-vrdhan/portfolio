---
title: "Temporal knowledge graphs: why time belongs in the graph"
summary: "A knowledge graph that only knows what is true now will give wrong answers about the past. Here is why facts need validity intervals, how incremental updates work, and when you really need this."
date: 2026-06-18
cluster: writing
readingMinutes: 8
tags: [knowledge-graph, temporal, incremental, graph-rag, graphiti, cognee]
edges:
  - { rel: teaches, to: knowledge-graphs }
  - { rel: teaches, to: rag }
  - { rel: inspired-by, to: cognida-knowledge-graph }
  - { rel: inspired-by, to: graphiti }
  - { rel: inspired-by, to: cognee }
facts:
  - "A temporal knowledge graph stores each fact with the time during which it was valid, so the graph can answer questions about the past."
  - "When a fact changes, a temporal graph closes the old fact's validity interval and opens a new one. It does not delete the old fact."
  - "Incremental updates merge new data into the existing graph instead of rebuilding it from scratch."
  - "Graphiti and Cognee are open-source tools for building knowledge graphs from unstructured data with LLMs."
chat: { priority: normal }
---

Here is a small question that breaks many knowledge graphs.

*"Who was the account manager for this customer in March?"*

Your graph says: `Customer A --managed-by--> Priya`. That is true today. In March it was Rahul. A graph that stores only the latest value will answer "Priya" with full confidence, and it will be wrong.

This post is about why that happens, and how to fix it. I have worked on this kind of system, and I will keep this general. The ideas apply to any graph built from data that keeps changing.

## A graph is a snapshot, until you add time

A plain knowledge graph stores triples:

```
(Customer A) --managed-by--> (Priya)
```

It is a snapshot. When Rahul hands over to Priya, the easy thing to do is overwrite the edge. The graph is now "correct" and the history is gone.

For many questions, that is fine. For some it is a quiet disaster:

- "What did we believe about this vendor at the time we approved them?"
- "How did the team change over the last year?"
- "Which of our answers would have been different last quarter?"

If the question has "was", "then" or "changed" in it, you need time.

## Two kinds of time

This is the part people mix up, so let me separate them.

- **Valid time:** when the fact was true *in the world*. Rahul managed the account from January to May.
- **Record time:** when *the system learned* about it. We might only read the handover email in June.

Most real systems need both. Valid time answers "what was true then". Record time answers "what did we know then", which matters for audits.

## The model: facts with intervals

Instead of overwriting, give each edge an interval.

```
(Customer A) --managed-by--> (Rahul)   valid: 2026-01-01 .. 2026-05-14
(Customer A) --managed-by--> (Priya)   valid: 2026-05-14 .. now
```

When new information contradicts an old fact, you do not delete the old one. You **close its interval** and open a new one. Now the question "who was the manager in March?" is a filter: find the edge whose interval contains March.

That is it. It is a small change to the model, and it opens up a whole class of questions.

## The hard part: incremental updates

Data does not arrive once. It arrives forever. If every new document means rebuilding the graph, the system cannot keep up, and it gets slower as the graph grows.

So updates must be **incremental**. When a new document comes in:

1. **Extract** candidate entities and relations from it, usually with an LLM.
2. **Resolve** each candidate against the existing graph. Is "R. Kumar" the same node as "Rahul Kumar"? Without this, you collect duplicates.
3. **Compare** each new fact to what is already there. Three outcomes:
   - it repeats a fact you have (add a new source, nothing else),
   - it adds something new (new edge),
   - it contradicts something (close the old interval, open a new one).
4. **Keep provenance.** Every fact points back to the text it came from.

Step 2 and step 3 are where almost all the work is. The extraction prompt is the easy part, and the part everyone tunes first. Entity resolution and contradiction handling decide whether the graph stays trustworthy after six months.

```python
def apply(fact, graph, now):
    old = graph.find(fact.subject, fact.relation)
    if old and old.object == fact.object:
        old.add_source(fact.source)           # repeat: just more evidence
    elif old and fact.contradicts(old):
        old.valid_to = fact.valid_from or now # close
        graph.add(fact)                       # open
    else:
        graph.add(fact)
```

This is a sketch. Real contradiction detection needs more care: some relations allow many values at once, some allow one.

## Tools

You do not have to build this from nothing. **Graphiti** builds temporal knowledge graphs from streams of data and tracks when facts were valid. **Cognee** turns unstructured data into a graph you can query alongside vectors. I recommend reading how they model time before you design your own. Even if you build your own, you will learn the vocabulary.

## What temporal graphs cost you

- **Bigger graphs.** History never goes away.
- **Harder queries.** Every query has an implicit "as of when?". Default to "now", and let the user say otherwise.
- **Noisy dates.** Text rarely states exact dates. "Last week" has to be resolved against the document's own date, and some facts have no date at all. Store the uncertainty, do not invent precision.
- **Contradiction is not always change.** Two sources may disagree about the *same* time. That is a conflict to surface, not a change to record.

## How this relates to RAG

In my RAG design flaw article I said some questions are about relationships, not passages. Time is another kind of relationship. Plain vector search finds passages that look similar. It does not know that one passage replaced another.

A temporal graph can answer "what was true on that date", then hand the relevant facts, with their sources, to the model. The model gets less text and better evidence.

## When to use this

Use a **temporal** graph when:

- your data keeps changing and old states still matter,
- people ask "as of", "before", "since" or "what changed",
- you need an audit trail of what the system knew when.

Use a **plain** graph when facts are stable, and use **plain retrieval** when your questions are about what a document says. Do not build a graph because it feels more advanced.

**Takeaway: when a fact changes, do not overwrite it. Close its interval and open a new one, and the graph can finally answer questions about the past.**
