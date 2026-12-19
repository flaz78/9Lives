# Baseline
Build then node apps/gateway/tests/baseline.mjs from root. Edge headless, mocked empty WS, single observation navigation to nav visible via performance.now, 390×844 302.7 ms and 1440×844 100.1 ms. JS 144.31 kB gzip 32.91 kB. No statistical inference.
Proposed regression alarms before implementation: gzip +10% triggers review to preserve LAN startup, p95 +20% triggers rerun to exclude jitter. Zero duplicate effects, leaked canaries or lost fixture facts. M6 run 30 warm repetitions per engine after 3 warmups on same host and pinned model. Record raw duration, peak RSS, tokens or N/A, errors, receipts, recovery and success per run. Research report checks fixture citations, cron one receipt, multi-tool ordered outputs, long chat early facts, restart safe checkpoint, Crew dependencies, isolated coding passing tests. Inject timeouts, disconnects, invalid outputs, cancellation and exhausted budgets. NOT RUN beyond UI baseline.

## M6 results

Run pnpm build then ./tools/harness-db.ps1 -UI -Benchmark in PowerShell with Docker, Git, Edge and locally installed dependencies. The script extracts the original gateway from commit 96a61a2 into an ignored unique build directory. It uses the same Node process, dependencies, skill tree, bootstrap, expanded disposable PostgreSQL schema, loopback HTTP responder and fixtures for both versions. Baseline runs first. No remote inference. Each cell has 3 excluded warmups and 30 measured samples. Nearest rank milliseconds, wall clock including persistence. Raw data in benchmark.json. The peak reported by Node across the process was 115688 KiB. No per-engine attribution, pricing or provider token counts. Bytes are serialized requests.

| Fixture | Baseline p50 / p95 | Native p50 / p95 | Native successes |
|---|---:|---:|---:|
| Synthetic briefing, check report with source | 33.87 / 39.68 | 48.33 / 50.34 | 30 |
| Two mocked job reads, verify count | 34.41 / 72.43 | 101.15 / 120.28 | 30 |
| Recall first fact after 40 rows | 59.93 / 68.22 | 56.08 / 66.42 | 30 |
| Two-member pipeline | 81.46 / 89.17 | 114.14 / 117.59 | 30 |
| Exact module, exclusive write and assert answer | 39.17 / 51.57 | 50.92 / 99.71 | 30 |
| Two concurrent triggers, one callback | N/A | 7.71 / 10.52 | 30 |
| Forced lease expiry during effect, verify quarantine | N/A | 38.96 / 113.08 | 30 |

Baseline recall succeeded 0/30 because the mock checks whether the fact reached its input. All other measured baseline cases succeeded 30/30. The separate coding-ipc group ran the Codex adapter with a mock process, 108.41 / 112.69 ms and 30/30 successes. The raw label native denotes the evolved gateway build, not the engine in that group. See M4 for actual CLI observations. No direct comparison of real inference.

benchmark-first.json is the initial diagnostic series, before the final dependency pin. Its coding-ipc label used a report response as an IPC smoke check, no module creation. Its UI check ran after more than 100 executions and could not find the earlier budget failure. The final script checks the UI before the benchmark. The +20% latency alarm triggered repeat measurements. Report, multi-tool, Crew and coding p95 remain above threshold. No general speedup. Profile database round trips, approval checks and skill reloads before expanding deployment. Never remove policy checks to meet a latency target.
UI JS 152.79 kB, gzip 35.72 kB vs 32.91 kB baseline (+8.5%, below 10% alarm). No paired UI navigation timing study.

## M7 vs 7430244

Run ./tools/m7-baseline.ps1 then ./tools/harness-db.ps1 -UI in the same PowerShell after building M7. Same current gateway, same temporary DB and synthetic owner on loopback. Alternate M6 and M7 in fresh Edge contexts at 1440 px, discard two warmups each, 30 measured each. Elapsed navigation start to polling detection of authenticated nav element in the DOM, excluding full data hydration. Raw m7/nav.json. Median (middle pair) / nearest rank p95 in ms 122.85 / 262.30 → 147.90 / 188.50. Landing view changed from Chat to Home. No claim of faster overall rendering. Vite JS 152.79 → 183.75 kB, gzip 35.72 → 45.19 kB (+26.5%, exceeds size alarm). Follow up with route splitting and Raspberry timing. Lint script absent.
