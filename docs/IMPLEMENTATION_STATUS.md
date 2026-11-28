# Implementation status

28 November 2026. First registry workflow foundation; the complete product is still under development.

| Area | Current implementation | Remaining |
| --- | --- | --- |
| Dataverse decision | Accepted, ADR-001 | Environment provisioning, solution/ALM and qualification |
| Local portal | Portfolio, search/type filter, detail, record creation/editing, inline maintenance, demo retirement/restore | Complete lifecycle and required source views |
| Columns | Stable IDs, typed custom fields, labels, visibility/order, archive/restore, choice options | Type-conversion preview and complete record/field policy |
| CSV | BOM/delimiter/quoted-value parsing, visual mappings, new fields/ignore, blank/date/decimal/value policies, preview errors/diffs, profile save/reuse, atomic local publication | Durable jobs/staging/replay, restart recovery, full-scale qualification, owner directory resolution |
| Local persistence | Atomic file replacement, single-process revision comparison and audit events | Demo only; not a production store or multi-process implementation |
| Dataverse adapter | Native tokens, metadata discovery, paged reads, insert-only staging and transactional head/audit publication with ETags | No real tenant tested; live import disabled pending durable worker |
| Authorization | Loopback-only demo editor/auditor; Entra verification and explicit portfolio role mapping in live-mode code | Real tenant login tests, current scoped grants/revocation, full role matrix |
| Audit/export | Hash-linked mutation history and JSON registry export | Complete governed audit ZIP, external archival, holds, retention, large-history query optimization |
| Providers, FinOps, governance, MCP/chat, Power BI | Target contracts and fixtures | Implement and qualify all required capabilities |

The native Dataverse bootstrap stores versioned registry payloads and schema/profile manifests, with immutable record IDs. This lets the import stage data without exposing partial changes. It is a foundation physical model; normalized reporting/query structures and additional governance entities are still required. Manifest/document limits are explicitly rejected rather than truncated. No performance or scale acceptance is claimed.

Jobs, previews and replay keys are currently in process and are lost on restart. Demo jobs are sufficient for local review only. The server refuses live import publication and live retirement where required guarantees are missing. Local demonstration owner labels stay unresolved and confer no rights. All sample source values and prices remain fictional.
