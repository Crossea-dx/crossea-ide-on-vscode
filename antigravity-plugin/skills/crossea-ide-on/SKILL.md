---
name: crossea-ide-on
description: Operate the complete Crossea Suite (15 multi-tenant products across Plan, Create, Ship, Protect, and Grow) through the Crossea IDE-ON v1.3.12 Unified MCP Gateway (`https://hub.crossea.info/v1/ide-on/mcp`), including Google API-First engineering, Crossea Team collaboration, Crossea-Base runtime model/API manifest, Google/Adobe/Blender Reference Hub, Shared Credit Group admin, 42 localized slash commands, and Training Mode.
---

# Crossea IDE-ON v1.3.12 (Antigravity Plugin)

Use this skill whenever the user invokes `/crossea*` commands or asks to plan, build, collaborate, audit, translate, design, ship, or grow software using the **Crossea Suite**.

## 1. Progressive Tool Loading (Always Start Lean)
- The `crossea-ide-on` MCP server uses **Progressive Tool Loading** to keep token usage minimal.
- Use `ide_open_control_panel` to display the interactive MCP App Control Panel (toggle modules ON/OFF, inspect credit balance, redeem coupons, browse all 42 slash commands across 8 genres in the user's PC language, and configure Training Mode).
- Use `ide_search_tools` to discover domain tools across the 5 workflows and `ide_load_modules` (or `ide_call_tool`) to invoke them.

## 2. Google API First Policy & Reference Hub (0 Credits)
- Prioritize official **Google Cloud, Gemini, Firebase, and Google Workspace APIs** across site building, video/audio narration (**Google Cloud TTS Chirp 3: HD** + GCS/CDN cache instead of robotic browser `speechSynthesis`), AI generation (`@google/genai` / `google-genai` + Gemini 4 `thinking_level`), hosting (`Cloud Run` + `Firebase Hosting` `s-maxage`), storage (`Cloud Storage` V4 signed URLs / `Firestore` default-deny rules), translation/vision, Workspace (`drive.file` / `.currentonly` minimal scopes), and analytics/growth (`GA4 Consent Mode v2`, `Search Console`, `GBP`, `YouTube Data v3`).
- Query `ide_search_references` (`domain: "google-official-apis"`, 0 credits) and `crossea-hub/docs/references/google-apis-official-reference-manual.md` before designing or refactoring integrations, and promote verified findings into self-evolution rules via HITL review.

## 3. Five Workflows & 15 Multi-Tenant Products
1. **Plan**: Crossea Mind (`cmi_*`), Crossea Project (`cpj_*`), Crossea PM (`cpm_*`), Crossea Team (`ctm_*` — 7-role RBAC, presence soft-locks, path leases, 3-way merge, Zero-Secret IDE chat, Google Drive/Chat sync, cross-project links).
2. **Create**: Crossea Visual (`cvi_*`), Crossea Motion (`cmo_*`), Crossea Translate (`ctr_*`), Crossea Editor (`ced_*`).
3. **Ship**: Crossea DB (`cdb_*`), Crossea FTP (`cft_*`).
4. **Protect**: Crossea Ops & Shield (`cop_*` — Web/UI/UX Ergonomics, SEO/AIO/LLMO, SAIF, OSV CVE, Virtual Patching, Ransomware Triage, WORM Backup, Mobile OWASP MASVS, C++/C# Native & Game QA).
5. **Grow**: Crossea CMS (`ccm_*`), Crossea Tube (`ctb_*`), Crossea Growth (`cgr_*`).

## 4. Core Guardrails
- **Zero-Secret & Zero-Data-Retention**: Never pass raw API keys, `.env` secrets, or unmasked PII into tool payloads.
- **Human-in-the-Loop (HITL)**: Never auto-deploy production infrastructure, auto-merge remediation PRs, or publish live YouTube/social posts without explicit human approval.
- **Crossea-Base SSOT**: Prefer Hub's signed runtime manifest (`GET https://hub.crossea.info/api/v1/base/manifest`) and role-based AI model resolution over hardcoded legacy model IDs.
