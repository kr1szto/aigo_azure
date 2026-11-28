# Dôvera AIGO Dashboard

An internal registry dashboard with portfolio and AI-ID detail views. The package ships with fictional data and starts in demo mode. It includes a Node.js server and browser frontend with no third-party runtime dependencies.

## Run locally

Requires Node.js 22 or newer. Extract the ZIP into its own directory and run:

```sh
npm start
```

Open http://127.0.0.1:3000, select **Claims reply assistant**, and open **Data management** to try an import. Run `npm test` from the same directory to check the app. Local state is written under `.state/demo`. Stop the app before backing up or resetting that folder.

## Import the SharePoint registry

1. Export the current SharePoint list view to UTF-8 CSV. Include a stable **AI ID** and **Title** or **Use case or tool name**. Use `fixtures/sharepoint-registry.csv` as a reference.
2. In **Data management**, upload the CSV or a JSON array of rows. JSON also accepts the SharePoint Graph export shape `{"value":[{"fields":{...}}]}`. Excel workbooks can be saved as UTF-8 CSV first.
3. Preview before publishing. Header aliases cover the proposed registry columns. Use the optional mapping box for headers that differ, for example:
   `{"id":"AIGO Identifier","name":"Title","businessOwner":"Process owner"}`.
4. Publish. Rows merge by AI ID. Duplicate or missing IDs fail validation. A filtered export keeps records absent from that file. To retire a case, update its lifecycle status in SharePoint and reimport.

An omitted column leaves the previous value in place. A present blank cell clears that field except for required ID and title. Additional supported native identifiers include **Jira issue key**, **Azure DevOps pipeline id**, **Git repository id**, **Confluence page id**, **Azure resource or deployment id** and **Azure ARM API version**. Live imports create source mappings from these fields. Connector refreshes write their own snapshots. The SharePoint registry stays the source for ownership, scope and AI Act decisions.

## Import Azure costs

Use **Data management → Azure cost snapshot**. Upload one complete billing month at a time. The normalized CSV has `AI ID,Resource ID,Period,Currency,Amount,Attribution`. The period is `YYYY-MM`, amounts use a decimal point, and attribution is `Direct`, `Shared` or `Unmapped`. Choose an as-of date in the month. Mark the period closed when the finance report is final. Importing the same period replaces its snapshot and avoids accumulating duplicate charges.

The importer matches an explicit AI ID first, then a unique mapped Azure resource ID if the ID is blank. Unknown IDs, conflicting resource mappings and unallocated charges remain visible as unmapped spend. Use either the original shared charge or its allocated portions in a snapshot so each charge is counted once. Currencies remain separate.

Use the bundled converter with uncompressed Azure ActualCost CSV partition files for the **same** period and reporting scope:

```sh
node scripts/normalize-azure-cost.mjs 2026-10 export-part1.csv export-part2.csv > normalized-cost.csv
```

The converter uses billing-currency costs and the `AI_ID` tag where present. Check exported totals against the billing report before importing. Share allocations require a documented rule and prepared rows. `fixtures/azure-cost.csv` is the example closed month and `fixtures/azure-cost-current.csv` is an open month.

## Live integration setup

Set `AIGO_MODE=live` with a separate state directory to begin with an empty registry. **Map a source record** on a use-case page, then refresh that source. API and MCP credentials are held on the server. Demo mode uses fixtures even when credentials are present.

