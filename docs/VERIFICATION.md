# Registry foundation verification

Date: 28 November 2026. Scope: the first implementation on `feature/dataverse-registry`.

## Executed locally

- TypeScript type checking and browser/server production build passed.
- 30 automated domain/API/transport tests passed. They cover quoted/BOM/delimited CSV, duplicate IDs/headers, blank policies, zero/false, exact decimal strings, date/URL/choice validation, staged columns, profile rebinding, immutable IDs, reviewed type-conversion boundary, stale previews/revisions, actor separation, replay keys, atomic file publication, persistence and audit tampering.
- HTTP tests verify read-only auditor enforcement, origin rejection, safe malformed-JSON responses, registry maintenance/export and asynchronous demo import publication/polling.
- Dataverse transport tests use injected fake HTTP/token providers. They verify endpoint/paging boundaries, insert-only staging, CRLF changesets with per-operation preconditions, nested batch failure detection and failed compare-and-swap preventing publication. These are not tests against Microsoft Dataverse.
- Browser interaction checked sample CSV detection/mapping, saved profile, preview and successful import; custom integer column creation; inline zero preservation; record editing; matching hash-linked audit events; and auditor controls. Mobile at 390 px showed no document overflow; the wide table scrolled inside its container.
- The compiled server was started after the development server stopped. Previously saved local changes remained visible. Creation of a new fictional record generated a permanent AI ID, and dialog focus entered the editor.
- Specification consistency checks passed for 286 requirements, 62 formal RFP items, 74 total trace rows, target contracts and illustrative financial calculations.
- Schema dry run generated its plan without credentials, a tenant connection or remote mutations.

## Not executed / not implemented

No Dataverse development environment exists yet. No real Entra login/token flow, Dataverse metadata provisioning, native role configuration, transactions, paging/throttling, private connectivity, scale or recovery has been qualified. The complete 61 acceptance scenarios have not been executed against a complete application.

Live CSV commit is unavailable until durable jobs/replay and restart recovery are implemented. In-process demo jobs/previews/replay keys are intentionally insufficient for production. Live retirement, owner resolution, scoped field/record grants, full governance/FinOps, source connectors, MCP/chat and Power BI remain incomplete. See IMPLEMENTATION_STATUS.md.

CI is configured to repeat formatting, tests, build, specification checks and a schema dry run on GitHub. Local passing checks do not assert that a remote workflow has completed. No application deployment or paid Azure resource was created.
