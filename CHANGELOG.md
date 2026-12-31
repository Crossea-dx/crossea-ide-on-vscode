# Changelog

## 1.6.13 - 2026-12-31
- **Substantive Reference Hub Grounding (No Index-Only Stops)**: Strengthened Antigravity plugin rules (`antigravity-plugin/rules/AGENTS.md`), skills (`SKILL.md`), lifecycle hooks (`scripts/crossea-hook.cjs`), reviewer subagent (`agents/crossea-reference-reviewer.md`), and VSIX fallback assets (`src/antigravityBridge.js`) so agents never stop at `crossea://references/index` alone—requiring substantive `ide_search_references` / `.../summary` (0 cr) or `manualId` (1 cr) reads and a 1-line `manualId`/`REF-*` citation for both architecture/design proposals and implementation.
- **Full-File Audit Discipline (`cop_audit_*` & `cop_scan_security`)**: Prohibited reporting full-file audit passes from spot excerpts; requires submitting complete files or overlapping chunks covering 100% of lines (or explicitly labeling partial line ranges).
- **Google Developer Knowledge 403 Fallback**: Standardized immediate fallback to Crossea Reference Hub (`google-official-apis`), `gemini-api-docs` MCP, and `gcloud help` with a 1-line auth disconnect notice whenever `google-cloud-developer_developer-knowledge` returns `403 Forbidden`.

## 1.6.12 - 2026-12-30
- **Antigravity Native Command & Tool Orchestration (`antigravity-plugin/rules/AGENTS.md`, `antigravity-plugin/skills/crossea-ide-on/SKILL.md`, `src/antigravityBridge.js`)**: Added an Antigravity-scoped orchestration policy and workflow matrix that pairs Crossea IDE-ON MCP tools with Antigravity autonomous tools (`browser` subagent, `invoke_subagent`, `run_workflow`, `ask_question`, `generative_ui`, `schedule` / `automation`, `antigravity-guide`, `agy-customizations`) and recommends user-only slash commands (`/plan /grill-me`, `/goal`, `/boost`, `/swarm`, `/teamwork`, `/learn`, `/compact`, `/btw`) with copy-ready 1-line prompts without ever self-executing slash commands or starting `swarm` unprompted.

## 1.6.11 - 2026-12-29
- **Gemini 4 Interactions API & Official CLI Routing Standards (`src/buildStandards.js`, `antigravity-plugin/skills/crossea-ide-on/SKILL.md`)**: Updated target-project build blueprints and plugin guidance with stateful Interactions API mode (`store: true` + `previous_interaction_id` for server-managed `thought_signature`), Long Decode (`background: true` / `continuation_token` beyond 64K tokens), `agentic` long-form video processing, and Google's 3-CLI routing (`agy` interactive coding, `gemini-api` stateless scripts/CI, `gemini-cli` reserved for Enterprise Code Assist).
- **Live Chrome DevTools MCP QA & Google Labs Stitch `DESIGN.md` / `R2`–`R3` UI Asset Guardrails (`skills/anti-slop-ui-design/SKILL.md`, `antigravity-plugin/skills/anti-slop-ui-design/SKILL.md`, `antigravity-plugin/skills/adaptive-improvement-consult/SKILL.md`)**: Paired static Anti-Slop audits with live Chrome DevTools MCP verification (`1440px` / `430px` / `360px` viewports, LCP, WCAG 2.2 AA, zero console/network errors), aligned `DESIGN.md` workflow with `google-labs-code/stitch-skills`, restricted expressive animation/WebGL libraries (`react-bits`, `magicui`, `morphicons`, `threeui`, `scroll-craft`) to `R2`–`R3` surfaces (never `R1`), kept draft/prototype generators gated behind token normalization, and prohibited bulk-installing uncurated third-party skill collections or MCP bundles.
- **Skill Frontmatter Context Slimming**: Tightened YAML `description` fields across `crossea-ide-on`, `anti-slop-ui-design`, and `adaptive-improvement-consult` skills to minimize always-loaded skill context budget.

