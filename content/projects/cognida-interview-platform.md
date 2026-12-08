---
title: "AI interview platform"
summary: "An interview platform where LLMs generate context-aware questions, evaluate the answers and score them. Built during an internship."
date: 2025-03-01
cluster: agents
role: "Built it as an intern"
stack: [Python, LLMs, prompt design]
tags: [llm, evaluation, scoring, prompt-engineering, product]
edges:
  - { rel: built-at, to: cognida }
  - { rel: written-in, to: python }
  - { rel: learned, to: rag }
  - { rel: led-to, to: cognida-agentic-rag }
facts:
  - "Yash built an AI-powered interview platform during his internship at Cognida.ai."
  - "LLMs generate context-aware questions, evaluate the candidate's answers and score them."
  - "The questions depend on context, so each interview is not a fixed list."
chat: { priority: normal }
---

## The problem

Interviews are uneven. Question sets get stale. Scoring depends on who is in the room. The idea was a platform that asks questions that fit the context, then evaluates answers in a consistent way.

## The design

Three jobs, each its own step.

1. **Generate.** Given the role and context, produce questions that fit. Not a fixed bank.
2. **Evaluate.** Read an answer against what a good answer should contain.
3. **Score.** Turn the evaluation into a score that can be compared.

I kept those apart on purpose. If one prompt generates, judges and scores, you cannot tell which part went wrong.

## What was hard

- **Scoring is subjective.** A model's score is only useful if it is stable. The same answer must not score differently on two runs. Clear rubrics helped more than clever prompts.
- **Context without leakage.** The question should use context, but should not give the answer away.
- **Fairness.** I learned to treat any model-produced score as a suggestion that a person can read, check and overrule.

## What I took from it

This was a full product, not a script. I learned that the model call is the small part. The rest is structure: inputs, rubrics, checks, and a way to see what happened.

## What I would do next

A fixed evaluation set, so I can tell whether a prompt change helps or hurts, and a visible reason attached to every score.

**Takeaway: separate generating from judging, and give the judge a rubric.**
