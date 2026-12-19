# Crossea IDE-ON

Connect **VS Code**, **Cursor**, **Windsurf**, and **Antigravity / Open VSX** editors directly to **Crossea IDE-ON** — the unified **CUP/1 Common Platform MCP gateway** for Crossea Suite.

## Features

- **5 Unified Workflows + Native & Game Systems (v1.2.0)**: **1. Plan** (Mind / Project / PM with 4 native `targetProfile` blueprints), **2. Create** (Visual / Motion / Translate / Editor), **3. Ship** (DB / FTP), **4. Protect** (Ops / Shield + progressive `native_systems` module for .NET / C++ / Unity / Unreal / Embedded), and **5. Grow** (CMS / Tube / Growth) — with shared `projectId` auto-chaining across units.
- **Official C++ / C# / Unity / Unreal / Embedded Reference & Static Analysis**: On-demand `native_systems` module (`0 extra tokens` for Web devs until loaded) provides `cop_search_native_reference`, `cop_fetch_official_doc` (strict official allowlist + SSRF + Google SAIF sanitization + TTL cache), `cop_audit_native_code`, `cop_generate_native_ci_workflow`, and C#/C++ CVE auditing (`NuGet`, `vcpkg`, `Conan`, `CMake FetchContent`).
- **4 First-5-Minutes Standard Courses (`ide_run_standard_course`)**: Launch `vibe_to_commercial`, `release_to_growth_blast`, `weekly_growth_loop`, or `native_systems_release` in one command from IDE chat or the Web portal.
- **Zero-Config Remote MCP Auto-Registration**: Automatically registers `https://hub.crossea.info/v1/ide-on/mcp` via VS Code's native `mcpServerDefinitionProviders` API (OAuth 2.1 PKCE + RFC 7591 DCR). Backed by Crossea Hub (`CUP/1` Zero-Reauth) and the consolidated `crossea-workspace` Core (<1ms in-process dispatch).
- **1-Click OAuth Connectors, Executive ROI & CS-to-Fix Loop**: Connect Google, Stripe, and GitHub without pasting raw keys; monitor AI/Cloud/Ads vs Stripe MRR ROI (`cgr_get_executive_roi`); and route customer inquiries/unanswered chat straight into PM fix tasks (`cgr_triage_cs_loop`) with Fail-Closed HITL approval.
- **Optional Single-Entry Local Gateway (`crossea mcp`)**: Pair with `@crossea/local-companion` (`v1.1.1`) to unify Cloud (`Hub` + `Workspace`) and Local (`DB` + `FTP` + `Editor`) into a single stdio MCP server (`crossea`, 127 tools).
- **Live Credit Balance Status Bar**: Optionally save a Crossea API key (`tdc_live_*`) in your OS keychain (`SecretStorage`) to monitor remaining plan credits in real time, with automatic low-balance and quota alerts.
- **1-Click Portal & Billing Actions**: Jump directly from the status bar or Command Palette to:
  - **IDE-ON Connection Hub** (`https://hub.crossea.info/ide-on`) — toggle modules ON/OFF to minimize LLM context tokens.
  - **Pricing & Credit Top-Ups** (`https://hub.crossea.info/pricing`) — top up credits or switch plans and resume immediately without restarting your IDE.
  - **Setup & Download Guide** (`https://www.crossea.info/site/ide-on`).
- **Workspace `.vscode/mcp.json` Helper**: Safely merges `crossea-ide-on` into `.vscode/mcp.json` without overwriting existing MCP servers or writing plaintext secrets.

## Included Public Crossea Suite Tools

- **Free Tier (50 cr/month, auto-reset on the 1st; read & rollback always 0 cr)**: Crossea Hub, Crossea Mind, Crossea Project, Crossea Ops (core audits), Crossea DB, Crossea FTP, Crossea Editor.
- **Builder Tier+**: Crossea Translate, Crossea Visual, Crossea Tube, Crossea Shield (virtual patching & defense).

## Privacy & Security

- Zero Data Retention on audits; API keys are stored strictly in VS Code `SecretStorage` (OS keychain) and are never written to `.vscode/mcp.json` or `settings.json`.
- Endpoint configuration enforces a strict Crossea HTTPS origin allowlist.
