# Verification performed

Date: 27 November 2026. Runtime: Node.js 24.9.0 on macOS.

- All 11 Node integration tests passed.
- Server, browser script and MCP bridge syntax checks passed.
- Browser verification: portfolio and detail rendering, registry owner edit/save, mock evidence note edit/save, cost snapshot edit/save and MCP tool search.
- Saved registry and evidence edits remained after restarting the server.
- Responsive checks: 390px and 1440px viewport widths had no page-level horizontal overflow. The registry table scrolls within its own container on small screens.
- No browser console warnings or errors were observed in the checked views.
- The actual local stdio MCP bridge completed initialization, accepted an initialized notification, listed four tools and retrieved AI-042.

Live API credentials, real source responses, hosted Entra authentication, external chat clients and a cloud deployment were not tested. See SETUP.md for integration and operational limits.
