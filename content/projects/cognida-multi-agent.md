---
title: "Multi-agent developer and tester system"
summary: "A multi-agent system built with Microsoft AutoGen in which a developer agent writes code and a tester agent checks it, so development and validation run as a loop with specialized roles."
date: 2025-01-15
cluster: agents
role: "Designed and implemented it as an intern"
stack: [Python, Microsoft AutoGen, LLMs]
tags: [multi-agent, autogen, code-generation, testing, automation]
edges:
  - { rel: built-at, to: cognida }
  - { rel: uses, to: autogen }
  - { rel: written-in, to: python }
  - { rel: learned, to: multi-agent }
  - { rel: led-to, to: cognida-interview-platform }
  - { rel: led-to, to: agent }
facts:
  - "Yash built this during his internship at Cognida.ai, starting in January 2025."
  - "It uses Microsoft AutoGen with specialized agents: a developer agent and a tester agent."
  - "The purpose was to automate development and validation workflows."
chat: { priority: normal }
---

## The problem

Writing code with a model is easy. Trusting that code is not. One model that writes and also judges its own work tends to agree with itself.

I wanted to see if splitting the roles would help: one agent whose job is to build, and another whose job is to break.

## The design

Two agents, built on Microsoft AutoGen.

- **Developer agent.** Takes the task and writes code.
- **Tester agent.** Takes the code and the task, writes checks, runs them, and reports what failed and why.

They talk in turns. The developer revises. The tester checks again. The loop stops when the checks pass or a limit is reached.

```
task -> developer -> code -> tester -> pass? -- yes --> done
                       ^               |
                       +---- no -------+   (with the failure report)
```

Separate roles meant separate prompts, and each prompt could be short and focused. The tester never has to be polite about the developer's code.

## What was hard

- **Stopping.** Two agents can argue forever. A turn limit and a clear pass condition are not optional.
- **Vague feedback.** "It doesn't work" teaches the developer nothing. The tester had to return specific, runnable evidence.
- **Trust.** Passing tests written by a model only prove what the model thought to test.

## What I learned

This was an early multi-agent system for me, and it changed how I think. More agents is not more intelligence. The value comes from clear roles and a clear hand-off between them. Later, when I built other systems, I asked the first question differently: not "which agents?" but "can I draw the path?".

## What I would do next

Give the tester real, human-written tests as a floor. Log every turn, so a bad run can be replayed.

**Takeaway: split the roles, bound the loop, and make the hand-off concrete.**