## 1.6.1 - 2026-12-28
- **Universal Core Execution Discipline in Plugin Rules (`antigravity-plugin/rules/AGENTS.md` & VSIX Fallback)**: Added all-user execution guardrails — *Plan First on Ambiguity & Wide Scope* (implementation plan before editing on ambiguous/architectural/3+ file changes without slowing down small clear edits), *Minimal Diff & Invariants* (no unrequested refactoring; <=3-line regression warnings), *Evidence-Based Verification Loop* (run tests/build/UI checks or state unverified gaps, fix root causes, include 1-line evidence), and *Guided Clarification & 2-Strike Pivot* (2–3 options with recommended choice first; stop & pivot after 2 identical errors; optional 1-line rule/silent-learning capture).
- **Antigravity Plugin Auto-Upgrade & OAuth Token Preservation (`src/antigravityBridge.js`, `install.ps1`, `install.sh`)**: VSIX upgrades now automatically refresh `~/.gemini/config/plugins/crossea-ide-on` rules, skills (including `adaptive-improvement-consult`), and `plugin.json` when the extension version advances, while `install.ps1` / `install.sh` preserve an existing authenticated `mcp_config.json` instead of overwriting active OAuth headers.

## 1.6.0 - 2026-12-27
- **Adaptive Improvement Consulting & Autonomous Missing-API Discovery (`adaptive-improvement-consult` Skill & Rule)**: Standardized IDE-ON's consultative improvement mindset — interviews improvement depth (Minimal / Hybrid 1+ with Approach 2 Bridge / Radical 2), grounds multi-plan cost/trade-off proposals in All-8-Domain Reference Hub, autonomously discovers beneficial unregistered official APIs and stores their verified references in Crossea Hub (`ide_register_discovered_api`), and iterates deterministic QA until zero defects before HITL-gated deployment.
- **Suite-Wide Unified UI Foundation (`@crossea/platform-sdk` W3C DTCG SSOT + Approach 2 Bridge)**: Introduced canonical W3C DTCG design tokens (`tokens.json` -> CSS / TypeScript / Tailwind Preset), framework-agnostic resilience core (`extractApiError`, 5-state region contract, native `<dialog>` HITL safety, Zero-Secret chat preview, 3-layer data visibility taxonomy), and deterministic Anti-Slop audit gate across all Crossea Suite surfaces.
- **Tri-Surface Visual & Ergonomics Harmonization (Web Control Panel / MCP App / VS Code Sidebar)**: Eliminated one-sided accent stripes (`SLOP-SIDE-STRIPE`), unified 4px spacing tokens and `tabular-nums`, and synced `v1.6.0` across VS Code Marketplace, Open VSX, Official MCP Registry (`server.json`), and Antigravity Plugin.

## 1.5.12 - 2026-12-27
- **Thin-Client Antigravity Plugin Slimming (`anti-slop-ui-design` & `AGENTS.md`)**: Replaced bulky local plain-text design checklists and prompt excerpts with live Hub MCP SSOT pointers (`ide_search_references`, `cop_audit_web_site`, `cop_audit_ux_ergonomics`) so Antigravity always grounds UI design and audits against the live Crossea Hub SSOT.
- **Commercial Free-Tier & Fair-Use Two-Tier Alignment (`15 cr/mo` & 5/mo Free Summary Cap)**: Synced marketplace descriptions, READMEs, and plugin metadata with the updated Crossea Hub v1.5.12 billing policy (Free `15 cr/mo` + up to 5 free summary/reference lookups per month; Paid plans keep unlimited `0 cr` summaries; per-step `billingOperationId` enforcement across multi-step pipelines).

## 1.5.11 - 2026-12-27
- **VS Code Marketplace Badge Compliance**: Replaced external `glama.ai` SVG badge with VS Code Marketplace-allowlisted `img.shields.io` badge while preserving the Glama MCP directory link, and synced all distribution channels (`v1.5.11`).

