---
name: crossea-ide-on
description: Unified Streamable HTTP + OAuth 2.1 MCP gateway for the full post-code lifecycle (30s pre-release security/OWASP/MASVS/CVE/UI audits, HITL DB/FTP releases with rollback, code-to-docs/slides/Chirp 3 HD video export, GA4/GSC/Stripe growth, and 34 verified API references) with Progressive Tool Loading (83-95% context savings).
---

# Crossea IDE-ON (Unified MCP Gateway)

Use this skill when auditing AI-built / vibe-coded apps before release, executing HITL-guarded DB/FTP deploys, generating walkthrough docs/slides/videos from code, or running GA4/Search Console/Stripe growth diagnostics via `https://hub.crossea.info/v1/ide-on/mcp`.

## 1. Progressive Tool Loading (Always Start Lean)
- Always start with `ide_search_tools` (0 credits) to discover the exact domain tool needed across Plan, Create, Ship, Protect, and Grow (181 tools total), then invoke via `ide_call_tool` or enable only the required module via `ide_load_modules`.
- Keep unused modules disabled to save 83-95% of LLM tool-schema context tokens.

## 2. Core Workflows
1. **Pre-Release Audit (`cop_*`)**: Catch leaked secrets, OWASP/Mobile MASVS flaws, Firestore/SQL rule issues, OSV CVEs, Anti-AI-Slop UI, WCAG gaps, and SEO/AIO/LLMO issues.
2. **Safe Release (`cdb_*`, `cft_*`)**: Inspect DB wiremaps/drift/rules and run SHA-256 diffed FTP/FTPS/SFTP deploys with automatic backups and 1-click rollback.
3. **Handoff Docs & Training (`ide_generate_training_pack`, `ide_export_office_document`)**: Generate walkthrough HTML, Motion explainer videos, `.pptx`, `.docx`, PDF, and Google Docs from source code.
4. **Post-Launch Growth (`cgr_*`)**: Run `cgr_get_funnel_snapshot` / `cgr_get_executive_roi` (0 credits) to connect GA4, Search Console, YouTube, and Stripe metrics to IDE tasks.
5. **All-8-Domain Reference Hub (`ide_search_references`, `ide_get_target_build_blueprint`)**: Summary/index search across all 8 domains (`server-infra`, `security-standards`, `commerce-stores`, `legal-compliance`, `engines-frameworks`, `product-ux-growth`, `creative-3d-apis`, `google-official-apis`) is always **0 credits**; pull full detailed markdown manuals (`manualId` / `includeManual: true`) on demand for a **fixed 1 credit** via authenticated MCP.

## 3. Security & Guardrails
- **Zero Data Retention**: Audited source code is analyzed in memory only and never persisted.
- **Zero Secrets**: Never pass raw `.env` secrets, API keys, or unmasked PII into tool arguments.
- **Human-in-the-Loop (HITL)**: Require explicit human confirmation before destructive DB/FTP mutations, production deployments, PR merges, or external publications.
