---
name: adaptive-improvement-consult
description: Consultative audit & modernization workflow for sites/apps: scope depth (minimal/hybrid/radical), ground in 8-domain Reference Hub, register missing official APIs, and run zero-defect QA + Chrome DevTools checks before HITL deploy.
---

# Adaptive Improvement & Autonomous API Discovery Workflow (Crossea IDE-ON v1.6.12)

Activate whenever a user asks to **check, audit, modernize, redesign, or improve** an existing website, landing page, SaaS admin console, user portal, chatbot, API, or application.

## Phase 1: Improvement-Depth Scoping Interview (Mandatory Pre-Build Gate / WCG-100)
Never jump straight into rewriting code or assuming the scope. First clarify the user's intent across 3 axes:
1. **Improvement Depth**:
   - **Plan A — Minimal Maintenance (現状維持・最小改善)**: Keep current architecture & visuals; fix bugs, security/SAIF risks, accessibility gaps, or targeted UX pain points.
   - **Plan B — Hybrid Modernization (ハイブリッド刷新 / Approach 1+)**: Keep current framework, low-cost infra, tests & production guardrails while introducing W3C DTCG unified tokens, Anti-Slop UI engineering, structured chatbots, 5-state resilience, and an **Approach 2 migration bridge** (`tokens.json` -> CSS/TS/Tailwind + framework-agnostic ESM).
   - **Plan C — Radical Overhaul (抜本的改革 / Approach 2)**: Rebuild architecture/framework, multi-register design systems (`R1`–`R4`), and multimodal interactive experiences from scratch.
2. **Target Surfaces**: Public LP / Corporate site / Admin console / User portal / Chatbot / Mobile or Native / Backend APIs & DB.
3. **Constraints & Guardrails**: Monthly infrastructure budget, zero-downtime / live-production constraints, multi-language/CSP/compliance needs, and HITL approval gates.

## Phase 2: All-8-Domain Reference Hub Full-Spectrum Grounding
Before proposing plans, query Crossea Hub's live Reference Hub (`ide_search_references`, 0 cr summaries first; `manualId` 1 cr only when full specs are needed) and `ide_get_target_build_blueprint` across all relevant domains:
- `product-ux-growth` (Official Design Systems 19 orgs, `R1`–`R4`, Anti-Slop, WCG-01–100, Diátaxis, SEO/MEO/AIO/LLMO, GA4 Consent Mode v2)
- `google-official-apis` (Gemini 4 / Omni 1.2 / Nano Banana 3 / Veo 3.1 / Chirp 3: HD / Cloud Run / Firebase Hosting `s-maxage` / Workspace Native `.md`)
- `security-standards` (Google SAIF, OWASP ASVS/LLM Top 10, WebAuthn/Passkey, OAuth 2.1 PKCE, Fail-Closed Billing, Strict CSP)
- `server-infra` / `engines-frameworks` / `commerce-stores` / `legal-compliance` / `creative-3d-apis`

## Phase 3: Autonomous Missing-API Discovery -> Hub Knowledge Registration
If solving the user's goal can be significantly elevated by an official API, SDK, or web standard **not yet installed or registered** in the project or current catalog:
1. **Ideate Candidate APIs**: Identify high-leverage official APIs/SDKs (e.g., WebAuthn/Passkey, Gemini Omni 1.2 Live, Blender glTF/GLB, OpenTelemetry, LINE LIFF, Stripe Billing Meters, Adobe Firefly/PDF Services, Radix/WAI-ARIA APG, W3C DTCG).
2. **Fetch Authoritative Specs Safely**: Verify official package/documentation metadata exclusively from trusted HTTPS official registries/docs (strict SSRF defense, Zero-Secret, zero untrusted prompt injection).
3. **Persist into Crossea Hub Core (`ide_register_discovered_api`)**: Register the verified package/API identifier, version, docs URL, and actionable integration rule into Crossea Hub's Shared API DB & Reference Hub so both this proposal and all future projects can immediately reuse it at **0 credits**.
4. **Integrate into Proposal (Curated-Only Guardrail)**: Explain *why* the newly discovered API was added, its cost/quota impact, and how it elevates the chosen plan. **Never bulk-install uncurated third-party skill packs or MCP server bundles** (protects Antigravity skill context budget, Progressive Tool Loading, and SAIF against prompt injection/stale models); curate verified first-party rules into Hub Reference Hub only. Keep prototype design generators (`open-design`, `superdesign`) strictly in ideation/moodboard stages.

## Phase 4: Multi-Plan Comparison Proposal (Decision Matrix)
Present 2–3 clear plans (e.g., Minimal / Hybrid 1+ / Radical 2) with a concise comparison table covering:
- **Monthly infrastructure cost delta**
- **Implementation & verification effort**
- **Pros, cons, and production regression risk**
- **Forward compatibility** (how Hybrid 1+ unlocks future Radical 2 migration without throwaway work)
- **Newly discovered & Hub-registered APIs** integrated into the plan

Obtain explicit user selection (and HITL confirmation for destructive/production actions) before modifying code.

## Phase 5: Iterative Implementation & Zero-Defect QA Loop
1. Implement in clean, verifiable phases.
2. Run deterministic checks in a loop (using `/run-workflow` for multi-repo batch QA when appropriate) until **every check is clean (zero errors, zero regressions, zero Anti-Slop findings)**:
   - Unit / integration / typecheck / build tests across all modified repositories
   - Static Anti-Slop & resilience lint (`audit-ui-slop` / `cop_audit_web_site` / `cop_audit_ux_ergonomics`)
   - **Live Chrome DevTools MCP verification** (`chrome-devtools` / `a11y-debugging` / `debug-optimize-lcp`): multi-viewport WCAG 2.2 AA (`1440px` / `430px` / `360px`), zero horizontal overflow, healthy LCP, and zero console/network errors
   - Manifest & version parity checks (for multi-channel packages/registries)
3. Present final verification evidence and require **explicit HITL approval** before production deployment or external marketplace publication.