## 1.5.1 - 2026-12-27
- **Official Design Systems & Anti-Slop UI Engineering (`anti-slop-ui-design` Skill + Reference Manual)**: Bundled the `anti-slop-ui-design` skill and official Design Systems SSOT covering 13 global + 6 Japanese official design systems (Apple HIG, Google Material Design 3, Microsoft Fluent 2, IBM Carbon, Atlassian ADS, Ant Design, Digital Agency Japan DADS, SmartHR, etc.), 3-axis Expression Register (R1–R4), banned AI-slop checklist, GPU-only motion discipline, and multi-viewport WCAG 2.2 AA QA.
- **All-8-Domain Reference Hub Auto-Routing & Full Manual MCP Delivery**: Auto-pins required references across all 8 domains (`server-infra`, `security-standards`, `google-official-apis`, `product-ux-growth`, `commerce-stores`, `legal-compliance`, `engines-frameworks`, `creative-3d-apis`) into `.crossea/build-standards.md`, and enables on-demand full markdown manual retrieval (`manualId` / `includeManual`) via authenticated MCP.
- **Unified Two-Tier Summary (`0 cr`) vs Detailed Delivery (`1 cr`) Billing (`detailLevel`)**: Standardizes `detailLevel: "summary"` (0 cr) vs `detailLevel: "full"` (fixed 1 cr via `detailed_report_delivery` / `reference_manual_delivery`) across Reference Hub manuals, Team AI (`ctm_*`), Editor (`ced_*`), Tube (`ctb_*`), Growth (`cgr_*`), PM (`cpm_*`), Target Blueprint, and Google Freshness Brief, plus a free `0 cr` lightweight pre-check summary mode (`detailLevel: "summary"`) for `cop_audit_*` audits.
- **Training Mode P0–P2 Overhaul**: Added Diff Learning Mode, Project Onboarding Textbook, Learning Progress tracking, Unified Motion DSL v2.0 rendering, and ZDR secret redaction.

## 1.5.0 - 2026-12-26
- **Phase 1 Auto Model Router**: `ide_delegate_reasoning` & `/v1/ai-gateway/chat/completions` now default to `modelRole: "auto"`, dynamically selecting `text.fast` / `text.deep` / `text.reasoning_max` by task complexity & routing policy (`economy` / `balanced` / `quality`), with automatic 1-tier escalation on failure.
- **Phase 2 Launch-Triggered Freshness Sync**: Any user launching IDE-ON asynchronously triggers a TTL-locked official Google Gemini model list, SDK (`@google/genai`, `google-genai`), and model reference sync; safe same-generation GA updates auto-switch via signed `/api/v1/base/manifest` overrides while major/preview releases notify HQ for 1-click HITL promotion & rollback.
- **Phase 3 Silent Background Learning**: Quietly captures recurring error signatures & tenant-private AI-vs-User intent mismatches (`ide_manage_silent_learning`) and injects top preventive guardrails into internal Base AI context without polluting chat, with strict tenant isolation, TTL/usefulness decay, and Zero-Secret/SAIF guards.
- **Phase 4 Shared API Discovery DB**: Zero-Secret extraction of adopted APIs/SDKs (`ide_register_discovered_api`), safe official registry/docs indexing into `sharedApiCatalog` + Reference Hub so every maker immediately benefits at 0 credits.
- **Unified Developer Credit Metering**: Removed superadmin/HQ unlimited credit bypass across Crossea Hub and all satellite services so developer accounts meter real credits identically to regular tenants while retaining admin RBAC & coupon replenishment.

## 1.4.2 - 2026-12-25
- **English-First Marketplace README & Japanese Separation (`README.md` / `README.ja.md`)**: Split Marketplace/GitHub README into a conversion-focused English `README.md` (with badges and 3 killer hooks: 30s Pre-Release Audit, Progressive Tool Loading 83–95% context savings, 1-click Docs/Slides/Chirp 3 HD Video export) and a dedicated Japanese `README.ja.md`.
- **Tax-Inclusive Pricing Alignment**: Unified JPY tax-inclusive / tax-exclusive pricing across `package.json`, `README.md`, and `README.ja.md` (Basic ¥3,190 tax incl. / ¥2,900 ex. tax / $19; Business ¥16,280 / ¥14,800 / $99; Enterprise ¥82,280 / ¥74,800 / $499) to match Stripe & `hub.crossea.info/pricing` 100%.

