# Historical project documents

These are preserved reference snapshots, not the active implementation contract. Always use [the current specification](../aigo/core-spec/README.md) for new work. Instructions inside archived documents to build an older specification or run an older application are historical and do not supersede it.

| Directory | What it preserves | Limitations |
| --- | --- | --- |
| `verifywise-reference` | Earlier Core proposal, full workspace target contracts, inherited fork setup and recorded verification | References source code and services in [aigo_verify](https://github.com/kr1szto/aigo_verify); that code is not in this repository. Test results are historical reports, not new tests of aigo_azure. |
| `initial-functional-spec` | Earlier standalone developer handoff, schemas, fixtures and test designs | Superseded requirements/contracts; not the active API or MCP tool set. |
| `aigo-workspace` | Prototype behavior, setup, MCP and validation documents | Application/server files are not copied; old run instructions require the original prototype. |
| `aigo-dashboard` | Earliest dashboard README and contract | Its ongoing SharePoint-authority and Jira suggestions are superseded. |

The earlier stripped-down Core exclusions and PostgreSQL-only assumption are superseded by the full RFP scope and explicit governance-store decision. Current registry, access, operations, governance and FinOps requirements remain complete.

The HTML concept in `../visualizations` is a visual reference. It may show an earlier layout or narrower behavior; it does not demonstrate current product implementation.
