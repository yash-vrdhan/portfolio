---
title: "Draw it on one sheet of paper (part 1): The sheet"
summary: "Before you reach for an agent, take a sheet of paper and draw every path your system can take. If it fits on one page, it is a workflow, and workflow is plain code."
date: 2026-02-10
cluster: writing
series: draw-it-on-one-sheet
part: 1
partTitle: "The sheet"
readingMinutes: 7
featured: true
tags: [agents, workflow, architecture, design, llm]
edges:
  - { rel: teaches, to: multi-agent }
  - { rel: teaches, to: teaching }
  - { rel: inspired-by, to: agent }
  - { rel: inspired-by, to: cognida-agentic-rag }
  - { rel: inspired-by, to: rag-design-flaw }
facts:
  - "The Draw it on one sheet of paper series has three parts: The sheet, One LLM call, and The agent loop."
  - "Part 1 rule: if every path your system can take fits on one page, it is a workflow, and a workflow is plain code."
  - "The running example is an invoice workflow: read invoice, extract fields, validate, post to ERP."
chat: { priority: normal }
---

Here is a habit that saved me a lot of time.

Before I build anything with LLMs, I take a sheet of paper. I draw boxes for each step, and arrows for what happens next. Then I ask one question.

**Does it fit on one sheet?**

If it does, I do not need an agent. I need a workflow. And a workflow is just code.

I have not always done this. I have built agent systems where the "agent" was a straight line of five steps in a trench coat. I've done this too. So let me show you the sheet, and what it tells you.

## The example: an invoice

Let's use a task everyone understands. A company receives invoices. For each one we want to:

1. read the invoice,
2. extract the fields (vendor, date, amount, tax id),
3. validate them,
4. post the result to the ERP system.

Draw it:

<!-- sketch: sheet -->

```
 [ read invoice ] -> [ extract fields ] -> [ validate ] -> [ post to ERP ]
                                               |
                                               +-- fail --> [ send to a human ]
```

That is the whole sheet. Five boxes and two arrows out of "validate". Every path the system can take is on it. I can point at any invoice and say exactly which boxes it will visit.

That sentence is the test. **If you can say in advance which boxes a given input will visit, you have a workflow.**

## What the sheet tells you

A workflow has properties that make life easy.

- **It is predictable.** The same input takes the same path. You can write a test for each path.
- **It is cheap.** Every box costs what it costs. No surprise loops.
- **It is debuggable.** When it fails, you know which box. You read that box's input and output.
- **It is plain code.** A function per box, called in order. Maybe a queue between them. No framework needed.

```python
def process_invoice(pdf):
    text = read(pdf)
    fields = extract(text)
    problems = validate(fields)
    if problems:
        return send_to_human(fields, problems)
    return post_to_erp(fields)
```

Nothing clever. And this is what you want in production. Boring code that you can reason about at 2 a.m.

## Why people skip the sheet

I see three reasons, and I have felt each one.

**1. The word "agent" is exciting.** It sounds like progress. A box that says "agent" on a diagram feels smarter than a box that says "function".

**2. LLMs make every step feel possible.** Once a model can read a PDF, you start to think the model should do everything. But "can" is not "should".

**3. We draw the system after we build it.** We pick the tool, then the diagram becomes a description of the tool. Do it the other way round. Draw first. Pick the tool after.

This is the same mistake I wrote about in the RAG design flaw: choosing the technique first and understanding the problem later.

## The rule

Here is the rule for this whole series. I will say it once, plainly.

- If every path fits on one sheet, it is a **workflow**. Use code.
- If one step is fuzzy, add **one LLM call** at that step. (Part 2.)
- If you cannot draw the path in advance, you need an **agent loop**. (Part 3.)

Part 1 is only about the first line. Most systems I have seen belong there, or one step away from it.

## A test you can run today

Take a system you work on. Draw it. Use a real pen if you can. Some things happen when you do.

- You find a box you cannot name. That box is where the bugs live.
- You find two arrows leaving a box with no condition on them. Write the condition. If you cannot, you do not yet know how the system decides.
- You find a loop. Ask: does it have an exit? What is the maximum number of times it can run?

If the sheet overflows, that is information too. It does not mean you need an agent. It might mean you have two systems pretending to be one. Split them and draw two sheets.

## What about the fuzzy parts?

Look at the "extract fields" box in the invoice example. Invoices are messy. One is a clean PDF. One is a phone photo, crooked. Another has the total in a different place. A regex will not save you.

That box is **fuzzy**. The input varies in ways you cannot list in advance.

But notice what is *not* fuzzy: the order of the boxes. Read, extract, validate, post. The fuzziness lives inside one box, not in the arrows between boxes. That is the key insight, and it is where part 2 starts.

## When to use this

Use the sheet **every time, before you choose a tool**. It takes five minutes. Use plain workflow code when:

- you can list the steps in advance,
- the order does not depend on what the model "decides",
- you need to explain exactly what happened for any given input.

Reach for something more only if the sheet tells you to.

**Takeaway: if you can draw every path on one sheet of paper, you do not have an agent problem. You have a workflow, and workflows are just code.**

*Next: part 2, one LLM call. Where exactly do you add a model to a workflow?*