## 1.4.1 - 2026-12-25
- **Zero-Friction 1-Click OAuth & `/ide-on/ide-auth` Fix**: Eliminated the login-button CSS `[hidden]` loop on `hub.crossea.info/ide-on/ide-auth`, externalized `/static/ide-auth.js` under strict `script-src 'self'`, and enabled 1-click browser approval that auto-launches `antigravity-ide://` and immediately activates Antigravity MCP with zero code copy-paste and zero restart.
- **100% Adopted API Coverage & Live Official Verification (34 / 34 APIs, 380 Reference Entries)**: Added comprehensive official manuals (`platform-billing-auth-dev-manual.md`, `external-saas-llm-connectors-manual.md`, `creative-adobe-blender-reference-manual.md`, plus Google Maps Platform), verified 96 / 96 official documentation URLs live (`0` broken links), synced 2026 primary-source specs (`Notion-Version: 2026-12-01`, `X-GitHub-Api-Version: 2026-03-10`, OpenAI Responses `text.format`, Anthropic GA Prompt Caching, Stripe `parseEventNotification`, MCP RFC 9728 / `2025-12-11` registry schema), and ran `--live` OWASP/SPDX sync.
- **Commercial Pricing & Credit Transparency in Marketplace Listing (`README.md` & `antigravity-plugin/README.md`)**: Reorganized listing copy with animated GIF demos, lifecycle overview visuals, narrated Chirp 3 HD explainer video link, full 4-tier pricing table (Free 50 cr evaluation / Basic ¥2,900 / Business ¥14,800 / Enterprise ¥74,800), and clear separation between AI context token savings and paid credit consumption (161 paid tools vs 20 free control/reference tools).
- **Synchronized v1.4.1 Distribution**: Bumped Crossea Hub (`IDE_ON_SERVER_VERSION`), VS Code Extension (`crossea.crossea-ide-on`), Open VSX package, Official Antigravity Plugin, and Official MCP Registry (`info.crossea/ide-on`) to `v1.4.1`.

## 1.4.0 - 2026-12-25
- **1-Click Antigravity IDE OAuth Auto-Sync Bridge (`src/antigravityBridge.js`)**: Automatically syncs Crossea IDE-ON credentials, MCP config, and bundled Antigravity plugin assets (`rules/AGENTS.md` & `skills/crossea-ide-on/SKILL.md`) with streamlined 1-click onboarding UX.
- **Full OAuth 2.1 Lifecycle (`tdc_oat_*` + `tdc_ort_*` Auto-Refresh & RFC 7009 Revocation, `src/oauthRefresh.js`)**: Accepts OAuth 2.1 access tokens (`tdc_oat_*`) alongside `tdc_live_*` keys, exchanges short-lived one-time `?code=` handoffs via `/api/v1/ide-on/ide-auth/exchange`, proactively refreshes expiring tokens with `tdc_ort_*` rotation (and 401 retry), and revokes tokens cleanly via `POST /v1/oauth/revoke` on sign-out.
- **Target-Project Latest Reference & Google 2026 TIPS Auto-Application (`src/buildStandards.js`, `crossea.applyBuildStandards`, `/apply-build-standards`)**: Detects target workspace stacks and writes `.crossea/build-standards.md` from live Crossea Hub `ide_get_target_build_blueprint` (with offline fallback) so apps built with IDE-ON automatically inherit live Google SDK versions (`@google/genai` / `google-genai`), canonical Gemini 4 / Gemma 4 models, File Slicing (`#32`), Native `.md` Docs sync (`#5`), Nano Banana 3 (`#61`), Omni 1.2 (`#9/#56`), and SynthID (`#63/#64`).
- **IDE-Native 1-Tap HITL Approval, 1-Click Slash Skills & Onboarding Context Import (`src/hitlApproval.js`, `src/slashSkills.js`, `src/contextImport.js`)**: Approve/reject pending `crossea-db` / `crossea-ftp` / local companion receipts directly inside VS Code without a Chrome extension, run/save reusable `/slash` macros, and import existing `.cursorrules` / `CLAUDE.md` / `AGENTS.md` / `DESIGN.md` preferences into `.crossea/project-profile.json`.
- **Single Billing Authority & 10-Locale Status Bar**: Aligned with Crossea Hub's Single Billing Authority (`billingOwner` / `billingOperationId` zero double-billing) and fully localized `formatStatusBarState` across all 10 supported languages.
- **Synchronized v1.4.0 Distribution**: Bumped Crossea Hub (`IDE_ON_SERVER_VERSION`), VS Code Extension (`crossea.crossea-ide-on`), Open VSX package, Official Antigravity Plugin, and Official MCP Registry (`info.crossea/ide-on`) to `v1.4.0`.

