# Crossea IDE-ON — Official Antigravity Plugin (v1.6.15)

**AI writes your code. Crossea IDE-ON audits, ships, protects, and operates it inside Google Antigravity.**
**Google Antigravity から全 15 製品（189 ツール）・Google 公式 API 最優先ルール・34 API 一次検証済みリファレンス（380 件）を 1 プラグインで統合運用。**

> **▶ 音声付き解説動画（Chirp 3: HD ナレーション）**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)

![Crossea IDE-ON デモ（日本語）](https://raw.githubusercontent.com/Crossea-dx/crossea-ide-on-vscode/main/assets/demo-lifecycle-ja.gif)

![Crossea IDE-ON ライフサイクル全体図（日本語）](https://raw.githubusercontent.com/Crossea-dx/crossea-ide-on-vscode/main/assets/lifecycle-overview-ja.png)

## 1-Click Setup for Antigravity IDE (Recommended)
1. Install **`Crossea IDE-ON`** (`crossea.crossea-ide-on` v1.6.15) from Open VSX / VS Code Marketplace.
2. Click **「1クリックでサインイン」** in the Crossea sidebar.
3. Approve in your browser — the extension automatically syncs this Antigravity plugin (`plugin.json`, `rules/AGENTS.md`, `skills/crossea-ide-on/SKILL.md`, and authenticated `mcp_config.json`) with **no code copy-paste and no IDE restart**.

## Standalone Local Install (Antigravity App / CLI)

### Windows (PowerShell)
```powershell
pwsh -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

### macOS / Linux
```bash
bash ./install.sh
```

## Pricing & Credit Consumption / 料金・クレジット消費

Crossea IDE-ON is a **credit-based commercial SaaS** with a monthly evaluation allowance on Free:

| Plan | Monthly (JPY, tax incl.) | Monthly Credits | Unit Rate | Highlights |
| :--- | :---: | :---: | :---: | :--- |
| **Free (Trial)** | ¥0 | 15 cr / mo | — | Evaluate all 15 products; 5 free summary/reference lookups/mo; fail-closed stop at 0 cr |
| **Basic (Builder)** | ¥3,190 (¥2,900 ex. tax) | 400 cr / mo | ¥7.98 / cr | Individual & small commercial builds, unlimited seats |
| **Business (Team)** | ¥16,280 (¥14,800 ex. tax) | 2,500 cr / mo | ¥6.51 / cr | Team pool + **BYOK & Base AI Gateway (1.5x)** |
| **Enterprise** | ¥82,280 (¥74,800 ex. tax) | 15,000 cr / mo | ¥5.49 / cr | Dedicated governance + large credit pool + Base AI |

- **Paid Execution Tools (169 / 189 tools)**: `1–3 cr` base + token-proportional usage (capped at `20 cr` standard / `50 cr` heavy; 100% auto-refund on upstream failure).
- **Always `0 cr` Control / Inspection Tools**: Control panel, balance/profile checks, module toggles, and rollback restore (`0 cr` always); summary & Reference Hub lookups are free up to **5/mo on Free** (`1 cr` thereafter) and **unlimited `0 cr` on Paid plans**.
- **Pricing & Top-Up**: [hub.crossea.info/pricing](https://hub.crossea.info/pricing)

## What's Included
- `plugin.json` — Antigravity Plugin Manifest (`v1.6.15`)
- `mcp_config.json` — Streamable HTTP MCP connection to `https://hub.crossea.info/v1/ide-on/mcp` (OAuth 2.1 PKCE + DCR)
- `hooks.json` & `scripts/crossea-hook.cjs` — Cross-platform local-only lifecycle hooks (`SessionStart` API/MCP auto-grounding, `PreToolUse` Release Gate, `PostToolUse` manifest tracker)
- `agents/crossea-reference-reviewer.md` — Read-only Reference-Grounded Reviewer & Release Gate subagent
- `skills/crossea-ide-on/SKILL.md` — Workflow routing, Google API-First policy, Antigravity orchestration matrix & 42 slash command guide
- `rules/AGENTS.md` — Google API First Policy / Zero-Secret / ZDR / HITL / SAIF / Antigravity orchestration guardrails
- `assets/logo.svg` — High-contrast square Crossea brand icon

## Other IDEs (Universal Compatibility)
- **VS Code**: VS Code Marketplace (`crossea.crossea-ide-on` v1.6.15)
- **Cursor / Windsurf / VSCodium / Antigravity IDE**: Open VSX (`crossea.crossea-ide-on` v1.6.15) or `.vsix` direct install
- **Claude Code / Claude Desktop / Gemini CLI / Codex / Zed / JetBrains / Cline / Roo Code**: Official MCP Registry (`info.crossea/ide-on` v1.6.15 → `https://hub.crossea.info/v1/ide-on/mcp`)
