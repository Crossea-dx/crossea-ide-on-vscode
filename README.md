# Crossea IDE-ON

**AI writes your code. Crossea IDE-ON audits, ships, protects, and operates it — right from your IDE.**
**コードを書くのはいつもの AI。監査・安全リリース・本番保守・資料出力・グロースまでを、Crossea IDE-ON 1 つの IDE ツールで完結。**

### Demo (English)
![Crossea IDE-ON Demo (EN): 1-Click Audit, Safe DB/FTP Release, Production Defense & GA4 Growth](assets/demo-lifecycle.gif)

### デモ（日本語）
![Crossea IDE-ON デモ（日本語）：1クリック監査・DB/FTP 安全リリース・本番防御・解説資料/動画・GA4 改善](assets/demo-lifecycle-ja.gif)

One lightweight MCP extension for **VS Code**, **Cursor**, **Windsurf**, and **Antigravity**. Start with a 1-click pre-release audit on your current file, then switch on built-in capabilities for safe DB/server releases, production defense, handoff docs/videos, and post-launch growth — **all inside a single tool, with 0 extra context tokens for any capability you leave OFF**.

VS Code・Cursor・Windsurf・Antigravity 対応の軽量 MCP 拡張機能です。まずは手元のファイルを右クリック 1 回でリリース前監査。必要に応じて DB/FTP 安全反映、本番防御・監視、解説資料・図解動画出力、GA4 グロースを同じサイドバーで ON にできます（**未使用機能は 0 トークン**）。

- **Free to start / 月 50 クレジット無料**: 50 credits/month (resets on the 1st, no credit card required; read & rollback actions are `0 cr`)
- **83–95% fewer MCP tokens / トークン 83〜95% 削減**: Progressive capability loading keeps your AI assistant fast and focused
- **1-Click OAuth Sign-In / 1 クリック認証**: No raw API keys in `.vscode/mcp.json` or Git (OS Keychain `SecretStorage`)
- **Zero Data Retention / データ非保持**: Source code audited in memory and never retained

---

## 30-Second Quickstart / 30 秒クイックスタート

1. **Install / 導入**: Install `Crossea IDE-ON` from the Marketplace.
2. **1-Click Sign-In / 1 クリック接続**: Click **Crossea IDE-ON** in the left sidebar (or status bar) — auto-registers `https://hub.crossea.info/v1/ide-on/mcp` via OAuth 2.1.
3. **Run Your First Audit / 初回監査**: Right-click any open file → **`Crossea IDE-ON: Audit Active File`** for instant Security, CVE, and UI/UX diagnostics right in your editor.

---

## One Tool, Full Post-Code Lifecycle / 1 つのツールでリリース〜保守運用まで完結

![Crossea IDE-ON Post-Code Lifecycle Overview (EN)](assets/lifecycle-overview.png)

![Crossea IDE-ON ポストコード・ライフサイクル全体図（日本語）](assets/lifecycle-overview-ja.png)

Instead of juggling a dozen disconnected extensions and MCP servers, **Crossea IDE-ON** packs the entire post-code lifecycle as toggleable built-in capabilities inside one control panel:

| Stage / 工程 | Built-In Capability Inside Crossea IDE-ON / 内蔵機能 | Token Cost While OFF |
| :--- | :--- | :---: |
| **1. Pre-Release Audit**<br>リリース前監査 *(Start here)* | Catch hardcoded secrets, OWASP/MASVS & C++/C# flaws, dependency CVEs (OSV), "AI-slop" UI issues, WCAG accessibility gaps, and SEO/AIO/LLMO problems — with inline lightbulb quick fixes<br>秘密鍵・XSS・CVE・AI Slop UI・アクセシビリティ・SEO をエディタ内で即診断＆修正 | Default ON |
| **2. Safe Release (DB & FTP)**<br>安全リリース・保守 | Interactive DB Wiremaps & Firebase/SQL Rules audit; FTP/FTPS/SFTP sync with SHA-256 diffs, browser visual approval, automatic pre-write backups, and 1-click rollback<br>DB 構成図・Rules 監査・SHA-256 差分・視覚承認・自動バックアップ＆即復旧 | `0 tokens` |
| **3. Production Ops & Defense**<br>本番監視・緊急防御 | Live site health checks, surgical temporary virtual patches before hotfixes ship, and automated CI hardening<br>稼働監視・本修正前の緊急仮想パッチ・CI セキュリティ強化 | `0 tokens` |
| **4. Handoff Docs & Training**<br>解説資料・図解動画 | Turn any source file into beginner/client-ready HTML walkthroughs, collision-free explainer motion videos, 16:9 HTML slides, Word (`.docx`), PowerPoint (`.pptx`), PDF, or Google Docs/Slides/Sheets<br>ソースコードから解説 HTML・図解動画・Word/PPTX/PDF・Google Docs を自動生成 | `0 tokens` |
| **5. Post-Launch Growth**<br>運用後の改善・多言語化 | Live GA4 + Google Search Console funnel insights, inquiry-to-fix loop, domain-glossary localization, and release assets<br>GA4 / Search Console 分析→修正タスク化・用語辞書翻訳・広報支援 | `0 tokens` |
| **6. Spec & Planning**<br>構想・設計・進行管理 | Product specs, architecture blueprints, and WBS/QA release gates synced to the same project context<br>要件整理・設計ブループリント・WBS/QA ゲート管理 | `0 tokens` |