## 1.3.12 - 2026-12-24
- **External Google & GitHub OAuth General Availability**: Opened Google Auth Platform to External / In-Production and registered `hub.crossea.info` GitHub OAuth Redirect URIs so any external user can sign in and provision an isolated Free tenant immediately via Google or GitHub.
- **Seamless MCP OAuth 2.1 Login Gate (`GET /v1/oauth/authorize`)**: Unauthenticated browser sessions opening MCP OAuth 2.1 authorization now receive a strict-CSP Google / GitHub sign-in page that returns directly to the approval flow (instead of returning raw 401 JSON), while preserving fail-closed 401/400 enforcement for JSON APIs and untrusted redirect URIs.
- **Google Connector Lifetime Cap Monitoring, Client Separation & Restricted Scope Minimization**: Added Zero-PII lifetime unique-user cap counting and idempotent threshold alerts (`connector.oauth_cap_alert` at 50/80/90/95/100 users), dedicated `GOOGLE_CONNECTOR_OAUTH_CLIENT_ID` support, and opt-in isolation for restricted Gmail scopes (`include_restricted=true`).
- **Synchronized v1.3.12 Distribution**: Bumped Crossea Hub, VS Code Extension (`crossea.crossea-ide-on`), Open VSX package, Official Antigravity Plugin, and Official MCP Registry (`info.crossea/ide-on`) to `v1.3.12`.

## 1.3.11 - 2026-12-22
- **Control Panel & Distribution Sync (`v1.3.11`)**: Hardened RFC 7591 DCR callbacks, added `glama.json` verification metadata, improved `/ide-on/ide-auth` browser handoff, and synced Control Panel UX across VS Code, Antigravity, and Official MCP Registry.

## 1.3.0 - 2026-12-21
- **All 15 Multi-Tenant Products Live**: Full multi-tenant SaaS rollout across Plan / Create / Ship / Protect / Grow including **Crossea Team** (`ctm_*`, 25 collaboration tools), **Crossea Growth**, **Crossea Visual**, **Crossea Motion**, **Crossea Tube**, **Crossea Translate**, **Crossea Editor**, **Crossea CMS**, **Crossea PM**, **Crossea Mind**, **Crossea Project**, **Crossea Ops & Shield**, **Crossea DB**, and **Crossea FTP**.
- **Crossea-Base 3-Layer Foundation**: Runtime signed ETag manifest (`/api/v1/base/manifest`), role-based AI model resolution (`resolveModel`), Gemini 4 guardrails, 7-state hybrid billing (`metered_active` / `metered_alert_80`), and automated cross-suite Drift Gate.
- **42 Genre-Tabbed Custom Slash Commands (10 Languages)**: Added `/crossea-team`, `/crossea-visual`, `/crossea-cms`, and `/crossea-editor` with full 10-language `///` and `***` annotations synced across VS Code, Antigravity MCP App, and Crossea Hub.
- **Antigravity Plugin & Universal IDE Bundle**: Added official Antigravity plugin distribution (`antigravity-plugin/`) alongside VSIX (VS Code Marketplace / Open VSX) and Official MCP Registry (`info.crossea/ide-on` v1.3.0).

## 1.2.982
- **Crossea DB v1.2.982 Seamless Integration (`src/trainingSessionCoach.js`, `src/sidebar.js`, `src/extension.js`, `src/commandsCatalog.js`)**:
  - Added `generateDbTrainingPack()` & `crosseaIdeOn.generateDbTrainingPack` command (plus sidebar button `#generate-db-training-btn`, works even when OFF) converting Crossea DB Wiremap (4-layer + domain-grouped ER), Schema Drift reports, Security Rules & Performance/Cost Audits, and SQL Migration Diff + Auto-Rollback SQL into a **Zero-PII HTML textbook** and **Collision-Free Motion DSL v2.0 JSON**.
  - Updated `/crossea-db` slash command annotations to cover the full v1.2.982 workflow (`map / drift / audit / migrate / seed / doctor / rules`) across PostgreSQL, MySQL, SQLite, Supabase, Cloud SQL, Firestore, and RTDB.

