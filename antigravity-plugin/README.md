# Crossea IDE-ON — Official Antigravity Plugin (v1.3.11)

One plugin connects **Google Antigravity** directly to all **15 multi-tenant Crossea Suite products**, **Crossea Team** collaboration, **Crossea-Base** runtime AI/API SSOT, the interactive **MCP App Control Panel**, and **42 localized slash commands**.

## Quick Install (Local Antigravity)

### Windows (PowerShell)
```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

### macOS / Linux
```bash
bash ./install.sh
```

## What's Included
- `plugin.json` — Antigravity Plugin Manifest (`v1.3.11`)
- `mcp_config.json` — Streamable HTTP MCP connection to `https://hub.crossea.info/v1/ide-on/mcp` (OAuth 2.1 PKCE + DCR)
- `skills/crossea-ide-on/SKILL.md` — Workflow routing & 42 slash command guide
- `rules/AGENTS.md` — Zero-Secret / ZDR / HITL / SAIF guardrails
- `assets/logo.svg` — High-contrast square Crossea brand icon

## Other IDEs (Universal Compatibility)
- **VS Code**: VS Code Marketplace (`crossea.crossea-ide-on` v1.3.11)
- **Cursor / Windsurf / VSCodium / Antigravity IDE**: Open VSX (`crossea.crossea-ide-on` v1.3.11) or `.vsix` direct install
- **Claude Code / Claude Desktop / Gemini CLI / Codex / Zed / JetBrains / Cline / Roo Code**: Official MCP Registry (`info.crossea/ide-on` v1.3.11 → `https://hub.crossea.info/v1/ide-on/mcp`)
