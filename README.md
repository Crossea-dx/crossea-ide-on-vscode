# Crossea IDE-ON (v1.6.15)

[![VS Code Marketplace](https://img.shields.io/visual-studio-marketplace/v/crossea.crossea-ide-on?label=VS%20Code%20Marketplace&color=0F5C4D)](https://marketplace.visualstudio.com/items?itemName=crossea.crossea-ide-on)
[![Open VSX](https://img.shields.io/open-vsx/v/crossea/crossea-ide-on?label=Open%20VSX&color=1E4D5C)](https://open-vsx.org/extension/crossea/crossea-ide-on)
[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-info.crossea%2Fide--on-0F5C4D)](https://registry.modelcontextprotocol.io/v0/servers?search=crossea)
[![Glama MCP Directory](https://img.shields.io/badge/Glama%20MCP-info.crossea%2Fide--on-1E4D5C)](https://glama.ai/mcp/connectors/info.crossea/ide-on)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **🇯🇵 日本語版ドキュメントはこちら**: [README.ja.md](README.ja.md)  
> **▶ Watch Narrated Explainer Video (Google Cloud TTS Chirp 3: HD)**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)

**AI writes your code. Crossea IDE-ON audits, ships, protects, and operates it — right from VS Code, Cursor, Windsurf, and Antigravity.**

### Why Developers Install Crossea IDE-ON First
1. **30-Second Pre-Release Audit for Vibe-Coded Apps**: Right-click any file to catch leaked secrets, OWASP/MASVS flaws, Firestore/SQL rule bugs, OSV CVEs, AI-slop UI, WCAG issues, and SEO/LLMO gaps before shipping.
2. **Progressive Tool Loading (83–95% AI Context Savings)**: Access **15 multi-tenant products (189 MCP tools)** through one Streamable HTTP OAuth 2.1 endpoint (`https://hub.crossea.info/v1/ide-on/mcp`) while loading only the active stage into your LLM's context window.
3. **1-Click Docs, Slides & Narrated Video from Code**: Generate walkthrough HTML, Motion explainer videos (Chirp 3: HD narration), `.pptx`, `.docx`, PDF, and Google Docs directly from your codebase.

![Crossea IDE-ON Demo (EN): 1-Click Audit, Safe DB/FTP Release, Production Defense & GA4 Growth](assets/demo-lifecycle.gif)

---

## 30-Second Quickstart

1. **Install** **`Crossea IDE-ON`** from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=crossea.crossea-ide-on) or [Open VSX](https://open-vsx.org/extension/crossea/crossea-ide-on) (Cursor / Windsurf / Antigravity).
2. **1-Click OAuth Sign-In**: Click **1-Click Sign In** in the Crossea sidebar (or status bar) and approve in your browser. Tokens are stored in your OS Keychain (`SecretStorage`) with automatic refresh — zero API key copy-paste. On **Antigravity IDE**, rules, skills, and authenticated MCP config sync automatically.
3. **Run Your First Audit**: Right-click any source file → **`Crossea IDE-ON: Audit Active File`**.

### Direct Remote MCP Connection (Any MCP Client)

```json
{
  "mcpServers": {
    "crossea-ide-on": {
      "url": "https://hub.crossea.info/v1/ide-on/mcp"
    }
  }
}
```

*Authenticates automatically via OAuth 2.1 PKCE + Dynamic Client Registration (DCR), or Bearer API key from [hub.crossea.info/ide-on](https://hub.crossea.info/ide-on).*

---

## Full Post-Code Lifecycle in One Gateway

![Crossea IDE-ON Post-Code Lifecycle Overview (EN)](assets/lifecycle-overview.png)

| Stage | Built-In Capabilities | Credit Cost |
| :--- | :--- | :---: |
| **1. Pre-Release Audit** | Secret leak scan, OWASP / Mobile MASVS, C++/C# native checks, OSV CVEs, Anti-AI-Slop UI, WCAG, SEO / AIO / LLMO diagnostics & quick fixes | **`1–2 cr+`** *(token-scaled)* |
| **2. Safe Release (DB & FTP)** | DB Wiremap diagrams, Firebase / SQL rules audit, FTP/FTPS/SFTP SHA-256 diffs, visual HITL approval, automatic backups & 1-click rollback | **`1 cr+`** *(read/restore `0 cr`)* |
| **3. Production Ops & Defense** | Uptime health checks, emergency virtual patching before hotfix deploy, CI security hardening | **`2 cr+`** *(token-scaled)* |
| **4. Handoff Docs & Training** | Code-to-HTML explainers, Motion video JSON, 16:9 slides, Word (`.docx`), PowerPoint (`.pptx`), PDF & Google Docs export | **`1–2 cr+`** *(MP4 `2 cr+`)* |
| **5. Post-Launch Growth & i18n** | GA4 + Search Console + Stripe funnel diagnosis → IDE tasks, glossary translation, CMS & YouTube PR studio | **`1–2 cr+`** *(token-scaled)* |
| **6. Plan & Team Collaboration** | Requirements/blueprint coaching, WBS/QA gates, Crossea Team soft-locks & Google Drive/Chat/Meet/Docs sync | **`1 cr+`** *(token-scaled)* |
| **Control & Reference Hub** | Module toggles, balance check, rollback restore & **34 official API reference manuals (380 verified entries)** including Google Cloud, Gemini 4, Stripe, Adobe & Blender | **`0 cr`** *(always free)* |

> **Context Savings vs. Credits**: Disabling unused modules saves your coding AI's prompt tokens (`tools/list` shrinks by 83–95%). Executing paid tools consumes Crossea credits (`cr`) as listed above.

---

## Pricing & Credit Billing (Transparent & Fail-Closed)

Start free with **15 credits/month (no credit card required)** and full access to all 15 products. Upgrade or top up anytime at [hub.crossea.info/pricing](https://hub.crossea.info/pricing) — resumes immediately without restarting your IDE.

| Plan | Monthly Price (JPY Tax Incl. / Ex. Tax) | USD Guide | Monthly Credits | Unit Cost (Ex. Tax) | Key Highlights |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Free** | **¥0** | **$0** | **15 cr / mo** | — | No card required · resets monthly · 5 free summary/reference lookups/mo · all 15 products unlocked · Fail-Closed at 0 cr |
| **Basic** *(Builder)* | **¥3,190** *(¥2,900 ex. tax)* | **$19** | **400 cr / mo** | ¥7.25 / cr | Solo & small teams · all 15 products · unlimited seats · Shared Credit Group |
| **Business** *(Team)* | **¥16,280** *(¥14,800 ex. tax)* | **$99** | **2,500 cr / mo** | ¥5.92 / cr | Production teams · **BYOK + Base AI Gateway (1.5×)** · CI/PR automation · invoice billing |
| **Enterprise** | **¥82,280** *(¥74,800 ex. tax)* | **$499** | **15,000 cr / mo** | ¥4.99 / cr | Dedicated governance · BYOK + Base AI · 365-day WORM audit logs · priority SLA |

- **Fair-Use Two-Tier Billing**: Pure inspection/balance/toggle/restore tools are always `0 cr`; summary & Reference Hub lookups include **5 free calls/mo on Free** (`1 cr` thereafter) and **unlimited `0 cr` on Paid plans**.
- **Per-Call Cap & 100% Auto-Refund**: Base 1–3 cr + token-proportional surcharge (capped at `20 cr/call` standard, `50 cr/call` video/heavy). Upstream failures automatically refund 100%; `Idempotency-Key` prevents double charges.
- **Fail-Closed Default**: Paid actions stop automatically at `0 cr` unless an Owner explicitly enables Auto Top-Up or Metered Overage with a monthly cap.

---

## Built-In IDE Experience & Supported Stacks

- **10-Language Sidebar Control Panel**: 1-click OAuth, Always-ON/OFF toggle, 5 mode presets (`balanced`, `web_craft`, `mobile_app`, `native_game`, `ai_gemini4`), live balance & last-5 credit history, and 42 custom slash commands.
- **5 Standard Courses (`ide_run_standard_course`)**: `vibe_to_commercial`, `release_to_growth_blast`, `weekly_growth_loop`, `native_systems_release`, and `mobile_app_store_release`.
- **Stacks**: Web/SaaS (Next.js, React, Vue, Node, Python, Go), Mobile (Flutter, React Native, Swift, Kotlin), Native/Game (.NET C#, C++17/20/23, Unity, Unreal, Embedded RTOS).

---

## Privacy & Security

- **Zero Data Retention (ZDR)**: Audited source code is processed in memory only and never persisted.
- **OS Keychain Token Storage**: OAuth tokens live in OS Keychain (`SecretStorage`) / `0600` config — never written to your repository.
- **Human-in-the-Loop (HITL)**: Production DB changes, FTP overwrites, and external publications require explicit human approval with automatic backups.

## Official Links

- **Product & Narrated Explainer Video**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)
- **Connection Hub & Module Toggles**: [hub.crossea.info/ide-on](https://hub.crossea.info/ide-on)
- **Pricing & Credit Top-Up**: [hub.crossea.info/pricing](https://hub.crossea.info/pricing)
- **Security Check Sheet (Enterprise)**: [www.crossea.info/site/ide-on/security-sheet](https://www.crossea.info/site/ide-on/security-sheet)
- **Japanese Documentation**: [README.ja.md](README.ja.md)
