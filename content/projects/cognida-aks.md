---
title: "Kubernetes manifests and pipelines on AKS"
summary: "Kubernetes manifests and deployment pipelines that run AI services on Azure Kubernetes Service, so new versions ship the same repeatable way every time."
date: 2025-08-01
cluster: systems
role: "Authored and maintained the manifests and pipelines"
stack: [Kubernetes, Azure Kubernetes Service, Docker, CI/CD, YAML]
tags: [kubernetes, aks, devops, deployment, ci-cd]
edges:
  - { rel: built-at, to: cognida }
  - { rel: deployed-on, to: kubernetes }
  - { rel: uses, to: kubernetes }
  - { rel: learned, to: kubernetes }
facts:
  - "Yash wrote and maintained Kubernetes manifests and deployment pipelines for AI services on Azure Kubernetes Service (AKS) at Cognida.ai."
  - "The aim was that an AI service deploys the same way every time, from a pipeline, with the configuration kept in version control."
chat: { priority: low }
---

## The problem

An AI service that only runs on one laptop is a demo. To be a product, it has to start the same way in every environment, restart when it fails, and be updated without someone typing commands from memory.

## The design

Everything is a file in version control.

- **Manifests** describe what runs: the container image, the resources it asks for, its configuration, and how traffic reaches it.
- **Pipelines** build the image, test it, and apply the manifests to the cluster.
- **Configuration and secrets** stay out of images. The same image runs in every environment, and only the settings change.

The rule: if it is not in a file, it does not exist.

## What was hard

- **Resource sizing.** AI services can be heavy. Too little and they get killed. Too much and they waste money.
- **Readiness.** A service that loads a large model takes time to start. If Kubernetes sends traffic too soon, users see errors. Health checks must describe what "ready" really means.
- **Keeping environments alike.** Small differences between environments are where deployments fail.

## What I took from it

AI engineers who can also deploy are far more useful to a team. Knowing how the service will run changes how I write it: smaller images, clear config, honest health checks.

## What I would do next

Better rollout safety, such as gradual releases with automatic rollback, and a pipeline step that runs a quick evaluation before a new version takes traffic.

**Takeaway: deployment is part of the design. If a service cannot be redeployed by a pipeline, it is not finished.**
