---
name: crossea-ide-on
description: Operate the Crossea Suite (15 products across Plan/Create/Ship/Protect/Grow) via Crossea IDE-ON MCP (`hub.crossea.info`) for Google API-First builds, security/UI audits, HITL releases, Team collab, Reference Hub, and Training Mode.
---

# Crossea IDE-ON v1.6.15 (Antigravity Plugin)

Use this skill whenever the user invokes `/crossea*` commands or asks to plan, build, collaborate, audit, translate, design, ship, or grow software using the **Crossea Suite**.

## 1. Progressive Tool Loading (Always Start Lean)
- The `crossea-ide-on` MCP server uses **Progressive Tool Loading** to keep token usage minimal.
- Use `ide_open_control_panel` to display the interactive MCP App Control Panel (toggle modules ON/OFF, inspect credit balance, redeem coupons, browse all 42 slash commands across 8 genres in the user's PC language, and configure Training Mode).
- Use `ide_search_tools` to discover domain tools across the 5 workflows and `ide_load_modules` (or `ide_call_tool`) to invoke them.

## 2. Google API First Policy, Reference Hub & Target-Project Auto-Application (0 Credits)
- Prioritize official **Google Cloud, Gemini, Firebase, and Google Workspace APIs** across site building, video/audio narration (**Google Cloud TTS Chirp 3: HD** + GCS/CDN cache instead of robotic browser `speechSynthesis`), AI generation (`@google/genai` / `google-genai` + Gemini 4 `thinking_level`), hosting (`Cloud Run` + `Firebase Hosting` `s-maxage`), storage (`Cloud Storage` V4 signed URLs / `Firestore` default-deny rules), translation/vision, Workspace (`drive.file` / `.currentonly` minimal scopes), and analytics/growth (`GA4 Consent Mode v2`, `Search Console`, `GBP`, `YouTube Data v3`).
- **Target-Project Reference & Latest TIPS Auto-Application**: Whenever building or updating software/tools in a user's target project, call `ide_get_target_build_blueprint` (or `ide_search_references` / `cid_google_freshness_brief`, 0 credits) **before** generating AI, Cloud, Media, or Workspace code.
- Persist `.crossea/build-standards.md` in the target project when scaffolding new projects (via `crossea.applyBuildStandards` or `/apply-build-standards`) and enforce live Google SDKs (`@google/genai` / `google-genai`), canonical Gemini 4 / Gemma 4 models (zero deprecated `gemini-4-argon` / `gemini-1.5-*`), Gemini API File Slicing (`#32`) for large PDFs/Office/media, Native `.md` Google Docs sync (`#5`), Nano Banana 3 (`#61`), Gemini Omni 1.2 (`#9`/`#56`), SynthID provenance (`#63`/`#64`), and target-project HITL/Zero-Secret guardrails.
- **Official Design Systems & Anti-Slop UI Engineering**: Whenever building or auditing UI, landing pages, or dashboards, load the bundled `anti-slop-ui-design` skill and query `ide_search_references` (`domain: "product-ux-growth"`, 0 cr summary / 1 cr `manualId: "ui-design-systems-anti-slop"`).
- **Adaptive Improvement Consulting & Autonomous API Discovery (`adaptive-improvement-consult`)**: When asked to inspect or improve an existing site/app, interview improvement depth (minimal / hybrid 1+ with Approach 2 bridge / radical 2), ground multi-plan cost & trade-off proposals in All-8-Domain Reference Hub, autonomously discover missing official APIs and register their authoritative references into Crossea Hub via `ide_register_discovered_api`, and iterate QA until zero defects before HITL-gated deployment.
- **All-8-Domain Reference Auto-Routing & Universal Auto-Store (All Users / All Tasks)**: Before **designing, proposing architecture, or writing code** across all 8 domains (`server-infra`, `security-standards`, `commerce-stores`, `legal-compliance`, `engines-frameworks`, `product-ux-growth`, `creative-3d-apis`, `google-official-apis`), **use ALL available IDE-ON Reference Hub files AND Antigravity/IDE official docs & skills** — **never stop at `crossea://references/index`**. Query `ide_search_references(domain=..., query=..., phase=...)` (**0 cr**) to read structured SQLite `sectionCards` (`sectionId`, `mustRules`, `antiPatterns`, `checklist`), pull full section/manual bodies via `sectionIds` or `manualId` (**fixed 1 cr**) when concrete specs/code blocks are required, and include a 1-line citation (`sectionId` / `manualId` / `REF-*`). Whenever ANY task requires an API, SDK, MCP server, or reference missing from Crossea Hub, autonomously fetch its official metadata/spec and store it via `ide_register_discovered_api` (0 cr, Zero-Secret) so all users benefit.
- **Interactions API, Official CLI & Curated-Skill Guardrail**: Prefer Gemini 4 Interactions API stateful mode (`store=true` + `previous_interaction_id`) and `background=true` / `continuation_token` for long decode; route Gemini 4+ CLI workflows to `agy` / `gemini-api` (keep `gemini-cli` for Enterprise Code Assist only); pair UI audits with Chrome DevTools MCP live browser verification; never bulk-install untrusted third-party skill collections (audit and curate into Hub Reference Hub to protect skill context budget and SAIF).
- Promote verified reference findings back into self-evolution rules via HITL review.

## 3. Five Workflows & 15 Multi-Tenant Products
1. **Plan**: Crossea Mind (`cmi_*`), Crossea Project (`cpj_*`), Crossea PM (`cpm_*`), Crossea Team (`ctm_*` — 7-role RBAC, presence soft-locks, path leases, 3-way merge, Zero-Secret IDE chat, Google Drive/Chat sync, cross-project links).
2. **Create**: Crossea Visual (`cvi_*`), Crossea Motion (`cmo_*`), Crossea Translate (`ctr_*`), Crossea Editor (`ced_*`).
3. **Ship**: Crossea DB (`cdb_*`), Crossea FTP (`cft_*`).
4. **Protect**: Crossea Ops & Shield (`cop_*` — Web/UI/UX Ergonomics, SEO/AIO/LLMO, SAIF, OSV CVE, Virtual Patching, Ransomware Triage, WORM Backup, Mobile OWASP MASVS, C++/C# Native & Game QA).
5. **Grow**: Crossea CMS (`ccm_*`), Crossea Tube (`ctb_*`), Crossea Growth (`cgr_*`).

## 4. Core Guardrails
- **Zero-Secret & Zero-Data-Retention**: Never pass raw API keys, `.env` secrets, or unmasked PII into tool payloads or generated target-project files.
- **Human-in-the-Loop (IDE-Native 1-Tap Approval)**: Route destructive DB/FTP operations, production deployments, PR merges, and external publications through `crossea.hitlApprovals` receipts and require explicit human approval.
- **Single Billing Authority & Two-Tier Delivery (`detailLevel` vs Reference Hub)**: Propagate `billingOwner` and idempotent `billingOperationId` across Hub and child tools to prevent duplicate credit charges. Use `detailLevel="summary"` (**0 cr**) vs `detailLevel="full"` (**fixed 1 cr**; standard credits for full `cop_audit_*`) on Team AI, Editor, Tube, Growth, PM, Blueprint/Freshness, and `cop_audit_*`. For `ide_search_references` (strict schema — do NOT pass `detailLevel`), default calls return **0 cr** structured `sectionCards`, while `sectionIds`, `manualId`, or `includeManual: true` settle fixed **1 cr** (`reference_manual_delivery`).
- **Training Mode P0–P2 Suite (ZDR)**: `ide_toggle_training_mode` (0 cr), `ide_generate_training_pack` (supports `aiEnrich: true` Gemini 4 hybrid enrichment), `ide_coach_ideation_to_plan`, `ide_compile_session_training_report`, `ide_generate_db_training_pack`, `ide_generate_diff_training_pack` (Git Diff Learning Mode), `ide_generate_onboarding_guide` (Project-Wide Onboarding Textbook), `ide_generate_training_narration` (Google Cloud TTS Chirp 3: HD), and `ide_export_office_document` (10 formats, honest auto-refund on unrendered MP4).
- **Full-File Audit Discipline (`cop_audit_*`)**: Pass the **full file** to `cop_audit_code_style_saif`, `cop_audit_gemini_code`, and other code-audit tools—never submit only a modified function excerpt and report a full-file pass. Split oversized files into overlapping chunks covering 100% of lines, or explicitly label partial scans (`Partial audit: L<start>-L<end>`).
- **Google Developer Knowledge 403 Fallback**: If `google-cloud-developer_developer-knowledge` MCP returns `403 Forbidden`, immediately ground answers in Crossea Reference Hub (`google-official-apis`), `gemini-api-docs` MCP, and `gcloud help` instead of ungrounded memory, and report the 403 auth gap to the user in 1 line.
- **Crossea-Base SSOT**: Prefer Hub's signed runtime manifest (`GET https://hub.crossea.info/api/v1/base/manifest`) and role-based AI model resolution over hardcoded legacy model IDs.

## 5. Antigravity Native Orchestration Matrix (Antigravity Only)
When running inside Google Antigravity, combine Crossea IDE-ON MCP workflows with Antigravity's native autonomous tools and user-only slash commands:

### A. Autonomous Native Tools & Built-in Skills (Agent-Invocable)
| IDE-ON Stage | Native Antigravity Capability | Recommended Pairing |
| :--- | :--- | :--- |
| **Plan** | `ask_question`, `generative_ui` | Structured scoping (`adaptive-improvement-consult` Phase 1, `cmi_*`, `cpj_*`, `cpm_*`) and interactive multi-plan decision matrices |
| **Create** | `invoke_subagent`, `run_workflow`, `image-generator` | Parallel multi-module generation, staged pipelines, and mockup prep alongside `cvi_*`, `cmo_*`, `ctr_*`, `ced_*` |
| **Ship** | `run_workflow` | Deterministic pre-release test/lint/parity validation pipelines before HITL-gated `cdb_*` / `cft_*` deploys |
| **Protect** | `browser` subagent, `invoke_subagent`, `run_workflow`, `schedule`, `automation` | Live multi-viewport (`1440px`/`430px`/`360px`) & WCAG/LCP verification for `cop_audit_*`, parallel multi-angle audits, and recurring `cop_monitor_site_health` checks |
| **Grow** | `generative_ui`, `automation` | Interactive GA4/SEO comparison views (`cgr_*`, `ctb_*`, `ccm_*`) and scheduled weekly growth/release reports |
| **Meta / Docs** | `antigravity-guide`, `agy-customizations`, `plugin` | Authoritative Antigravity live docs, rule/skill/hook customization, and plugin lifecycle while keeping skill context budget `< 100%` |

### B. User-Only Slash Commands (Recommend with Copy-Ready 1-Liner; Never Self-Execute)
- **`/plan /grill-me`**: Recommend before ambiguous, architectural, or multi-repo tasks to lock requirements 1 question at a time before coding.
- **`/goal`**: Recommend for exhaustive zero-defect QA loops or long-running multi-step goals.
- **`/boost` / `/swarm` / `/teamwork`**: Recommend for high-complexity architecture, multi-angle audits, or large parallel builds (note faster quota consumption; never call `swarm` unprompted unless the user invoked `/swarm` or an active skill explicitly mandates it).
- **`/learn`**: Recommend after resolving recurring pitfalls or complex setups (pair with `ide_manage_silent_learning` and workspace/plugin rules).
- **`/compact` / `/btw`**: Recommend `/compact` when long sessions approach context limits, and `/btw` for side questions without interrupting an active run.

### C. Bundled Antigravity Hooks, Reviewer Subagent & MCP Resources
- **MCP Resources (`list_resources` / `read_resource`)**: Inspect `crossea://references/index` (0 cr), `crossea://references/sections/<sectionId>` (0 cr structured rule card), `crossea://references/manuals/<id>/summary` (0 cr), `crossea://references/apis/<catalogId>` (0 cr), and `crossea://references/sections/<sectionId>/full` / `crossea://references/manuals/<id>` (fixed 1 cr `reference_manual_delivery`).
- **Lifecycle Hooks (`hooks.json` + `scripts/crossea-hook.cjs`)**: Automatically scans workspace manifests (`package.json`, `requirements.txt`, `mcp_config.json`) locally on `SessionStart` (0 network I/O) and applies a `force_ask` Release Gate on production deploy/publish commands.
- **Reviewer Subagent (`agents/crossea-reference-reviewer.md`)**: Delegate read-only pre-ship API/MCP checklist & security audits so the main conversation context stays clean.
- **Team Skill Budget Control (`.agents/skills.json`)**: Use `inherits` + `include_only` / `exclude` in `.agents/skills.json` to share domain skills across teams while keeping Antigravity's skill context budget `< 100%` and `.crossea/build-standards.md` under the `24,000`-byte rule cap.
