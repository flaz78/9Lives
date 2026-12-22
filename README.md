<p align="center">
  <img src="assets/Top_9Lives.png" alt="9Lives Top" width="600"/>
</p>

# 9Lives V2

[Chat and memory](#memory) · [Python sandbox](docs/chat-memory.md#python-sandbox) · [Observatory](#observatory) · [Quick start](#quick-start) · [Upgrading](#upgrading-an-existing-installation) · [Compatibility](docs/harness/COMPATIBILITY.md)

🚀 **Personal AI agents, under your control.**

9Lives is a **local-first runtime for AI agents** that lets you run autonomous agents on your own infrastructure.

Run your agents on:

- Raspberry Pi
- Personal computers
- Private servers
- Home labs

Create **Lives (agents)**, give them **Skills (tools)**, and orchestrate them with **Crews**.

---

## Chat, memory and coding

- Open **Storico** in Chat to switch, rename or delete conversations. On phones the history panel slides over the chat.
- Leave a web chat while a Live works. Return to the same conversation to see progress, a saved answer or an interruption notice.
- Search messages across devices in **Memory** and review the scope before confirming a deletion.
- Download generated HTML and Python files. Enable the optional Python service to run scripts manually.

See the [user and deployment guide](docs/chat-memory.md) and [guida in italiano](docs/harness/UX_REDESIGN.md#chat-e-memoria).

## What's new in V2.3

Choose English, Italian, Spanish, German, French or Simplified Chinese in **Settings → Interface language**. The first visit follows the browser language, with English as fallback. Changes apply immediately and are saved in this browser. Agent prompts, conversations and job instructions stay unchanged.

Telegram, web chat and scheduled jobs can use the [isolated document reader](docs/document-reader.md) for attachments. Follow the setup guide to enable the service on existing installations.

## What's new in V2.2

[Scheduled email reports](docs/scheduled-reports.md) support three opt-in presets for Italian news, weather in Manta (Italy) and daily workout plans. The workout preset saves and attaches a Markdown file. Each authorized job sends only to its configured Gmail account.

The scheduler records SMTP acceptance before marking these reports complete. If an attempted submission has no receipt, check Sent mail before retrying. SMTP acceptance alone does not guarantee inbox delivery.

Existing installations need the [reports Compose overlay](docker-compose.reports.yml), a private socket directory and individual grants for these presets. Changing a job's schedule, Live or prompt requires a new grant. Other jobs keep their existing behavior.

## V2 features

Choose a connection and model for each Live. 9Lives handles the execution loop, approvals and run history. The same interface works across providers. Existing isolated profiles retain their restrictions. Raspberry Pi users can run the standard workflow without installing a separate CLI.

- **Live execution** asks the model to plan multi-step work and check results. Once a tool is denied, the gateway blocks further attempts to use that tool for the rest of the turn.
- **Telegram** supports approval buttons and scoped private web searches with source links.
- **Observatory** lets you filter runs by provider, inspect events and manage interrupted runs from desktop or mobile.

## Observatory

Open a run to inspect its timeline, model requests, tool calls, approvals and available token measurements. A paused run can mean the gateway stopped receiving activity signals. This can happen during a restart.

| Action | When to use it |
| --- | --- |
| Resume | Reprocess an interrupted request in the same conversation and execution chain. |
| Retry | Start a new execution chain for an eligible failed or interrupted request. |
| Cancel | Close an interrupted run without executing the request again. |
| Archive | Hide a run from the main list. Restore it from the archive. Archived records are exempt from normal run cleanup. |

Resume and Retry may incur model charges. Both require the original text-only web request in the same open tab, a matching ticket and session, and no prior tool action. Reloading the page clears the in-memory request cache. Older runs, Telegram requests, attachments and Crew runs cannot be replayed this way. Only one successor can be created per run.

If the phase is **ambiguous**, check the external service before taking further action. For example, check Sent mail before sending another copy. The session remains protected against automatic replay.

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

For local models, connect the gateway to a compatible inference server.
Select a model from its catalog or enter the exact model ID exposed by the
server. Leave **Model default** selected unless the model and server both
support the requested reasoning effort.

### Upgrading an existing installation

Back up PostgreSQL, the workspace, data, Compose overrides and encryption keys. Preserve the existing database volume and master key. Check for active runs and pending approvals before restarting. The gateway applies database migrations at startup, including [019_run_controls.sql](apps/gateway/src/storage/pg/migrations/019_run_controls.sql) and [020_scheduled_delivery.sql](apps/gateway/src/storage/pg/migrations/020_scheduled_delivery.sql).

The current release also applies [021](apps/gateway/src/storage/pg/migrations/021_job_documents.sql) for job documents and [099–101](docs/chat-memory.md#upgrade-and-rollback) for chat titles, pending questions and answer links. Keep your existing Compose overrides when enabling Python.

For a standard source build on a clean main branch, run the following from the repository root. If an override pins a custom gateway image, review that override first and keep the previous image for rollback.

```bash
git pull --ff-only origin main
docker compose up -d --build --no-deps gateway
docker compose ps
curl --retry 10 --retry-connrefused --retry-delay 3 -fsS http://127.0.0.1:3000/healthz
```

Verify your Lives, scheduled jobs and connectors after startup. The health endpoint reports the internal package version. Use the Git tag to identify the release.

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

### Telegram search

For automatic research, set the gateway environment variable `TELEGRAM_AUTO_RESEARCH_BOT` to the exact configured bot ID and allowlist the numeric private chat ID. Enable the search skill and configure SearXNG as described above. Restart the gateway after changing its environment.

Try **Cerca sul web le ultime notizie di Saluzzo e cita le fonti** in a private text chat. For eligible requests the gateway searches first, then gives the model the returned extracts and appends the links. Other actions remain subject to their own approval and isolation rules.

A username alone cannot authorize private research. If the Reddit endpoint returns an error, eligible private searches can use indexed Reddit links via SearXNG when both skills are assigned and allowed. These results may be incomplete. Failed web reads no longer lock the conversation when all dispatched tools were verified research operations. Mixed runs still require reconciliation if an external action is uncertain.

### Optional offline browser

Use [docker-compose.reader.yml](docker-compose.reader.yml) alongside the base Compose file and any existing overrides. Set `READER_IMAGE` to the gateway image built from this checkout and `READER_DIR` to an absolute, private, empty directory owned by UID 1000. Include the reader file last and start both `web-reader` and `gateway`.

The gateway retrieves public HTTPS pages and passes HTML over a Unix socket to an unprivileged Chromium container without networking. This mode reads text with scripts disabled. It cannot interact with logged-in sites or take screenshots. Check host support for Docker memory limits before relying on the configured cap.

## Crews

A **Crew** is a team of Lives working together.

---

## Lanes

A **Lane** defines how work is executed.

---

## Memory

Select a Live to browse web chats and manual runs from all devices connected to this gateway. The model uses history from the current session. Starting a new chat creates a separate context.

**Clear agent memory** deletes every conversation record for that Live, including private channels and messages outside the current filter. Check the message count before confirming. See [deletion and retention](docs/chat-memory.md#deletion-and-retention).

---

## Guardrails

Define safety boundaries for agent execution.

---

# Quick Start

<p align="center">
  <img src="assets/TerminalTutorial.gif" alt="9Lives Top" width="800"/>
</p>

```bash
git clone https://github.com/flaz78/9Lives.git
cd 9Lives
```

The supplied Compose file targets Linux ARM64. Before first launch, review `docker-compose.yml` and configure private values for `GATEWAY_TOKEN`, `APP_MASTER_KEY`, the PostgreSQL password and any bridge tokens. Match the database password in `DATABASE_URL`. Keep secrets out of Git. The default gateway token does not enable Observatory.

Remove the database host port mapping if only the gateway needs access. Restrict the gateway to trusted clients and use HTTPS with WebSocket upgrades for remote access.

```bash
docker compose up --build -d
docker compose ps
```

Open [the control UI](http://localhost:3000/ui/) or use `http://<raspberry-ip>:3000/ui/` on your trusted LAN. Connect with your private gateway token.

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
  
- [Runtime compatibility](docs/harness/COMPATIBILITY.md)
- [M7 UI and test report](docs/harness/reports/M7.md)

# Roadmap

Future work includes more structured planning and verification, safer recovery across restarts and broader isolated execution support. These are development goals.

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
