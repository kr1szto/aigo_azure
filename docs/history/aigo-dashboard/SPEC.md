# AIGO Dashboard v0.1

## Scope

One internal AIGO workspace for portfolio oversight. The existing SharePoint registry is authoritative. One permanent AI ID joins each registry record to multiple source records and cost entries. The app leaves upstream Jira, Git, Azure DevOps and documentation workflows in place. Intake and delivery approvals use their existing processes.

## Views

- **Portfolio** shows the searchable registry, ownership, lifecycle, AI Act and internal risk, last closed Azure spend and source summaries. It surfaces failed and stale snapshots and unmapped charges.
- **AI ID detail** shows the use case or tool, purpose, three owner roles where applicable, classification, internal risk, documentation, delivery, release, Azure resource or runtime evidence, costs, and optional MCP evidence.
- **Data management** lets an AIGO administrator preview and publish registry imports, import a complete cost snapshot for one billing month, and create, refresh or remove mappings from details.

## Data and access boundaries

Registry data, source snapshots and costs use distinct records. The registry import merges by AI ID. Snapshot refreshes do not change registry governance fields. Each mapping records its native ID, method, last success and error. Only scoped read APIs and an explicitly configured read-only MCP evidence tool are used upstream.

Viewers can read the shared dataset. AIGO administrators manage imports and mappings. A deployment should contain only metadata all dashboard viewers are authorized to see. Link to restricted records rather than storing content, prompts or claims data. Demo and live stores are separate.

## Acceptance checks

- Load the five demo records. Open `AI-042` and see its three owners, governance and source cards.
- Preview a registry CSV. Show new, updated, unchanged and absent IDs. Publishing updates only included IDs. Duplicate IDs are rejected.
- Import a cost month. Direct, allocated and unmapped totals reconcile in their source currency. Re-importing the same period does not double-count.
- Map a source ID. Successful refresh updates its evidence and date. Failed refresh retains the previous value and flags it.
- Refuse mutations from a viewer and reads from an unlisted account in hosted mode.
- Reuse the same import, data and connector contracts for later Graph imports, additional providers and Azure deployment telemetry.
