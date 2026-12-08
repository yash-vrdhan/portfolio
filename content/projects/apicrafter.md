---
title: "apicrafter"
summary: "A terminal-first API client, like a small Postman for the command line, published on PyPI as apicrafter-cli. It has collections, environments, history, assertions and a K9s-style terminal UI."
date: 2025-09-05
end: 2025-12-29
cluster: sidequests
role: "Sole author"
stack: [Python, httpx, Textual, PyPI, GitHub Actions]
tags: [cli, developer-tools, packaging, tui]
links:
  repo: https://github.com/yash-vrdhan/apicrafter
edges:
  - { rel: written-in, to: python }
  - { rel: deployed-on, to: pypi }
  - { rel: learned, to: python }
facts:
  - "apicrafter is published on PyPI as apicrafter-cli, version 0.1.7."
  - "It supports GET, POST, PUT, DELETE, PATCH, HEAD and OPTIONS, with JSON, form and raw bodies."
  - "It has collections, environments with {{VARIABLE}} substitution, request history with timings, and basic assertions on responses."
  - "It has an interactive prompt mode and a K9s-style terminal UI built with Textual."
  - "A CI pipeline builds and releases the package to PyPI."
chat: { priority: low }
---

## Why

I live in the terminal. Every time I wanted to poke an API, I opened a GUI client, waited for it, and clicked around. I wanted the useful 20% of that in a command.

## What it does

```bash
pip install apicrafter-cli
apicrafter send GET https://api.example.com/users
apicrafter interactive
```

Send requests. Save them in collections. Switch between dev and prod with environments and `{{VARIABLE}}` substitution. Look at the history with response times. Assert on status codes and body content. There is a K9s-style TUI for people who prefer to navigate.

## What it taught me

This is a side quest, and the lesson was not the HTTP part. It was **shipping a package**. Versioning, a clean `pyproject.toml`, a release pipeline that publishes to PyPI, a changelog, a README that gets someone running in two minutes.

I also learned that a TUI is a real interface. Keybindings, focus, and empty states all need design.

## What I would do next

Import and export of Postman collections, and request chaining.

**Takeaway: a project is not done when it works on your machine. It is done when a stranger can `pip install` it.**
