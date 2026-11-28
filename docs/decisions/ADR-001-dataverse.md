# ADR-001: Dataverse is the governance authority

Status: accepted. Decision owner: product owner. Date: 28 November 2026.

The product owner confirmed “we stick to dataverse”. Microsoft Dataverse is the sole production authority for maintained registry and governance information. The PostgreSQL alternative is closed. External providers retain authority over their observations and charges.

A custom web portal and API implement the configurable portfolio, CSV mapping and governance interactions. Dynamic application columns are immutable field definitions in versioned publication manifests; adding an application column does not require changing Dataverse table metadata during an import. Ordinary application records are immutable version rows. A workspace publication pointer determines which versions are visible through Core queries.

The registry foundation stages record versions and a publication manifest, then commits the audit event and a conditional workspace pointer update in one Dataverse changeset. The workspace ETag is a native Dataverse concurrency token; it is separate from the application’s `rN` revision. An incomplete staging attempt cannot become the visible registry. Tenant qualification must prove transaction behavior, crash recovery, privileges, payload limits and scale. This protocol implementation has only mocked transport tests so far.

The developer's machine currently has no Dataverse development environment. A persistent loopback-only demonstration store supports interface development and testing. It contains fictional fixtures, identifies itself in the UI/API and is never a failover for Dataverse. Live-mode configuration fails when required settings are absent.

Pending implementation/qualification: durable import jobs and replay records, restart recovery, efficient indexed query/reporting projections, dedicated field/profile/history entities as needed for scale, owner identity resolution, scoped record/field grants, retention and production operations. Application roles in the foundation are explicit portfolio-wide grants. Organization-owned native Dataverse tables are accessible only to approved application/admin identities, not ordinary portal users. Audit tables must be create/read only for the runtime role.

The original RFP and historical proposals remain unchanged as historical sources. The current functional specification records this accepted decision.

Sources: [Dataverse transactional changesets](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/execute-batch-operations-using-web-api), [conditional operations and ETags](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/perform-conditional-operations-using-web-api), [table metadata](https://learn.microsoft.com/en-us/power-apps/developer/data-platform/webapi/create-update-entity-definitions-using-web-api).
