---
name: crossea-ide-on
description: Operate the Crossea Suite (15 products across Plan/Create/Ship/Protect/Grow) via Crossea IDE-ON MCP (`hub.crossea.info`) for Google API-First builds, security/UI audits, HITL releases, Team collab, Reference Hub, and Training Mode.
---

# Crossea IDE-ON v1.6.11 (Antigravity Plugin)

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
- **All-8-Domain Reference Auto-Routing**: Before writing Server/Infra (`server-infra`), Security/Auth (`security-standards`), Stripe/Store (`commerce-stores`), Legal/OSS (`legal-compliance`), LINE/Instagram/BYOK LLM/12-Engine (`engines-frameworks`), UI/Slack/Notion (`product-ux-growth`), Adobe/Blender (`creative-3d-apis`), or Google (`google-official-apis`) code, query `ide_search_references(domain=..., query=...)` (**0 cr**) first and pull full markdown manuals via `manualId` (**fixed 1 cr**) only when detailed endpoints/tables are required.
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
- **Single Billing Authority & Two-Tier Delivery (`detailLevel`)**: Propagate `billingOwner` and idempotent `billingOperationId` across Hub and child tools to prevent duplicate credit charges. Start with `detailLevel="summary"` (**0 cr**) on Reference Hub, Team AI, Editor, Tube, Growth, PM, Blueprint/Freshness, and `cop_audit_*` pre-checks, and switch to `detailLevel="full"` (**fixed 1 cr** for detailed reports/manuals; standard credits for full `cop_audit_*`) when full reports, patches, or migration guides are required.
- **Training Mode P0–P2 Suite (ZDR)**: `ide_toggle_training_mode` (0 cr), `ide_generate_training_pack` (supports `aiEnrich: true` Gemini 4 hybrid enrichment), `ide_coach_ideation_to_plan`, `ide_compile_session_training_report`, `ide_generate_db_training_pack`, `ide_generate_diff_training_pack` (Git Diff Learning Mode), `ide_generate_onboarding_guide` (Project-Wide Onboarding Textbook), `ide_generate_training_narration` (Google Cloud TTS Chirp 3: HD), and `ide_export_office_document` (10 formats, honest auto-refund on unrendered MP4).
- **Crossea-Base SSOT**: Prefer Hub's signed runtime manifest (`GET https://hub.crossea.info/api/v1/base/manifest`) and role-based AI model resolution over hardcoded legacy model IDs.
