# ADR-001: Dataverse is the governance authority

Status: accepted. Decision owner: product owner. Date: 28 November 2026.

The product owner confirmed “we stick to dataverse”. Microsoft Dataverse is the sole production authority for maintained registry and governance information. The PostgreSQL alternative is closed. External providers retain authority over their observations and charges.

The target custom portal/API must implement the configurable portfolio, CSV mapping and governance interactions. Production writes require validated permissions, optimistic concurrency, atomic publication and attributable audit events. The preliminary Dataverse adapter stages immutable record versions/manifests and conditionally publishes the workspace pointer and audit event in a changeset. Native ETags are distinct from application `rN` revisions. This protocol has transport unit tests but no real-tenant qualification.

The local demo and its alternate stores have been removed at the product owner's request. No sample-data initialization or fallback is permitted in the retained Dataverse adapter. Specification and unit-test inputs remain solely for verification.

Pending decisions/qualification include physical schema and indexed reporting, Dataverse solution/ALM, deployment/runtime identities, scoped permissions, durable jobs/replay, first-publication initialization, scale, retention and recovery. Store selection does not imply these implementation details are accepted or production-ready.

Sources: [Dataverse changesets](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/execute-batch-operations-using-web-api), [conditional operations](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/perform-conditional-operations-using-web-api), [table metadata](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/create-update-entity-definitions-using-web-api).
