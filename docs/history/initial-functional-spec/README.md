# AIGO Developer Handoff

Read AIGO_FUNCTIONAL_SPEC.md first. It defines the complete intended product, confirmed ownership model, explicit design defaults, detailed behavior, calculations and acceptance outcomes. It is intended for a human developer or another development tool.

## Contents

- AIGO_FUNCTIONAL_SPEC.md: complete functional specification with architecture, field model, screen behavior, API collectors, costs, MCP/chat, administration and operations.
- openapi.json: OpenAPI 3.1 target REST contract with 44 paths, 54 operations and 74 reusable schemas. These are target routes, not the current demo API.
- mcp-tools.json: seven read-only tool declarations with self-contained input/output JSON Schemas and read-only annotations.
- acceptance-tests.feature: 28 Given/When/Then scenarios. These are requirements; implement step definitions in the selected test framework.
- acceptance-fixtures.json: fictional registry entries, fixed acceptance clock, expected EUR totals, freshness and mapping conflict cases.
- sample-import-profile.json: explicit column and legacy value mapping for the supplied sample.
- sample-sharepoint-registry.csv: fictional initial import using legacy SharePoint column names and values; use explicit value mapping.
- validate_handoff.py: dependency-free reproducible structural/document checks.
- VALIDATION.md: structural verification performed and its limits.

## Implementation precedence

The specification defines business behavior; OpenAPI and MCP schemas define machine interfaces. Resolve any contradiction explicitly rather than silently choosing a behavior. Roles, numeric limits and operational defaults are design decisions that the product owner can refine without changing confirmed requirements.

The existing aigo-workspace-package.zip is a visual/behavioral reference, not proof that the target is implemented. This handoff does not change the running application.

## Instruction for another development tool

Build the complete product in AIGO_FUNCTIONAL_SPEC.md. Preserve confirmed requirements INT01–INT08. Use the target OpenAPI contract and MCP tool schemas and implement the acceptance scenarios with controlled fixtures. Supply a runnable persistent editable demo and a deployable server/database/worker package. APIs collect external evidence automatically; MCP exposes read-only application data to the chat agent. The application owns the registry after its initial SharePoint CSV import. Static dashboards and keyword lookup do not substitute for registry editing, reliable synchronization or real cited model chat. Keep credentials external and connections disabled until configured. Treat design defaults as configuration, not hidden organizational facts. Report completed acceptance checks and remaining environment setup precisely.
