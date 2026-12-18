# Changelog

## 1.1.0

- Upgraded platform integration for **Crossea Common Platform + Optional Units (`CUP/1`)**: Zero-Reauth signed context propagation between Crossea Hub (`https://hub.crossea.info/v1/ide-on/mcp`) and the unified `crossea-workspace` core (<1ms in-process dispatch for PM, Project, Motion Lite, and CMS).
- Added documentation and workflow support for the optional single-entry local companion gateway (`crossea mcp`, `@crossea/local-companion` v1.1.0) unifying all 5 Crossea systems (Workspace, Hub, DB, FTP, Editor) into one IDE MCP connection.
- Updated Official MCP Registry manifest (`info.crossea/ide-on`) to `v1.1.0`.

## 1.0.0

- Initial release of **Crossea IDE-ON** thin extension for VS Code Marketplace & Open VSX.
- Native `mcpServerDefinitionProviders` auto-registration for `https://hub.crossea.info/v1/ide-on/mcp`.
- Live credit balance status bar indicator with `low_balance` / `quota_exceeded` alerts and 1-click links to `/ide-on`, `/pricing`, and `/site/ide-on`.
- Safe `.vscode/mcp.json` workspace merger and OS keychain (`SecretStorage`) API key management.
