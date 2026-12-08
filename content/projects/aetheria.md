---
title: "Aetheria"
summary: "A browser-based virtual forest workspace built with React Three Fiber: shader-driven 3D realms, post-processing, adaptive performance, ambient audio and focus tools. A frontend-taste side quest."
date: 2026-09-04
end: 2026-12-06
cluster: sidequests
role: "Sole author"
stack: [React, React Three Fiber, Three.js, Vite, GSAP, GLSL]
tags: [frontend, three-js, shaders, performance, creative-coding]
links:
  repo: https://github.com/yash-vrdhan/aetheria_workspace
  demo: https://yash-vrdhan.github.io/Aetheria_workspace/
edges:
  - { rel: uses, to: react }
  - { rel: uses, to: threejs }
  - { rel: written-in, to: typescript }
  - { rel: learned, to: threejs }
facts:
  - "Aetheria is a virtual forest workspace in the browser, hosted on GitHub Pages."
  - "It has several 3D realms built with Three.js and React Three Fiber, including a wind-swayed pine forest, an aurora lake and a sky garden."
  - "Shaders drive effects like the aurora, and post-processing adds bloom, vignette and film grain."
  - "Quality adapts to the device with PerformanceMonitor and AdaptiveDpr. Rendering pauses when the tab is hidden, and each realm is code-split so only the active one loads."
  - "It also has an ambient sound mixer, a Pomodoro timer, notes and a kanban board."
chat: { priority: low }
---

## Why

Most of my work is backend: agents, retrieval, protocols. You cannot see it. I wanted a project where the result is on screen, and where taste matters as much as correctness.

Aetheria is a calm place to work. A 3D forest with weather, a day and night cycle tied to your clock, and a few tools beside it: a focus timer, notes, a task board, and a layered sound mixer.

## What it does

- **Realms.** Instanced, wind-swayed pines with fireflies. A lake with a shader-driven aurora. Floating islands with drifting petals.
- **Cinematic touches.** Bloom, vignette and film grain, a camera fly-in, cursor parallax.
- **Adaptive performance.** The scene measures its own frame rate and lowers resolution when it struggles. It stops rendering when the tab is hidden. Each realm loads only when you enter it.

## What it taught me

Performance is a feature you design, not something you fix at the end. Instancing, code splitting and adaptive resolution are the same idea I use in backends: do less work, and do it later.

I also learned how much of "looking good" is restraint. A little grain and a slow camera do more than a lot of particles.

## What I would do next

Let people save their own scenes, and test on more low-end devices.

**Takeaway: a smooth 3D scene is mostly about the work you skip.**