## 1.2.981
- **7 Selectable Focus Lenses, Ideation-to-Plan Coach, Multi-File Session Report & Accordion Curtain Sidebar UI**.

## 1.2.97
- **Deep Training Mode Curriculum (`src/trainingCurriculum.js`, `src/trainingGenerator.js`, `src/officeExporter.js`)**:
  - **Program Theory & Practice (`programTheory`)**: Explains WHY the program works across 4 engineering pillars (Input->Contract->Transform->Output, Runtime Execution Model, Modularity/Coupling, Failure Boundaries) tailored to `beginner`, `student`, and `new_hire`.
  - **Why-This-Function 4-Axis Deep Dives (`functionDeepDives`)**: Analyzes every extracted function/class/route and key API with Why Used (Theory), How It Works, Practice & Pitfalls, and Alternatives & Trade-offs.
  - **Full 6-Phase Software Engineering Lifecycle Playbook (`lifecyclePlaybook`)**: Interactive 6-phase tabs (auto-expanded in print/PDF) covering Ideation->Planning, PM Decomposition & Governance, Engineering Execution under PM Direction, Pre-Release QA & Release Gates, Security-by-Design & Defense-in-Depth, and Release/Observability—connected directly to the analyzed source file.
  - **5-Question Comprehension Self-Check & Multi-Format Export Propagation**: Expanded quiz to 5 questions (code, function theory, PM/QA/security) and wired Theory & Practice + 6-Phase Lifecycle directly into `.docx`, `.pptx`, `.pdf`, 16:9 HTML Slides, and Google Docs/Slides/Sheets exports.

## 1.2.96
- **Token-Proportional Metering Transparency (`src/core.js`, `src/sidebar.js`, `src/i18n.js`)**:
  - Updated `normalizeRecentActivity()` in `src/core.js` to preserve sanitized non-negative integer `tokens` on every activity ledger item.
  - Added `formatCompactTokens()` (`850` -> `850 tok`, `9420` -> `9.4k tok`) and updated the Left Sidebar Recent 5 Activity ledger to display token counts alongside credit debits (e.g. `-3 cr (9.4k tok)` when `tokens > 0`, keeping `+500 cr` for coupon credits and `0 cr` for pure settings).
  - Added a localized 1-line **Token-Proportional Metering Policy Note** (`creditPolicyNote`) inside the Credit Balance card across all 10 supported languages (`ja`, `en`, `zh-Hans`, `zh-Hant`, `ko`, `fr`, `de`, `pt-BR`, `pt-PT`, `es`).
- **Updated Command Credit Hints (`src/commandsCatalog.js`, `src/sidebar.js`, `src/extension.js`)**: Aligned all 36 slash commands with Hub's v1.2.96 credit policy (`creditsHint` badges in both the Left Sidebar and QuickPick palette: only `/crossea-panel`, `/crossea-preset`, `/crossea-billing`, `/crossea-redeem`, and `/crossea-coupon` are `0 cr`; metered commands accurately show `1 cr〜`, `1-2 cr〜`, or `1-5 cr〜`).