| Source | Native ID | Configuration | Retrieved evidence |
|---|---|---|---|
| Jira | Issue key or ID | `JIRA_URL`, `JIRA_TOKEN`, `JIRA_API_VERSION` (defaults to `3`), `JIRA_EMAIL` for Cloud email/API-token auth | Summary, status, last issue update |
| Azure DevOps | Numeric pipeline definition ID | `AZDO_ORG`, `AZDO_PROJECT`, scoped `AZDO_PAT` | Latest build result, run, build number and source commit. Use a production evidence link for deployment confirmation. |
| GitHub | `owner/repository` | `GITHUB_TOKEN` | Repository, default branch and last push timestamp |
| GitLab | Project ID or namespace/project path | `GIT_PROVIDER=gitlab`, `GITLAB_URL`, `GITLAB_TOKEN` | Repository, default branch and last activity |
| Azure | Full ARM resource ID, plus ARM API version | App Service managed identity with read access at the required scope. `AZURE_ARM_TOKEN` is available for a short manual test. | Resource identity and provisioning state. A resource can exist without a verified application version. |
| Confluence Cloud | Numeric page ID | `CONFLUENCE_URL` including `/wiki`, `CONFLUENCE_TOKEN`, `CONFLUENCE_EMAIL` for email/API-token auth | Page title, status, version and link |
| MCP | Evidence record ID | `MCP_URL`, `MCP_TOOL_NAME`, optional `MCP_TOKEN` | On-demand lookup from the configured read-only tool |

For MCP, configure a trusted Streamable HTTP server with one structured evidence tool. The app sends `{aiId, recordId}` and expects `structuredContent: {title, status, reference?, note?}`. An existing vendor MCP server may need an adapter tool to implement that contract or a provider-specific OAuth client. Test the adapter with sample IDs before enabling it. MCP lookups are initiated on the detail view.

For scheduled API refresh, set `AIGO_REFRESH_MINUTES` to 5 or more and enable App Service **Always On** on a supporting plan. Without the setting, refresh is on demand. Enrichment is read-only against upstream tools. Failed refreshes retain the last successful snapshot and display a stale indicator. Manual links work without a connector.

## Deploy to Azure App Service

1. Use a Linux App Service with a Node.js 22 or newer runtime. Use one app instance for this version. The app stores a JSON snapshot on disk and serializes writes within its server process.
2. Enable HTTPS and App Service Authentication for **Microsoft Entra ID**, restricted to the Dôvera tenant. Require authentication. Configure administrators and viewers by their Entra object IDs. Route user requests through App Service Authentication so the application receives platform-injected identity headers. If using an App Service health probe, use `/health` and exclude only that path from authentication if required.
3. Set the startup command to `npm start`. Configure these application settings:

   | Setting | Initial value |
   |---|---|
   | `AIGO_MODE` | `demo` for the shared mock dashboard, or `live` for registry imports without demo records |
   | `AIGO_AUTH` | `entra` |
   | `AIGO_ADMIN_IDS` | Comma-separated Entra object IDs |
   | `AIGO_VIEWER_IDS` | Optional comma-separated Entra object IDs |
   | `AIGO_DATA_DIR` | `/home/aigo-data-demo` or a separate persistent folder such as `/home/aigo-data-live` |

4. Deploy the original ZIP with Azure CLI or your deployment pipeline. Package contents are already at the ZIP root.

   ```sh
   az webapp deploy --resource-group YOUR_RESOURCE_GROUP --name YOUR_APP --src-path aigo-dashboard.zip --type zip
   ```

5. Open the app with an administrator and a viewer account. Verify that both can read the approved dashboard, only the administrator can import and manage mappings, and an unlisted account receives no data. For real records, grant connector identities access only to the mapped source scopes, keep secrets in approved app settings or Key Vault references, and back up the state directory according to Dôvera’s retention rules.

The ZIP contains source, fixtures, test coverage and this runbook. Live systems, connection credentials and an Azure deployment are environment-specific. Automatic Graph ingestion, scheduled billing ingestion, and deployment telemetry beyond ARM inventory are extension points. Use the supplied imports and evidence links in the first release.

## References

- [Azure App Service ZIP deployment](https://learn.microsoft.com/azure/app-service/deploy-zip)
- [App Service authentication and authorization](https://learn.microsoft.com/azure/app-service/overview-authentication-authorization)
- [App Service identity claims](https://learn.microsoft.com/azure/app-service/configure-authentication-user-identities)
- [Azure Cost Management exports](https://learn.microsoft.com/azure/cost-management-billing/costs/tutorial-improved-exports)
- [SharePoint list CSV export](https://support.microsoft.com/en-us/sharepoint/lists/data-and-lists/export-to-excel-from-sharepoint-or-lists)