> **Everything runs inside Crossea IDE-ON**: switch individual capabilities ON or OFF anytime in the sidebar or at [hub.crossea.info/ide-on](https://hub.crossea.info/ide-on) — no IDE restart required.

---

## Built-In IDE Experience / IDE 内の操作体験

- **Left Sidebar Control Panel (10 Languages / 10言語対応)**: Always-ON / OFF toggle, 1-click mode presets (`balanced`, `web_craft`, `mobile_app`, `native_game`, `ai_gemini4`), project stack auto-detection, live credit & token-usage ledger, and 42 genre-tabbed slash commands (`/crossea`, `/crossea-audit`, `/crossea-cve`, `/crossea-db`, `/crossea-ftp`, `/crossea-training`, `/crossea-growth`, etc.).
- **4 Guided Standard Courses (`ide_run_standard_course`)**: Run end-to-end workflows (`vibe_to_commercial`, `release_to_growth_blast`, `weekly_growth_loop`, `native_systems_release`) in one command.
- **Broad Stack Support / 対応技術**: Web / SaaS (Next.js, React, Vue, Svelte, Node, Python), Mobile (Flutter, React Native, iOS Swift, Android Kotlin), and Native / Game (.NET C#, ISO C++17/20/23, Unity, Unreal Engine, Embedded RTOS).
- **Optional Local Companion (`crossea mcp`)**: Pair with `@crossea/local-companion` when you also want local filesystem DB/FTP/editing tools unified under the same single IDE connection.

---

## Plans & Credit Transparency / 料金・クレジット

- **Free (50 cr/month, auto-reset on the 1st / 月 50 cr 無料)**: All 15 Crossea products unlocked with zero feature locks (plus free all-user Reference Hub including Adobe/Blender/C++/C#). Panel/settings/read/rollback actions are `0 cr`.
- **Basic (Builder) / Business (Team) / Enterprise**: All 15 products unlocked with progressively lower per-credit unit rates (Basic ¥7.25/cr → Business ¥5.92/cr → Enterprise ¥4.99/cr), unlimited seats, and OAuth Shared Credit Group management (`hub.crossea.info/billing/team`). **Business & Enterprise** additionally unlock BYOK and the **Base Generative AI Toggle (1.5x gateway multiplier)**. Top up anytime at [hub.crossea.info/pricing](https://hub.crossea.info/pricing) and resume immediately without restarting your IDE.

---

## Privacy & Security / プライバシーと安全性

- **Zero Data Retention**: Code and security audits run in memory and are never retained.
- **OS Keychain Storage**: Credentials are stored exclusively in VS Code `SecretStorage` — never written to `.vscode/mcp.json` or Git.
- **Human-in-the-Loop (HITL) Safety**: Production DB mutations, FTP uploads, and external publishing require explicit human approval with automatic rollback snapshots.
- **Strict Origin Allowlist**: Remote MCP endpoint configuration only permits verified `https://hub.crossea.info` origins.

## Links / 公式リンク

- **Setup & Feature Guide（導入ガイド）**: [www.crossea.info/site/ide-on](https://www.crossea.info/site/ide-on)
- **Control Hub（機能 ON/OFF 切替）**: [hub.crossea.info/ide-on](https://hub.crossea.info/ide-on)
- **Pricing & Credits（料金・残高）**: [hub.crossea.info/pricing](https://hub.crossea.info/pricing)
- **Security Check Sheet（セキュリティチェックシート）**: [www.crossea.info/site/ide-on/security-sheet](https://www.crossea.info/site/ide-on/security-sheet)
