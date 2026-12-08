---
title: "Draw it on one sheet of paper (part 2): One LLM call"
summary: "When one box on your sheet is genuinely fuzzy, add exactly one LLM call there. Keep the arrows deterministic, and keep the model's output small, typed and checked."
date: 2026-03-04
cluster: writing
series: draw-it-on-one-sheet
part: 2
partTitle: "One LLM call"
readingMinutes: 8
tags: [agents, llm, structured-output, validation, workflow]
edges:
  - { rel: part-of, to: draw-it-on-one-sheet/part-1 }
  - { rel: teaches, to: multi-agent }
  - { rel: teaches, to: rag }
  - { rel: inspired-by, to: agent }
facts:
  - "Part 2 rule: add exactly one LLM call, and only at the step where the input is genuinely fuzzy."
  - "Keep the LLM output small and typed, and validate it in code before the next step."
  - "In the invoice example, the fuzzy step is extracting fields from messy invoices. Validation stays deterministic."
chat: { priority: normal }
---

In part 1 we drew a sheet. Four boxes in a row: read the invoice, extract fields, validate, post to the ERP. Every path fit on the page, so it was a workflow, and a workflow is code.

But I left one thing hanging. The box that says "extract fields" is not like the others.

## Find the fuzzy box

Look at your sheet and ask of each box: *can I write this as rules?*

- "Validate": check the tax id has 15 characters, the amount is a positive number, the date is not in the future. Yes, rules.
- "Post to ERP": call an API with a payload. Yes, rules.
- "Read invoice": turn a PDF into text. Mostly a library.
- "Extract fields": find the vendor, total and date in a page that looks different every time. No. Not as rules.

That is the fuzzy box. The input varies in ways I cannot list. This is the one place where a language model earns its keep.

<!-- sketch: one-call -->

```
 [ read ] -> [ EXTRACT (LLM) ] -> [ validate ] -> [ post ]
                  ^
        the only fuzzy step
```

## Add exactly one call

The rule of part 2 is simple: **one LLM call, in one box.**

Not a chain of five calls. Not a "planner" that decides the next box. The arrows stay where I drew them. The model fills a box. It does not rewrite the sheet.

Here is a sketch.

```python
from pydantic import BaseModel, Field

class Invoice(BaseModel):
    vendor: str
    tax_id: str
    date: str          # ISO 8601
    total: float
    currency: str = Field(default="INR")
    reasoning: str     # why the model picked these values

def extract(text: str) -> Invoice:
    raw = llm.complete(
        system="Extract invoice fields. Return JSON only.",
        user=text,
    )
    return Invoice.model_validate_json(raw)
```

Three things in this snippet are doing real work.

**The output is small and typed.** I ask for six fields, not a free-form essay. A typed result can be checked by code.

**There is a `reasoning` field.** When a value looks wrong later, I can read why the model chose it. That field is cheap and it is the start of an evidence trail.

**Parsing is strict.** If the model returns something that does not fit the type, the call fails loudly. It does not quietly pass junk down the line.

## Check the output with code

Now the important part. The next box, validation, does not trust the model. It uses rules.

```python
def validate(inv: Invoice) -> list[str]:
    problems = []
    if len(inv.tax_id) != 15:
        problems.append("tax id must be 15 characters")
    if inv.total <= 0:
        problems.append("total must be positive")
    if inv.date > today_iso():
        problems.append("date is in the future")
    return problems
```

This is the pattern I trust most: **a fuzzy step followed by a deterministic check.** The model proposes. Code disposes.

I used the same idea in a team project, A.G.E.N.T., which audits invoices. There, six GST checks are plain code. An LLM does not get to decide if a registration number is well formed. The LLM helps where the input is messy, and the rules guard the gate.

## Three mistakes I have made

**1. Letting the model drive the flow.** "If the invoice looks suspicious, call the research tool." That sounds nice. But now the arrows depend on the model's mood. Put that decision in code, using the validation output.

**2. Free text out.** If the model returns prose and the next step has to parse it, you have created a second fuzzy box. Ask for structure. Validate it.

**3. Many calls where one would do.** "First summarize, then extract, then clean." Try a single call with a clear schema first. Add a second only when you can show the first is not enough.

## What if the model is wrong?

It will be, sometimes. The sheet helps you plan for that.

- Validation catches the structural errors. Send those invoices to a human box.
- For the quiet errors, where the value looks fine but is wrong, add a check that compares the extracted total to the sum of the line items.
- Keep a small set of invoices with known answers. Run them whenever you change the prompt. This is your first eval, and it can be ten files in a folder.

None of this needs an agent. It is a workflow with one fuzzy box, and some careful edges.

## Where RAG fits

If the fuzzy box needs outside knowledge, retrieval is still one box, not a new architecture. In A.G.E.N.T., the policy check retrieves the relevant rules and then one call interprets them against the invoice. Retrieve, then one call, then a check. Still on one sheet.

## Retries, briefly

When validation fails, you have two options. Send the invoice to a human, or retry the extraction once with the validation errors added to the prompt. The second one is still one call in one box, with a bounded retry. Keep it to one retry. If a second try does not fix it, the input is probably bad, and a person should look.

## When to use this

Add one LLM call when:

- one step takes messy input (text, scans, free-form requests),
- the output can be made small and typed,
- the next step can verify it with code.

Do not add it when:

- the step can be written as rules (use rules),
- the model would choose the next step (that is part 3, and it needs a reason).

**Takeaway: a model belongs inside a box, not between the boxes. Put one call where the input is fuzzy, and check its answer with code.**

*Next: part 3, the agent loop. What if you really cannot draw the path?*
