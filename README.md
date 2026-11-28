# AIGO Azure

Production implementation project for the AIGO governance platform, with **Microsoft Dataverse as the authoritative governance store**.

The local demo application, file-backed store, demo authentication, seeded application data, browser assets and launch commands have been removed at the product owner's request. There is currently no runnable portal or deployable production application in this repository.

## Preserved project work

- [Detailed functional specification](docs/aigo/core-spec/FUNCTIONAL_SPEC.md), target API/MCP contracts and RFP traceability.
- [Original Word RFP](docs/source/Navrh_zadania_Azure_native_AI_Governance_Platform.docx), unchanged.
- [Accepted Dataverse decision](docs/decisions/ADR-001-dataverse.md).
- Dataverse HTTP/publication adapter, preliminary schema/provisioning tooling and registry domain utilities.
- Unit/transport tests and specification acceptance inputs. These are test inputs, not application seed data or a demo mode.

See the [document index](docs/README.md), [implementation status](docs/IMPLEMENTATION_STATUS.md) and [Dataverse setup](docs/DATAVERSE_SETUP.md).

## Development checks and Dataverse tooling

With Node.js 24.9+ and Python 3.10+:

```sh
npm ci
npm test
npm run build
npm run check:spec
npm run dataverse:plan
```

`build` compiles backend library code only. The schema-plan command performs no remote requests. There are no `dev` or `start` application commands. `.env.example` contains Dataverse tooling settings only; credentials remain outside Git.

The retained adapter and schema have not been qualified against a real Dataverse environment. Production authentication/authorization, the application services/UI, durable jobs, live connectors, governance, FinOps, MCP/chat, reporting and operational acceptance still need implementation. Passing library tests does not establish production readiness.

Use [kr1szto/aigo_azure](https://github.com/kr1szto/aigo_azure) for this project. The separate `aigo_verify` repository remains an earlier reference project; its application code has not been copied here.
