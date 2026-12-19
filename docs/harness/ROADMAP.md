# Dependency order
M0 baseline → M1 Native persistence and recovery → M2 execution controls → M3 scoped memory → M4 optional adapter → M5 MCP and Crew → M6 Observatory and regression. M7 enabled by subsequent user request. Exact criteria in task.json. Status in docs/handoff. A failed gate blocks successors.

| Stage | Commit | Gate |
|---|---|---|
| M0 | 24fb004 | met with explicit baseline issues, ACP ready_for_review |
| M1 | e69110a | met on Native, SQL and recovery fixtures |
| M2 | a145cbc | met with high-risk quarantine approved by user |
| M3 | 831e817 | met on scoped and long history fixtures |
| M4 | ccc29ef | met on isolated CLI with synthetic model, IPC mock |
| M5 | 516abf8 | met on scoped MCP and Crew tests |
| M6 | see final handoff | met on local integration, limitations documented |
| M7 | see M7 handoff | implemented and tested locally, hardware and external services outstanding |

M0 status is historical. The initial frozen install failed, fixed and rechecked in M6.
