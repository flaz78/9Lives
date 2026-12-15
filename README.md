<p align="center">
  <img src="assets/Top_9Lives.png" alt="9Lives Top" width="600"/>
</p>

# 9Lives
🚀 **Personal AI agents, under your control.**

9Lives is a **local-first runtime for AI agents** that lets you run autonomous agents on your own infrastructure.

Run your agents on:

- Raspberry Pi
- Personal computers
- Private servers
- Home labs

Create **Lives (agents)**, give them **Skills (tools)**, and orchestrate them with **Crews**.

---

<h2 align="center">🎬 Demo</h2>
<h3 align="center">Control your AI agents from Telegram.</h3>

<p align="center">
  <img src="assets/9LivesDemo.gif" alt="9Lives Demo" width="800"/>
</p>


User → Telegram  
↓  
9Lives  
↓  
AI agent executes workflow  
↓  
Email / task / report  

Example use case:

Morning briefing agent that gathers news and sends you a daily report.


### Example 2
I asked to 9Lives o create me a 3D model of a Raspeberry PI 5 With the new Blender SKILL

<img width="1903" height="1004" alt="image" src="https://github.com/user-attachments/assets/03eff6cf-c2f9-434c-bb4f-dc22a725471c" />



---

# Why 9Lives

Most AI agent frameworks today are:

- cloud dependent  
- difficult to control  
- unpredictable in production  

9Lives focuses on:

- **local-first execution**  
- **controllable agents**  
- **deterministic workflows**  
- **multi-agent orchestration**  

---

# Core Concepts

## Lives

A **Live** is an AI agent with its own identity, memory and capabilities.

---

### Model and reasoning settings

In **Lives**, select an AI connection to load its models. Select **Custom model ID**
to enter an ID that the provider does not list. **Model default** omits the
reasoning parameter. Changing the model or connection resets the effort.
Existing Lives keep their provider defaults until you save a choice.

For Strata, enter `qwen4-35b-a3b-balanced`. The available levels are Off, Low,
High and Extra high. The gateway sends `reasoning_effort` with each request.
The server must support that setting. The gateway applies migration
`011_live_reasoning.sql` at startup.

### Raspberry Pi updates and LAN access

From the repository root, run `docker compose up -d --build --no-deps gateway`
to update an existing deployment. The first build populates the pnpm cache.
Subsequent source edits reuse dependencies and rebuild the affected stage.
Open `http://<raspberry-ip>:3000/ui/` using the host port published by Compose.
The UI uses the same host and port for WebSocket connections. Use HTTPS with
WebSocket upgrades on untrusted networks to protect the gateway token.

## Skills

Skills extend what a Live can do.  
They are simple **TypeScript functions**.

---

### SearXNG web search

Enable `json` alongside `html` in the SearXNG instance's `search.formats`.
Under **Connectors → SearXNG**, save the base URL reachable from the gateway
and click **Test saved URL**. For a service named `searxng` on the same
Docker network, use `http://searxng:8080`. The instance runs separately.
Enable the `searxng` skill on the Live that should use it, such as MyAssistant.
The `searxng.search` tool accepts `query` and optional `max_results` (1–10,
default 5). Tavily remains available independently.

## Crews

A **Crew** is a team of Lives working together.

---

## Lanes

A **Lane** defines how work is executed.

---

## Memory

Each Live maintains its own contextual memory.

---

## Guardrails

Define safety boundaries for agent execution.

---

# Quick Start

<p align="center">
  <img src="assets/TerminalTutorial.gif" alt="9Lives Top" width="800"/>
</p>

```bash
git clone https://github.com/flaz78/9lives
cd 9lives
docker compose up --build -d
```

Open:

http://localhost:3000

---

# Running on Raspberry Pi

Recommended:

- Raspberry Pi 5  
- 8GB RAM  
- Docker  

---

# Architecture

User Interfaces  
↓  
Lane Queue  
↓  
Crew Orchestrator  
↓  
Lives  
↓  
Skills 


---
## 📚 Documentation

Explore the full technical documentation:

- 📖 [Technical Guide](docs/technical_guide.MD) — complete overview of architecture, concepts, and setup
  
# Roadmap

## v0.1
- core runtime  
- Lives  
- Skills  
- Crews  
- Lanes  
- scheduler  

## v0.2
- dynamic skill loading  
- plugin system  

## v0.3
- skill registry  
- monitoring  

---

# Contributing

Contributions are welcome!

---

# License

Copyright (c) 2026 Flavio Cerato


Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.

---

# Vision

Run your own AI agents. Locally. Under your control.
