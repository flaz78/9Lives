# Compatibility
All workspace packages 0.1.0. Node 22.14.0, pnpm 9.15.9, TS 5.9.3, Vite 6.4.6 Windows. Lit ^3.2.1, pg ^8.13.1, openai ^4.86.2, p-queue ^8.1.0, node-cron ^3.0.3. See apps/*/package.json for full ranges.
Native default uses Chat Completions. Existing local models, Gemini and OpenAI configurations preserved, provider calls NOT RUN. Codex optional, deny unverified Responses/provider combinations. SDK and binary licensing, NOTICE, footprint and sandbox checks required before distribution. Raspberry Pi / Jetson NOT RUN. PostgreSQL 16 ARM image under Docker amd64 emulation does not qualify as device testing.

## Verified boundary after M6

| Path | Tested | Limits |
|---|---|---|
| Native Chat Completions | loopback sync, SSE, tools, errors | Actual Gemini, local models, Ollama and OpenAI NOT RUN |
| Codex 0.179.0 Linux x64 | two real CLI threads with synthetic Responses, adapter IPC mock | explicit isolated-responses only, private ephemeral worker, no external tools, no other binary |
| Crew | router_only, pipeline, supervisor_llm and adaptive on fixtures | mixed engine test used IPC mock |
| MCP 2025-06-18 | local private custom transport, capability lookup | one principal/Live per endpoint, no generic HTTP automation |
| UI | Edge headless 390/1440, authenticated WS | real phones NOT RUN |
| Database | PostgreSQL 16 emulated ARM image on Docker Desktop amd64 | hardware and live restore NOT RUN |

The original gateway range resolved to deprecated Baileys 6.17.16 carrying a security warning. Pinned 6.7.24 (MIT, Node ≥20) in the same 6.x series after checking https://github.com/WhiskeySockets/Baileys/security/advisories/GHSA-qvv5-jq5g-4cgg and npm metadata. Import smoke and compilation passed. Channel login and live interoperability remain NOT RUN. pnpm lock refreshed from the tested resolution, frozen offline install now passes. No changes to the legacy npm lock.
