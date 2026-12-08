---
title: "Draw it on one sheet of paper (part 3): The agent loop"
summary: "Some tasks cannot be drawn in advance, because the next step depends on what you just found. That is when you need an agent loop: plan, act, observe. Keep it on a short leash."
date: 2026-04-08
cluster: writing
series: draw-it-on-one-sheet
part: 3
partTitle: "The agent loop"
readingMinutes: 8
tags: [agents, react, agent-loop, planning, guardrails]
edges:
  - { rel: part-of, to: draw-it-on-one-sheet/part-1 }
  - { rel: teaches, to: multi-agent }
  - { rel: inspired-by, to: agent }
  - { rel: inspired-by, to: cognida-multi-agent }
  - { rel: led-to, to: workflow-graph-or-react-agent }
  - { rel: led-to, to: hashing-agent-state }
facts:
  - "Part 3 rule: use an agent loop (plan, act, observe) only when you cannot draw the path in advance."
  - "An agent loop needs three limits: a maximum number of steps, a scoped set of tools, and a clear exit condition."
  - "The running example for part 3 is a research task: find out whether a vendor is safe to pay."
chat: { priority: normal }
---

So far in this series we drew a sheet (part 1), and then added one LLM call inside one box (part 2). Both times, we knew the path in advance.

Now let's change the task so that we cannot.

## A task you cannot draw

Take the invoice from the earlier parts. Suppose validation passes, but a reviewer asks: *"Is this vendor safe to pay?"*

Try to draw the sheet.

- Search the vendor's name. Then what? It depends on what comes back.
- If there is a website, read it. If not, look for registry entries.
- If the registry shows a different legal name, search that one.
- If two sources disagree, find a third.

Where do the arrows go? I cannot tell you. Neither can you. **The next step depends on what the last step found.**

<!-- sketch: loop -->

That is the signal. The sheet overflows, and not because the system is big. It overflows because the path is decided by the data, at run time.

## The loop

When you cannot draw the path, you draw the *loop* instead.

```
        +----------------------------------+
        |                                  |
        v                                  |
   [ PLAN: what do I need next? ]          |
        |                                  |
        v                                  |
   [ ACT: call one tool ]                  |
        |                                  |
        v                                  |
   [ OBSERVE: what came back? ] -----------+
        |
        +-- enough? --> [ ANSWER ]
```

That is an agent. It is not magic. It is a `while` loop where a model chooses the next tool.

```python
def research(question, tools, max_steps=8):
    notes = []
    for step in range(max_steps):
        action = llm.next_action(question, notes, tools)   # plan
        if action.kind == "finish":
            return action.answer
        result = tools[action.tool](**action.args)         # act
        notes.append((action, result))                     # observe
    return best_effort_answer(question, notes)             # budget hit
```

Notice what I drew around it. Everything that makes this safe is *outside* the model.

## The three limits

An agent without limits does not reason. It drifts. I have seen agents repeat the same search six times and call it thinking. These are the three limits I always set.

**1. A step budget.** `max_steps=8`. When it is gone, you stop and return what you have, flagged as incomplete. Never let a loop run until the model feels done.

**2. Scoped tools.** The agent can search and read pages. It cannot send email or post to the ERP. Give it the smallest set of tools that can do the job, each with a narrow, typed input.

**3. An exit condition you can name.** "Stop when two independent sources confirm the legal name and registration status." If you cannot write that sentence, the agent has no idea when to stop, and neither do you.

I would add a fourth for anything that matters: **log every step**. Plan, tool, arguments, result. Without a trace, a loop is a black box. With one, it is a story you can read.

## Loop inside a workflow

Here is the move I like most. You do not have to choose between a workflow and an agent for the whole system. Put the agent in one box.

```
 [ read ] -> [ extract ] -> [ validate ] -> [ RESEARCH (agent loop) ] -> [ score ] -> [ report ]
```

The sheet is still there. Five of the boxes are deterministic or single calls. One box contains a loop. The agent has freedom where the path is genuinely unknown, and nowhere else.

This is how my team's A.G.E.N.T. is shaped. The root is a fixed sequence. Research is a web-search agent, the one step where the path depends on what the web returns. It runs in parallel with validation inside a ParallelAgent, because the two do not depend on each other, and it is a bounded step, not an open loop. Everything around it, I could draw.

## Signs you picked a loop too early

- Your agent calls the same tools in the same order every time. That is a workflow. Draw it.
- You are adding "reflection" steps because answers are wrong. Check your retrieval and your inputs first.
- Latency and cost went up and quality did not.
- You cannot say why a given run took 14 steps.

## Signs you really need one

- The number of steps varies a lot between inputs.
- The choice of tool depends on earlier results.
- A human doing this task would say "it depends, let me look".
- You can say what "done" looks like, even if you cannot say how to get there.

## Make it durable

A loop that runs for a few minutes can fail halfway. Save state after each step so it can resume. And if a step is expensive and its input has not changed, do not redo it. Both are topics for later posts.

## Reading the trace

When a run goes wrong, I read the trace from the top and ask one question at each step: *given only what the agent knew here, was this a reasonable next move?* If yes, the problem is later. If no, I have found the step to fix, and the fix is usually in the tool description, the exit condition, or the information the agent was given. It is rarely "use a smarter model".

## When to use this

Use an agent loop when:

- you cannot draw the path in advance,
- you can bound it with a step budget, scoped tools and an exit condition,
- you will log every step so a person can read what happened.

Use a workflow, or one call, in every other case.

**Takeaway: an agent is a loop where the model picks the next step. Reach for it only when the path cannot be drawn, and keep it on a short leash.**

*That's the series. Draw the sheet. Add one call. Add a loop only when the sheet cannot hold the path.*
