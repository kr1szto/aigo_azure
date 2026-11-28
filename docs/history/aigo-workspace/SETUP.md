# Configuration and backend preparation

## Local demo

Run `npm start`. Default address: http://127.0.0.1:3100. Credentials are never required in demo mode and configured credentials do not make demo requests live. All five records and source snapshots are fictional. Mock evidence can be edited from a record's Evidence tab; registry edits update portfolio and details together.

## Live registry and API retrieval

Copy `.env.example` to `.env`, set `AIGO_MODE=live`, and restart. Live mode starts an empty registry in a separate `.state/live` directory. Import your initial CSV, then maintain entries directly. Set an explicit persistent `AIGO_DATA_DIR` for hosted operation. Local live mode still grants full local access and must remain on loopback.

For every backend establish: endpoint, authentication principal, least-privilege scope, where AI ID is recorded, native identifier mapping, required fields, refresh frequency and an accountable owner. Only mapped records are fetched; the application does not discover records automatically from AI ID tags yet.

| Backend | Server configuration | Native identifier | Evidence retrieved |
| --- | --- | --- | --- |
| Jira | JIRA_URL, JIRA_TOKEN, JIRA_API_VERSION=3; JIRA_EMAIL for Cloud basic token authentication. Version 2 and an approved bearer token for compatible Server deployments. | Issue key or ID | Issue summary, status, update time and link |
| Azure DevOps | AZDO_ORG, AZDO_PROJECT, AZDO_PAT | Numeric pipeline definition ID | Latest build, result, number and commit; not deployment confirmation |
| GitHub | GITHUB_TOKEN | owner/repository | Repository, default branch, push timestamp and URL |
| GitLab | GIT_PROVIDER=gitlab, GITLAB_URL, GITLAB_TOKEN | Project ID or namespace/project | Repository, default branch, activity time and URL |
| Azure ARM | App Service managed identity with read access to mapped resources; AZURE_ARM_TOKEN only for short manual tests | Full ARM resource ID and API version | Resource name, identity and provisioning state; not application health or deployed version |
| Confluence Cloud | CONFLUENCE_URL including /wiki, CONFLUENCE_TOKEN, CONFLUENCE_EMAIL for basic token authentication | Numeric page ID | Title, status, version and URL; page body is not collected |

Never put tokens in native IDs, CSV exports, client code, evidence URLs or MCP client config. Store hosted secrets in approved app settings/Key Vault references. Connections displays configuration presence, not a proven connection test. Use a mapped source refresh to verify actual access.

## Scheduled collection

Set `AIGO_REFRESH_MINUTES=5` or higher in live mode and keep the process running (App Service Always On on a supporting plan). The first scheduled run occurs after the interval. Each process allows one scheduled run at a time. Manual refreshes are also available. Retired entries are excluded from manual portfolio refresh and scheduled refresh. Calls time out after 15 seconds, redirects are rejected, and last successful snapshots survive failures. Evidence older than `AIGO_STALE_HOURS` (default 24) is shown as needing attention. No durable job queue, retry/backoff or pagination/discovery framework is included.

## Costs

Upload normalized CSV with `AI ID,Resource ID,Period,Currency,Amount,Attribution`. Choose an as-of date within the month and whether the period is closed. Each upload replaces that month's snapshot. Unknown/unallocated charges remain visible. Currencies stay separate; no currency conversion is performed. Complete billing scope and allocation correctness must be checked by the data owner.

The included `scripts/normalize-azure-cost.mjs` converts uncompressed Azure ActualCost CSV partitions:

```
node scripts/normalize-azure-cost.mjs 2026-10 export-part1.csv export-part2.csv > normalized-cost.csv
```

Automatic billing collection is an extension, not an enabled feature.

## Extending API collectors

`lib/connectors.mjs` exports `connectorReady(source, env)` and `getEvidence(mapping, env)`. Evidence contract: `{title,status,reference,note,url}`. Add new source keys consistently in the server, registry-to-source mapping logic and browser source definitions. For richer dashboards, extend the persisted schema with explicit source-specific structures rather than hiding structured data in note strings. Keep source evidence separate from registry decisions. Tag source records with the permanent AI ID where supported; discovery jobs should propose mappings, detect conflicts and avoid silently assigning ambiguous records.

## Azure deployment

Use one Linux Node.js 24 App Service instance. Deploy the contents of this package with package.json at the deployment root. Set startup command `npm start`. Configure tenant-restricted Microsoft Entra App Service Authentication and require authenticated access. Set AIGO_AUTH=entra, AIGO_ADMIN_IDS, optional AIGO_VIEWER_IDS, AIGO_MODE, persistent AIGO_DATA_DIR, PORT as provided by the platform, and AIGO_PUBLIC_ORIGIN to the public HTTPS origin. Use server app settings or Key Vault references for connector credentials. All viewers can read all registry and evidence records; only store metadata approved for that audience. Verify admin, viewer and unknown-account behavior against the deployed app. The app trusts platform identity headers and must not be reachable around that boundary. No OAuth authorization server/discovery is supplied for remote MCP clients; use an authenticated client compatible with the deployment, or add that integration before external use.

No cloud resources have been provisioned by this package.

## Backup and restore

The authoritative local state is `state.json` under AIGO_DATA_DIR, including registry, mappings, costs and activity. Writes use a temporary file and rename, and are serialized within one process. Stop the server, copy the complete state directory to an approved backup destination, then restart. To restore, stop the server, preserve the current directory, restore the matching backed-up directory and restart with the same mode. Never restore demo state into a live-mode directory. Test recovery on an isolated copy. Data management JSON export intentionally omits audit history and is not a full backup or a directly supported restore format.

Do not run multiple processes against the same state directory. No HA, database migrations, tamper-proof audit retention, alerting service or production SLA is included.
