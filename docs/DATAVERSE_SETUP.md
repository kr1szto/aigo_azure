# Dataverse development preparation

Dataverse is the selected governance authority. No development environment is available yet, and no real tenant provisioning or validation has been performed. There is no local demonstration application or fallback store.

## Prerequisites

1. Provision an approved Dataverse development environment with the required capacity/licensing, residency and operational ownership.
2. Create an unmanaged solution, for example `aigocore`, using publisher prefix `aigo`.
3. Configure a separate approved deployment/customization identity for schema provisioning. Keep secrets outside Git and chat.
4. Prepare the application identity and least-privilege Dataverse roles. Runtime access should be read/write on the workspace pointer and create/read on immutable record versions, publications and audit events. Normal portal users must not receive unrestricted direct writes. Final production roles require qualification.
5. Establish Entra application authentication, scoped record/field authorization, approved networking, auditing, retention and Power Platform ALM as part of the production implementation. The deleted demo's authentication/role implementation is not retained.

## Schema plan

After installing the repository's development dependencies:

```sh
npm run dataverse:plan
```

This prints a preliminary four-table plan and performs no network requests. `aigo_workspace`, `aigo_recordversion`, `aigo_publication`, and `aigo_auditevent` support the initial publication protocol. They are not the complete production data model or an approved managed-solution release.

The retained adapter requires an initialized, approved registry publication. It raises an initialization error for a workspace without one; it never supplies sample records or field definitions. Creating that first publication and the complete schema migration process remain implementation work.

## Explicit schema application

Review the plan first. In the approved development environment only, configure `DATAVERSE_URL`, `DATAVERSE_SOLUTION`, `AIGO_WORKSPACE_ID` and an approved Azure Identity credential source. The separately invoked command is:

```sh
node --env-file-if-exists=.env --import tsx scripts/dataverse-schema.ts --apply
```

Existing tables and workspace data are retained; existing definitions are not automatically upgraded or certified. Inspect metadata, roles and solution ownership before use. The command has not been run against any real tenant.

The endpoint policy currently supports commercial `*.crm[number].dynamics.com` organization hosts. Other clouds, private networking, actual token acquisition, concurrency/rollback, payload/scale limits, recovery and retention require live qualification. Transport unit tests use injected test responses and cannot establish these guarantees.
