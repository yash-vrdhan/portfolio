---
title: "Three signs your RAG problem is a search problem"
summary: "Before you add a graph or an agent, check whether the real problem is retrieval. Three signs tell you: the answer exists but is not found, queries and documents use different words, and the same chunk keeps winning."
date: 2026-01-28
cluster: writing
readingMinutes: 4
tags: [rag, search, retrieval, debugging, evaluation]
edges:
  - { rel: teaches, to: rag }
  - { rel: teaches, to: vector-search }
  - { rel: inspired-by, to: rag-design-flaw }
  - { rel: inspired-by, to: lattice }
facts:
  - "Sign 1 of a search problem: the answer is in your documents, but the right chunk is not in the top results."
  - "Sign 2: users and documents use different words for the same thing."
  - "Sign 3: one or two generic chunks show up for many different questions."
  - "Check retrieval first by looking at the retrieved chunks without the model, before adding a graph or an agent."
chat: { priority: low }
---

In my RAG design flaw article, I wrote that most failing systems chose the wrong *kind* of RAG. People asked me a fair follow-up: how do I know if my problem is search?

Here are three signs. I have seen each of them blamed on the model, when the model was fine.

First, one habit. **Look at the retrieved chunks before you look at the answer.** Print the top five for ten real questions. Read them like a human would. Most of what follows comes from doing that.

## Sign 1: the answer is in the data, but not in the top results

Pick a question you know the answer to. Find the passage yourself. Now check: is that passage in the top 5? Top 20?

If it is not, the model never had a chance. A better model will not help. It will write a smoother wrong answer.

This is a search problem. The fix lives in retrieval: how you chunk, which embedding model you use, whether you add keyword search, whether you rerank.

A quick measure: take 20 questions with known answers and count how often the right chunk is in the top k. That is your hit rate. It takes an afternoon to build and it tells you more than any prompt tweak.

## Sign 2: users and documents use different words

Your document says "reimbursement of travel expenses". The user asks "how do I get my cab money back?".

Embeddings help with this, but not always. Domain jargon, acronyms, product names and part numbers are where pure vector search fails, and where plain keyword search shines. If exact terms matter, mix both. That is hybrid search.

Look for the pattern: questions that fail often contain rare words, codes or abbreviations. That is search, not reasoning.

## Sign 3: the same chunks keep winning

Look at the top results across many different questions. If two or three generic chunks, an intro paragraph or a "Terms" section, keep appearing, your chunks are too broad or too noisy. They are close to everything, so they are the best match for nothing.

The fix: smaller, more focused chunks. Remove boilerplate. Add a title or context line to each chunk. Test again.

## What these signs have in common

None of them need a graph or an agent. They are problems with *finding*. Graph RAG helps when the question is about relationships across documents. Agents help when the path cannot be drawn in advance. Neither one fixes a retrieval step that returns the wrong chunks.

If you add them anyway, you get a complicated system that is wrong in a new way.

I ran into this while building Lattice, my vector search engine. Once I could compare an approximate index with exact search, I could see that many "bad answers" were really missing neighbours. Measure retrieval by itself, and you will see it too.

## A worked example

Say a support bot answers "How long is the warranty on model X-200?" with a vague paragraph about warranties in general. Print the top five chunks. Three are general warranty policy, one is about model X-100, and none contains the X-200 table.

Is the model weak? No. The model answered from what it was given. The model name is a rare token, a plain vector search blurred it into "something about warranties", and the right chunk lost. Add a keyword match on the model name, or put the model name in the chunk's title line, and the same model gives a precise answer.

## When to use this

Run this check **before you change your architecture**:

1. Print the top-5 chunks for 10 real questions.
2. Count how often the right chunk is in the top k for 20 known questions.
3. If the hit rate is low, fix search first. If it is high and answers are still wrong, then look at the model, the prompt, or the shape of the problem.

**Takeaway: if the right chunk is not in the top results, nothing downstream can save you. Fix search first.**
