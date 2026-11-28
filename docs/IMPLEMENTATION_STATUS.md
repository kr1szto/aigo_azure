# Implementation status

28 November 2026. The product owner requested removal of everything related to the local demo.

Removed: the browser portal, HTTP application and launcher, demo authentication/role switching, file-backed and in-memory application stores, application seeding, local runtime data, compiled demo output, browser dependencies, demo-specific API tests and verification reports, prototype pages/documents, and older dashboard/workspace demo copies and ZIPs.

Preserved: the production requirements and original RFP; accepted Dataverse decision; preliminary Dataverse transport/publication adapter and schema tooling; generic registry/CSV/audit domain utilities; relevant unit/transport tests; and specification acceptance inputs. The adapter no longer reads application seed files or substitutes sample data for an uninitialized Dataverse workspace.

There is no runnable application or production deployment. The remaining TypeScript build compiles library code only. The Dataverse schema plan remains a dry run by default; no environment or paid Azure resource has been created. No Dataverse tenant has been connected or validated.

Outstanding product work includes the production application and authorization model, durable publication/import jobs, live source integrations, complete governance/FinOps, MCP/chat, reporting, deployment and operational acceptance against the detailed specification. The old demo's browser tests and implementation claims do not describe the remaining repository.
