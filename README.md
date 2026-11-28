# AIGO Azure

AIGO's Azure-native AI registry and oversight application. **Dataverse is the selected authoritative governance store.** The first registry/import workflow is runnable locally; the complete specification remains the delivery target.

## Run the local demonstration

Requires Node.js 24.9+ and npm.

```sh
npm ci
npm run dev
```

Open [http://127.0.0.1:3100](http://127.0.0.1:3100). The default mode is a clearly labelled, loopback-only demonstration with four fictional portfolio entries. Edits persist under ignored `.local/`. No tenant, external provider or real model is connected. Stop with Control+C.

Try record editing or **Add entry**, maintain typed **Columns**, import the example CSV through mapping/preview/commit, and inspect **Audit history**. Switch to **Demo auditor** to verify that reads remain available while maintenance actions are denied server-side. Archived custom columns retain their data. Imported owner labels remain unresolved until Entra directory integration is implemented.

## Selected architecture and live setup

A custom TypeScript/React portal and Node API use Dataverse for maintained registry/governance information. External providers retain authority over source observations. The local file store is for demonstration only and is never a live failover.

Read [ADR-001](docs/decisions/ADR-001-dataverse.md), [Dataverse setup](docs/DATAVERSE_SETUP.md) and [implementation status](docs/IMPLEMENTATION_STATUS.md). No development environment is available yet. The repository includes a schema dry run and Dataverse adapter; actual tenant/schema/identity behavior is unqualified. Live CSV publication remains disabled until the durable import worker is implemented.

```sh
npm run dataverse:plan
```

This prints a plan and performs no remote requests. The setup guide describes the separately invoked schema application command and required identities/roles. Runtime settings are documented in `.env.example`; credentials must stay outside Git.

## Check and build

```sh
npm test
npm run build
npm run check:spec
```

`npm run build` type-checks the source and builds browser/server output. `npm start` serves that output; in demo mode it remains loopback-only. Runtime dependencies are locked in `package-lock.json`. There is no automatic deployment or registration with another hosting provider.

## Requirements and project continuity

Start with the [document index](docs/README.md) or [complete functional specification](docs/aigo/core-spec/FUNCTIONAL_SPEC.md). It defines all eight outcomes: portfolio, accountability, technical traceability, access provenance, audit history, operations, actual costs/forecasts, and discovery/reconciliation. Configurable columns, initial CSV import and read-only MCP/chat remain part of the complete scope. SharePoint is initial input only. There is no Jira dependency.

The package contains 286 target requirements, traceability to 62 formal RFP items plus 12 conversation requirements, 61 acceptance scenario designs, API/MCP contracts, logical data definitions, editable examples and the unchanged original Word RFP. These target contracts are not a list of implemented routes. Current local tests are separate from the full acceptance designs and cannot certify production readiness.

Use [kr1szto/aigo_azure](https://github.com/kr1szto/aigo_azure) for this project. [aigo_verify](https://github.com/kr1szto/aigo_verify) is a historical reuse reference; its application code has not been copied. Historical documents and recorded prototype test reports remain clearly labelled in `docs/history`.
