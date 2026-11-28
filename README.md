# AIGO Azure

This repository is the project home for the Azure-native AIGO registry and oversight platform. It currently contains the requirements and developer handoff; an application has not been implemented in this repository.

Start with the [functional-specification package](docs/aigo/core-spec/README.md), the [detailed specification](docs/aigo/core-spec/FUNCTIONAL_SPEC.md), or the [complete document index](docs/README.md).

## Intended product

One authoritative, editable registry connects AI use cases/systems, reusable AI tools and shared AI services through permanent AI IDs. SharePoint supplies an initial CSV; registry maintenance then happens in the application. Typed configurable columns and visual CSV mapping support the organization’s existing data.

API collectors retrieve deployment, identity/access, operational, delivery and financial evidence. Authorized users inspect the same data through portfolio/detail views, reporting, read-only MCP and cited chat. The complete scope covers all eight RFP oversight outcomes: portfolio, accountability, technical traceability, access provenance, audit history, operational evidence, actual costs/forecasts, and discovery/reconciliation. No Jira dependency is required.

The RFP proposes Microsoft Azure/Power Platform and Dataverse. The current specification preserves that baseline and identifies an explicit architecture decision for a PostgreSQL alternative and custom portal. Selective VerifyWise reuse remains a reviewed option, subject to capability, architecture and licence requirements; this repository does not include the VerifyWise application code.

## Included documents

- Original Word RFP, copied unchanged.
- Current specification: 286 numbered requirements, 62 formal RFP trace items and 12 conversation requirements.
- 61 implementation acceptance scenario designs.
- Target OpenAPI, logical data model and eleven read-only MCP tool contracts.
- Editable fictional portfolio/detail, CSV/mapping, allocation and forecast examples.
- Dependency-free documentation generators and mechanical validation.
- Earlier visual concepts, proposals and prototype documentation, clearly separated as history.

## Check the current handoff

With Python 3.10+ and its standard library, run from the repository root:

```sh
python3 docs/aigo/core-spec/validate_spec.py
```

See the package README before regenerating files; regeneration replaces illustrative fixture edits. Mechanical checks validate the handoff’s internal consistency and examples. They do not certify an application, live providers, permissions, financial accuracy or production readiness.

## Project continuity

Use [kr1szto/aigo_azure](https://github.com/kr1szto/aigo_azure) for subsequent project work. The earlier [aigo_verify repository](https://github.com/kr1szto/aigo_verify) remains a historical implementation/reuse reference. No dependencies, credentials, runtime databases or installation packages were migrated. Source documents and archived reports retain their provenance; previous test reports are not fresh validation of this repository.
