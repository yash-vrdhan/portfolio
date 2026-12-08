---
title: "Workflow, graph or ReAct agent? Same task, three ways"
summary: "I take one invoice-checking task and build it three ways: a plain workflow, a graph of nodes, and a ReAct agent loop. What each is good at, what each costs, and what I would measure to choose."
date: 2026-07-14
cluster: writing
readingMinutes: 8
tags: [agents, react, langgraph, workflow, architecture, evaluation]
edges:
  - { rel: inspired-by, to: draw-it-on-one-sheet/part-3 }
  - { rel: teaches, to: multi-agent }
  - { rel: teaches, to: langgraph }
  - { rel: inspired-by, to: agent }
  - { rel: inspired-by, to: cognida-agentic-rag }
facts:
  - "Same task three ways: a plain workflow in code, a graph of nodes with shared state, and a ReAct agent loop."
  - "This post has no benchmark numbers. It describes qualitative differences and lists what to measure: success rate, cost per run, latency spread, and failure modes."
  - "Rule of thumb: choose the least flexible design that still solves the task."
chat: { priority: low }
---

I keep getting the same question: should this be a workflow, a graph, or an agent?

I could answer with an opinion. Instead, let me take one task and build it three ways. I will not give you benchmark numbers, because I have not run a fair study and I do not want to invent one. I will tell you what each design is like, and what I would measure to decide.

## The task

An invoice comes in. We must read it, extract the fields, validate them, and if something looks off, check the vendor before deciding: approve, reject, or send to a human.

It is the example from my "Draw it on one sheet of paper" series. Most of it is a straight line. One part, vendor checking, is open-ended.

## Way 1: a plain workflow

Plain code. Each step is a function. The order is in the code.

```python
def run(pdf):
    inv = extract(read(pdf))             # one LLM call
    problems = validate(inv)             # rules
    if not problems:
        return post(inv)
    profile = check_vendor(inv.vendor)   # one LLM call + a fixed search
    return decide(inv, problems, profile)
```

**Good at:** predictability. Same input, same path. Easy to test, easy to read, cheap.

**Weak at:** anything the code did not anticipate. `check_vendor` runs one fixed search. If the first result is useless, the workflow does not know to try something else.

**Failure mode:** quietly shallow. It does what you wrote, and nothing more.

## Way 2: a graph

Now make the flow explicit data: nodes (steps), edges (transitions), and shared state. This is what frameworks like LangGraph and the ADK's sequential and parallel agents give you.

```
        +--> [ validate ] --+
[ extract ]                 +--> [ score ] --> [ report ]
        +--> [ research ] --+
```

Here validation and research run in parallel, because they do not depend on each other. A conditional edge can route to a human when scores are low. State is saved between nodes.

**Good at:** structure with visibility. You get parallelism, retries per node, saved state, and a diagram that matches the code. Adding a step is adding a node.

**Weak at:** open-ended exploration. The graph is still drawn in advance. A node can contain an LLM call, but the paths are the ones you drew.

**Failure mode:** a graph that grows into a maze of conditional edges because you keep adding special cases. At that point, ask if you are really encoding a loop.

My team built A.G.E.N.T. in this style, because the path was known: extraction, then validation and research together, then scoring, then a report.

## Way 3: a ReAct agent

ReAct means: **Re**ason, then **Act**, then observe, and repeat. Give the model a goal and a set of tools. It decides what to do next.

```python
def agent(pdf, tools, max_steps=10):
    notes = [f"Task: process this invoice: {pdf}"]
    for _ in range(max_steps):
        step = llm.next(notes, tools)
        if step.done:
            return step.decision
        notes.append(tools[step.tool](**step.args))
    return "needs human"
```

**Good at:** tasks where the path depends on what you find. If the vendor has two legal names, the agent can search the second. You wrote no code for that case.

**Weak at:** everything else. It is slower and costs more per run. The number of steps varies. It can repeat itself. It is harder to test, because the same input can take different paths.

**Failure mode:** drift. Looping, redundant tool calls, a confident decision on thin evidence.

## What the three have in common

All three run the same steps for a clean invoice. The difference shows up on the odd ones: the crooked scan, the vendor with an alias, the amount that does not add up.

| | Workflow | Graph | ReAct agent |
|---|---|---|---|
| Path | fixed in code | fixed in a graph | chosen at run time |
| Predictability | highest | high | lowest |
| Handles surprises | no | partly | yes |
| Testability | easy | easy per node | hard |
| Cost per run | lowest | low | highest, and varies |
| Needs limits | no | no | step budget, tool scope, exit |

## What I would measure

I said no made-up numbers, so here is the study I would run instead. Take a fixed set of invoices with known correct decisions. Include ordinary ones, and a deliberate set of odd ones. Run each design on all of them, and record:

1. **Success rate**, split into ordinary and odd invoices. I expect the agent to win on the odd ones. I would check, not assume.
2. **Cost per run**, in model calls and tokens, and how widely it varies.
3. **Latency**, including the slowest runs, not just the average.
4. **Failure modes.** For every wrong answer, which kind of failure was it?
5. **Reruns.** Run the same invoice several times. How often do you get different outcomes?

If the odd cases are 2% of your traffic, the numbers may show that a workflow plus a human queue beats an agent. If they are 40%, the other way.

## My default

Start with the least flexible design that solves the task. Move to the next only when you can name the failure that forces you.

- Start with the **workflow**.
- Move to a **graph** when you need parallel branches, retries, saved state or visibility.
- Put a **ReAct loop** in a single node when one step cannot be drawn.

That last move is my favourite. You keep the sheet, and you give the agent one small room.

## When to use this

- Path known and short: **workflow**.
- Path known, but with parallel branches, state or long runs: **graph**.
- Path depends on what you find: **agent loop**, in one node, with limits.
- Unsure: write down the failure that would make you change designs, and test for that.

**Takeaway: pick the least flexible design that solves the task, then measure the odd cases before you pay for more flexibility.**
