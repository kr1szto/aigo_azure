# Workspace contract

- The application is the authoritative registry after a one-time SharePoint CSV import.
- Stable AI IDs join records to multiple source mappings and cost rows. Source IDs remain explicit and editable separately from AI IDs.
- Administrators create, read, update and retire entries. Viewers can read the shared dataset. No per-record access segmentation is implemented.
- Portfolio and detail views use persistent data, not hard-coded rendering. Demo evidence is editable and labeled. Live evidence is read-only from source APIs.
- API collectors enrich evidence without overwriting registry governance decisions. Failed refreshes preserve last known evidence. Age-based freshness is configurable.
- The outbound legacy MCP evidence adapter remains in lib/connectors.mjs for compatibility, but is not used by the main interface or automatic scheduling. The main MCP direction is inbound: read-only agent access to the application.
- MCP tools expose search, record detail, portfolio summary and costs. A chat/model client is external.
- API source discovery, automatic billing ingestion, rich deployment telemetry and multi-instance storage are not implemented. Source-specific extension contracts are documented in SETUP.md.
