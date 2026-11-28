# Dataverse development connection

Dataverse has been selected. No environment is currently available, so no real tenant calls or provisioning have been performed.

## What can be reviewed now

Run the local application in demonstration mode. Portfolio/detail maintenance, typed columns, CSV mapping/preview/commit and audit history use fictional data persisted under `.local/`. The Dataverse adapter is a separate path and has transport tests. It never silently falls back to demo data.

## Development environment prerequisites

1. Have the organization provision an approved Dataverse development environment with the required licence/capacity and residency. Record its organization URL, environment/tenant IDs and operational owner.
2. Create an unmanaged solution, for example `aigocore`, using publisher prefix `aigo`. The schema script requires this existing publisher/solution; it does not create a tenant, acquire licences or change tenant policies.
3. Register the portal/browser public client in Entra with the exact portal redirect URI and authorization-code/PKCE flow. Register the Core API audience and delegated scope `access_as_user`. The foundation verifies v2 access tokens for the selected tenant, audience and authorized browser client.
4. Define API application roles `Aigo.Reader`, `Aigo.RegistryEditor`, `Aigo.SchemaAdmin` and assign them through approved groups. Reader grants portfolio reads; editor adds maintenance/import; schema admin adds column configuration. These are explicit portfolio-wide foundation roles, not the complete scoped ownership/reviewer model. Platform administration does not automatically confer these roles.
5. Create the Dataverse application user for the approved runtime managed identity/service principal. Give it only read/write on the workspace head and create/read on record versions, publications and audit events. No runtime update/delete on immutable tables; no solution-customization privilege. Ensure environment-level Dataverse auditing/retention is configured. Ordinary portal users should not receive direct writes to these organization-owned tables.
6. Use a separate approved deployment/customization identity to provision schema. Configure Azure Identity through the supported managed-identity/development credential source; never paste tokens/secrets into chat or commit them. Review credential-chain behavior for the deployment environment before production.

## Schema plan and optional application

```sh
npm run dataverse:plan
```

This is a dry run: it prints four table definitions and workspace initialization without network calls. The first publication adapter uses `aigo_workspace`, `aigo_recordversion`, `aigo_publication`, and `aigo_auditevent`. The complete target contains additional logical governance/observation/financial entities, which are not provisioned by this foundation.

Only after reviewing the plan in the approved development environment, configure `DATAVERSE_URL`, `DATAVERSE_SOLUTION`, `AIGO_WORKSPACE_ID` and the deployment identity locally. Then run:

```sh
node --env-file-if-exists=.env --import tsx scripts/dataverse-schema.ts --apply
```

Existing tables and workspace data are retained. Existing column definitions are not automatically upgraded or certified; inspect them and reconcile differences before use. Export the resulting solution into the approved Power Platform ALM process. This script is bootstrap tooling, not a complete managed-solution release pipeline.

## Connection configuration

Copy `.env.example` into an ignored `.env`. Set `AIGO_MODE=dataverse`, the organization URL, workspace ID, `APP_ORIGIN` (approved HTTPS portal origin), tenant, API audience/scope and browser client ID. The runtime uses Azure Identity for a Dataverse resource token and Entra bearer verification for human API requests. No Dataverse token reaches the browser.

The current URL policy supports commercial `*.crm[number].dynamics.com` organization hosts. Government/other clouds require explicit endpoint/authority qualification. Private connectivity may resolve the approved organization hostname through the organization's network; it is not an arbitrary endpoint bypass.

## Qualification still required

Verify table metadata, native concurrency/changeset rollback, application privileges, owner resolution, browser login, expired/wrong-audience tokens, source outage behavior, orphan staged-data cleanup and schema/export migration. Demonstrate restore and audit integrity. Measure full-scale query and import performance against the selected estate.

Live CSV commit is deliberately unavailable until durable jobs/replay records and worker recovery exist; local demo imports use in-process jobs. Live retirement is unavailable until technical disposition/governance checks exist. These limitations are reported as errors instead of accepting unsafe live operations. All 61 full-product acceptance scenarios remain pending against a complete implementation.
