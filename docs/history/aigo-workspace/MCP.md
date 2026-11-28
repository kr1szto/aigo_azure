# Read-only agent access

The workspace is an MCP server exposing application data to your chosen chat agent. API collectors retrieve external tool data separately. No model, agent runtime or chat transcript store is bundled.

## Tools

- `search_registry({query?})`: find records by their registry values.
- `get_ai_record({aiId})`: full entry, evidence, costs and attention flags.
- `get_portfolio_summary({})`: counts, attention count and cost totals separated by reporting month and currency.
- `get_costs({aiId?})`: cost rows and reporting baselines.

Results identify demo/live mode and include source timestamps and references where present. Agents should cite AI IDs/source references, disclose demo mode, distinguish recorded decisions from their own interpretation, and state when evidence is stale or missing. No tool writes data.

## Local stdio connection

Run the workspace first. Add this MCP configuration to a compatible local agent client, replacing the script path with its actual absolute location:

```json
{
  "mcpServers": {
    "aigo": {
      "command": "node",
      "args": ["/absolute/path/to/aigo-workspace/scripts/mcp-stdio.mjs"],
      "env": {"AIGO_URL": "http://127.0.0.1:3100"}
    }
  }
}
```

The bridge accepts newline-delimited JSON-RPC on stdin and writes responses to stdout. It is restricted to loopback HTTP hosts and supplies no credentials. Use it only with the local application. Anyone with local server access receives local admin-equivalent read access to this shared dataset.

## HTTP transport

`POST /mcp` accepts JSON-RPC initialize, ping, tools/list and tools/call. Supported protocol: 2025-06-18. JSON responses are returned directly without SSE or retained sessions. Notifications return HTTP 202 with no body; GET returns 405. Origin headers are checked against the configured public origin or the local request origin. Existing application authorization applies before any MCP call; viewers get only read tools.

The application does not implement OAuth discovery or agent-provider login. A hosted MCP deployment requires a client that can authenticate through the selected identity infrastructure or additional OAuth integration. Verify your chosen agent client before assuming remote compatibility.

Use Agent access in the browser to exercise the real tools without installing an agent. This is a tool explorer, not a language model chat.