## 1.2.95
- **Multi-Format Training & Fast Office/Google Workspace Export (`src/officeExporter.js`)**: Added a zero-dependency Office & Document exporter generating valid OOXML **Word (`.docx`)** and 16:9 **PowerPoint (`.pptx`)** ZIP buffers in <15ms, self-contained 16:9 **HTML Slides (`.slides.html`)** with keyboard navigation & `@media print` PDF layout, valid **PDF 1.4 (`.pdf`)** binary buffers, local `crossea-tube` / `ffmpeg` **MP4** export (with clean browser SVG→Canvas→MediaRecorder HTML fallback), and instant **Google Docs / Google Slides / Google Sheets** cloud conversion via `POST /api/v1/ide-on/export/office`.
- **Training Mode (`src/trainingGenerator.js`)**: Added a zero-dependency offline Training Pack engine generating BOTH a self-contained **Code Explanation HTML Document** (`.crossea-training/<slug>.training.html` — Warm Paper `#FAF9F6` + Deep Sea Teal `#1E4D5C`, strict CSP, 100% HTML-escaped, localized across all 10 languages, featuring a **Multi-Format Export Bar** with 16:9 Slide Mode, Print/Save PDF, SVG→Canvas→MediaRecorder WebM/MP4 Video Recorder, `/crossea-export` snippet copy, an embedded **Live Collision-Free Crossea Motion SVG Player**, line-numbered annotated code walkthrough, terminology glossary, and 3-question interactive quiz) AND a valid **Crossea Motion DSL v2.0 Video JSON** (`.crossea-training/<slug>.motion.json`) for JS/TS/TSX, Python, Dart/Flutter, Swift, Kotlin, C#/C++, HTML/CSS, Go, and Rust.
- **Left Sidebar Training Mode Card + 1-Click Export Picker + Live Preview Panel**: Added a dedicated **Training Mode** card right under Always-ON/OFF in the Left Sidebar with ON/OFF toggle switch, 3-level Audience Selector (`beginner` / `student` / `new_hire` localized across 10 languages), a 1-click **"Generate HTML + Motion JSON"** button, and 5 compact 1-click export buttons (**`Slides`**, **`Word (.docx)`**, **`PDF`**, **`MP4 Video`**, **`Google Docs`**), plus `crosseaIdeOn.exportTrainingFormat` and `crosseaIdeOn.exportGoogleDoc` commands.
- **Bidirectional Cloud Sync & 36 Custom Slash Commands (`/crossea-training`, `/crossea-export`)**: Extended `fetchBillingOverview` and `updateCloudProfile` to sync `trainingMode` and `trainingLevel` bidirectionally with Crossea Hub, and added `/crossea-training` (#35) and `/crossea-export` (#36) to the `core` genre in `src/commandsCatalog.js` (36 total slash commands across 8 genres with 10-language `///` and `***` annotations).

## 1.2.91
- **34 Custom Slash Commands across 8 Genres (`src/commandsCatalog.js`)**: Added a Genre-Tabbed Custom Commands palette (`core`, `plan`, `web`, `mobile`, `native`, `security`, `ship`, `grow` — 33 user-facing + 1 admin `/crossea-coupon`) inside the Left Sidebar plus the VS Code QuickPick command `crosseaIdeOn.openCommandPalette` (`Crossea IDE-ON: Open 34 Custom Slash Commands`).
- **PC/OS Primary Language Auto-Detection for `///` & `***` Annotations (`detectSystemLocale`)**: Automatically detects the user's PC/OS primary language (`Intl.DateTimeFormat().resolvedOptions().locale` -> `LC_ALL` / `LC_MESSAGES` / `LANG` -> `vscode.env.language` -> `en`) across all 10 supported locales (`ja`, `en`, `zh-Hans`, `zh-Hant`, `ko`, `fr`, `de`, `pt-BR`, `pt-PT`, `es`), displaying an explicit **"Annotation Language (///, ***)"** badge and copying clean 2-line `/// <description>\n<command> *** <instruction> ***` templates on 1 click.
- **In-Sidebar Coupon Code Redemption (`POST /api/v1/ide-on/coupons/redeem`)**: Added a coupon input (`WELCOME500`) + Apply button with inline feedback inside the Credit Balance card, backed by `redeemCoupon()` with strict code/origin/API-key validation, plus the `crosseaIdeOn.redeemCoupon` command and automatic live balance & activity ledger refresh on redemption.

## 1.2.9
- **Bidirectional Cloud Sync + 1-Click Preset Switcher**: Added 1-click preset switching (`balanced`, `web_craft`, `mobile_app`, `native_game`, `ai_gemini4`) and `PUT /api/v1/ide-on/profile` bidirectional sync with Crossea Hub for both `alwaysOn` and `preset`, plus pulling synced profile and recent activity on balance refresh.
- **Zero-Config Workspace Project Auto-Detector (`src/projectDetector.js`)**: Automatically detects Flutter, React Native / Expo, Android (Kotlin / Compose), iOS (Swift / SwiftUI), C++ / C# / Game, and Web / SaaS workspaces and displays a **"Detected Project"** banner with a 1-click **"Apply Recommended Mode"** button.
- **Built-In Quick Actions in Sidebar**: Added 5 one-click localized Quick Action buttons (`Security & CVE Audit`, `UI & Mobile UX Audit`, `Pre-Release QA`, `Spec & WBS Design`, `New Mobile App Scaffold`) across all 10 supported languages (`ja`, `en`, `zh-Hans`, `zh-Hant`, `ko`, `fr`, `de`, `pt-BR`, `pt-PT`, `es`) that copy the `/crossea` prompt and attempt to open IDE chat gracefully.
- **1-Click Browser Sign-In via URI Handler**: Added cryptographic `state` nonce validation (10-minute TTL, one-time use) and `registerUriHandler` support for `<scheme>://crossea.crossea-ide-on/auth`, storing verified `tdc_live_*` keys directly in the OS keychain (`SecretStorage`) while retaining manual API key entry as a secondary option.
- **Editor Diagnostics + Right-Click Context Menu + Lightbulb Quick Fixes (`src/diagnostics.js`)**: Added <5ms offline static analysis (hardcoded API keys/tokens, Mobile OWASP MASVS cleartext traffic / ATS / WebView bridge / insecure storage / Flutter `SafeArea`, unsafe C++/C# `strcpy`/`sprintf`/`BinaryFormatter`, and Web XSS `dangerouslySetInnerHTML`/`innerHTML`), optional best-effort server quick-audit merging (4s timeout), editor right-click `Audit Active File` context menu, and lightbulb Quick Fixes.
- **Recent 5 Activity & Credit Ledger**: Added a compact recent-runs ledger in the sidebar showing the latest 5 tool executions, credit usage, status, and timestamps.

## 1.2.1
- Added Left Activity Bar sidebar icon & interactive Control Panel (`Crossea IDE-ON`) with Always-ON / OFF toggle switch (`crosseaIdeOn.alwaysOn`).
- Added prominent localized `/crossea` conversational-mode guidance when Always-ON is OFF.
- Added 10-language auto-translation matching the user's IDE locale (`ja`, `en`, `zh-Hans`, `zh-Hant`, `ko`, `fr`, `de`, `pt-BR`, `pt-PT`, `es`) plus manual selector.
- Added live Credit Balance & Plan display, 1-click Credit Top-Up / Pricing buttons, and Command Table link (`https://www.crossea.info/site/ide-on#commands`).

## 1.2.0

- Added **Crossea Native & Game Systems** support across **.NET / C#**, **ISO C++17/20/23**, **Unity C#**, **Unreal Engine C++**, and **High-Performance / Embedded RTOS C++**.
- Added progressive **`native_systems`** IDE-ON module (`0 extra context tokens` for Web developers until loaded via `ide_load_modules`):
  - `cop_search_native_reference` & `cop_fetch_official_doc` (strict official allowlist + SSRF IP-pinning + Google SAIF prompt-injection sanitization + TTL cache).
  - `cop_audit_native_code` (Zero-Data-Retention static analysis for C++/Embedded, .NET/EF Core/WPF/WinUI, Unity `Update()` GC & `PlayerPrefs`, Unreal `UPROPERTY` GC & Server RPC `WithValidation`).
  - `cop_audit_dependencies_cve` extended for `.csproj` / `Directory.Packages.props` / `packages.lock.json` (`NuGet`), `vcpkg.json`, `conanfile.txt` / `conan.lock`, and unpinned `CMakeLists.txt` `FetchContent`.
  - `cop_generate_native_ci_workflow` (.NET Roslyn Analyzers, CMake + `clang-tidy` + ASan/UBSan, Unity, Unreal CI templates).
- Added 4 domain-specific `targetProfile` design blueprints & PM QA gates (`dotnet-enterprise`, `unity-csharp`, `unreal-cpp`, `cpp-perf-embedded`) in `crossea-workspace`.
- Added 4th Standard Course **`native_systems_release`** to `ide_run_standard_course`.
- Updated Official MCP Registry manifest (`info.crossea/ide-on`) to `v1.2.0`.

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
