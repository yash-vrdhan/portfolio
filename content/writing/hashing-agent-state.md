---
title: "Hashing agent state to skip repeated LLM calls"
summary: "An LLM call is a function of its inputs. If you hash everything that goes into it, you can cache the answer and skip repeat calls. The trick is deciding what counts as input. A small Python sketch."
date: 2026-10-22
cluster: writing
readingMinutes: 7
tags: [caching, agents, llm, determinism, hashing, cost]
edges:
  - { rel: teaches, to: multi-agent }
  - { rel: inspired-by, to: agent }
  - { rel: inspired-by, to: draw-it-on-one-sheet/part-3 }
facts:
  - "Idea: key a cache of LLM calls by a hash of everything that determines the call: model, prompt template version, parameters, and the relevant state."
  - "Include in the key only what changes the answer. Leave out timestamps and run ids."
  - "A stable hash needs canonical serialization: sorted keys and fixed formatting."
  - "Caching fits deterministic settings and idempotent steps, and is wrong for steps that must be fresh."
chat: { priority: low }
---

Agents repeat themselves.

A run fails at step 7, and you restart. Steps 1 to 6 run again, calling the model again, paying again. Or an agent asks the same question twice because two branches reach the same state. Or you are debugging a prompt in step 5, and every test run replays the expensive first four steps.

There is a clean fix, and it is old: **memoization**. Treat the LLM call as a function. If you have seen these exact inputs before, return the old answer.

The idea is simple. The craft is in deciding what the inputs are.

## The key idea

A cache key is a hash of everything that determines the answer.

```
key = hash(model, prompt_template_version, parameters, relevant_state)
```

Same key, same answer. Different key, call the model.

Notice what I wrote: `relevant_state`. Not the whole state. This is where most people go wrong.

## Step 1: canonical serialization

Hashing needs bytes. If the same data can turn into different bytes, your hash changes and the cache never hits.

```python
import hashlib, json

def canonical(obj) -> str:
    # sorted keys, no extra whitespace, stable for the same data
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True)

def digest(obj) -> str:
    return hashlib.sha256(canonical(obj).encode()).hexdigest()
```

Two dictionaries with the same content in a different order must give the same hash. `sort_keys=True` does that. Without it, you will have silent cache misses and wonder why.

Watch out for floats and sets. Round floats to a fixed precision. Convert sets to sorted lists.

## Step 2: decide what is in the key

This is the design work. Ask: *what, if it changed, would change the answer?*

**Include:**
- the model name and version,
- the prompt template and its version (change the prompt, invalidate the cache),
- parameters such as temperature,
- the part of the agent state the prompt actually reads.

**Leave out:**
- timestamps, run ids, trace ids,
- fields the prompt never sees,
- anything that varies per run but does not affect the answer.

If you hash the whole state, a changing timestamp makes every key unique, and your cache hit rate is zero. If you hash too little, you return a stale answer for a different situation, which is worse, because it is wrong and fast.

A trick: build the key from the exact string you send to the model, plus the model and parameters. If the prompt is identical, the answer should be interchangeable.

## Step 3: wrap the call

```python
import json, os, hashlib

CACHE_DIR = ".llm_cache"

def cached_call(llm, *, model, template_version, params, state_view, prompt):
    key = digest({
        "model": model,
        "template": template_version,
        "params": params,
        "state": state_view,
        "prompt": prompt,
    })
    path = os.path.join(CACHE_DIR, key + ".json")

    if os.path.exists(path):                 # hit
        with open(path) as f:
            return json.load(f)["output"]

    output = llm.complete(model=model, prompt=prompt, **params)   # miss

    os.makedirs(CACHE_DIR, exist_ok=True)
    with open(path, "w") as f:
        json.dump({"output": output, "key_inputs": state_view}, f)
    return output
```

That is the whole thing. A file per key is fine for a laptop. In production, use Redis or a database with a time-to-live, and store the key inputs next to the output so you can see why an entry exists.

## Where this pays off

**Resuming a failed run.** If each step's result is stored under its hash, restarting at step 7 replays steps 1 to 6 from cache, for free. This is a cheap form of checkpointing.

**Developing prompts.** Change the prompt for step 5, and the steps before it still hit the cache. You iterate on one step, not the whole run.

**Repeated sub-questions.** If two branches ask the same thing, you pay once.

**Tests.** You can record real responses once and replay them in CI, so tests are fast and do not call the model.

## Where it is wrong

**Fresh answers.** If the step reads live data (prices, search results, "today"), caching returns an old answer. Put the freshness in the key (a date bucket, a data version) or skip the cache.

**Non-deterministic settings.** With high temperature, you wanted variety. A cache will freeze the first sample. Cache at temperature zero, or accept that a cache means "one sample, reused".

**Side effects.** Never cache a step that posts, sends or writes. Cache the thinking, not the doing. A tool call that charges a card must always run for real.

**Invalidation.** When you change a prompt, the version in the key changes, and the old entries are simply never used. It is easy, but old entries pile up, so set an expiry.

## A note on the agent loop

In my agent loop post I said to save state after each step. A cache keyed by the state hash gives you resume for free. It also tells you something: if two runs reach the same state hash, they are, as far as the model is concerned, the same run.

I find that useful when debugging. "Why did these two runs differ?" becomes "at which step did the hashes first diverge?"

## When to use this

Use state hashing when:

- the step is a pure function of its inputs (same input, same answer is fine),
- calls are slow or expensive,
- you re-run parts of a pipeline often (resume, debugging, tests).

Do not use it when the step needs fresh data, wants varied output, or has side effects.

**Takeaway: an LLM call is a function. Hash everything that determines its answer, and nothing else, and you can skip the calls you have already paid for.**
