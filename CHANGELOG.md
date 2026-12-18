# Changelog

## 1.1.1

- Unified presentation into **5 Workflows**: **Plan** (Mind / Project / PM), **Create** (Visual / Motion / Translate / Editor), **Ship** (DB / FTP), **Protect** (Ops / Shield), and **Grow** (CMS / Tube / Growth).
- Added **3 First-5-Minutes Standard Courses** (`ide_run_standard_course`: `vibe_to_commercial`, `release_to_growth_blast`, `weekly_growth_loop`) accessible from IDE MCP and the Quick Menu.
- Added **1-Click OAuth Connectors** (Google / Stripe / GitHub), **Executive Unit-Economics ROI** (`cgr_get_executive_roi`), **Post-Release CS/VOC -> Fix Loop** (`cgr_triage_cs_loop` / `cgr_resolve_cs_ticket`), and **Shared Project Graph (`projectId` auto-chaining)** (`cpj_get_project_context` / `cpj_chain_project_event`).
- Updated Official MCP Registry manifest (`info.crossea/ide-on`) to `v1.1.1`.

## 1.1.0

- Upgraded platform integration for **Crossea Common Platform + Optional Units (`CUP/1`)**: Zero-Reauth signed context propagation between Crossea Hub (`https://hub.crossea.info/v1/ide-on/mcp`) and the unified `crossea-workspace` core (<1ms in-process dispatch for PM, Project, Motion Lite, and CMS).
- Added documentation and workflow support for the optional single-entry local companion gateway (`crossea mcp`, `@crossea/local-companion` v1.1.0) unifying all 5 Crossea systems (Workspace, Hub, DB, FTP, Editor) into one IDE MCP connection.
- Updated Official MCP Registry manifest (`info.crossea/ide-on`) to `v1.1.0`.

## 1.0.0

- Initial release of **Crossea IDE-ON** thin extension for VS Code Marketplace & Open VSX.
- Native `mcpServerDefinitionProviders` auto-registration for `https://hub.crossea.info/v1/ide-on/mcp`.
- Live credit balance status bar indicator with `low_balance` / `quota_exceeded` alerts and 1-click links to `/ide-on`, `/pricing`, and `/site/ide-on`.
- Safe `.vscode/mcp.json` workspace merger and OS keychain (`SecretStorage`) API key management.
