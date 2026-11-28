# Dôvera AIGO workspace

A locally runnable application with an editable authoritative AI registry, portfolio and detail views, connected evidence, cost views, change history, API collectors and read-only MCP tools. Five fictional registry entries and illustrative source/cost records are included. Mock data is clearly labeled.

## Run

Requires Node.js 22.12+ (tested with Node.js 24). No dependency installation or build is required.

1. Extract the archive and enter the `aigo-workspace` directory.
2. Run `npm start`.
3. Open http://127.0.0.1:3100.

On macOS, `start-local.command` runs the same server. Keep the terminal open. Control+C stops it. If port 3100 is occupied, set `PORT` in `.env`. Copy `.env.example` to `.env` to customize; the start command loads it automatically. No external accounts are required for demo mode.

## Try it

- Portfolio: search by AI ID, name or owner; filter by lifecycle; open a record.
- Add registry entry: create a record and receive a permanent AI ID.
- Detail / Edit record: change purpose, owners, lifecycle, governance, source identifiers and evidence links.
- Detail / Evidence: edit mock source evidence, simulate an old retrieval or error, add/remove source mappings, and refresh.
- Detail / Costs and History: inspect linked charges and before/after registry changes. Expand Edit mock cost data to modify a complete monthly cost snapshot directly.
- Retire entry: preserves the AI ID, linked data and history. Edit the lifecycle to restore it.
- Data management: preview and publish the initial SharePoint CSV/JSON import; import monthly costs; download a JSON export.
- Agent access: inspect MCP tool results and connect your own chat agent.

Edits persist in `.state/demo/state.json` across server restarts. The ZIP excludes runtime state so a fresh extraction begins with clean fixtures. Demo refresh preserves manually edited mock evidence. To reset, stop the server and move `.state/demo` to a backup location, then restart.

## Data ownership

This application owns the registry after the initial SharePoint CSV import. There is no SharePoint synchronization. Imported AI IDs are retained. New IDs are allocated above existing numeric IDs. IDs cannot be changed through the editor and retired records are retained, preventing reuse. Later CSV imports are explicit bulk updates: rows merge by AI ID, omitted records remain, omitted columns preserve values, present blank cells clear fields. Required ID/name and duplicate IDs are checked; governance values imported from legacy CSV remain visible for review rather than silently normalized.

Registry changes use optimistic revision checks to prevent stale edits overwriting newer changes. Before/after registry values and mock evidence changes are retained in the local activity log. This is an editable server-side file, not a tamper-proof audit service.

## API and MCP preparation

See SETUP.md for each API connector's configuration, native record IDs, supported evidence, and limitations. Scheduled live retrieval is available for explicitly mapped source records. AI ID discovery and automatic billing ingestion are not implemented.

The application exposes read-only MCP tools through `POST /mcp`; see MCP.md. The chat agent and language model run in your chosen client. This package does not include a pretend chatbot or a model API key.

## Verify

`npm test` runs registry import, cost import, persistence, edit conflict, identity, mock evidence and MCP tests. `node --check public/app.js` checks browser script syntax.

## Deployment and operational limits

The local server binds to loopback in local-auth mode, which grants local administrators full access. Never expose local-auth mode through a tunnel or public reverse proxy. For Azure, use Entra authentication as described in SETUP.md; identity headers are trusted only behind the platform authentication boundary.

Storage is atomic JSON persistence with serialized writes inside one server process. Run one instance only. Back up the complete state directory and test restoration. This package is a runnable, editable demonstration and integration foundation; real connector access, source field mappings, deployment, security review, recovery, and operational monitoring require environment-specific validation. It is not a production certification.

The original archive is left unchanged outside this package.
