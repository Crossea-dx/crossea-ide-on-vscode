---
name: anti-slop-ui-design
description: Design, build, and audit production UI/UX without AI slop using Crossea Hub's Design Systems SSOT (`ide_search_references`, `cop_audit_*`) and Chrome DevTools verification. UI/frontend tasks only.
---

# Anti-Slop UI Design (Thin Client — Hub SSOT Grounded)

> **Server-Grounded Delivery**: The full Official Design Systems directory, Anti-Slop banned-pattern matrix, motion engineering rubric, and Japanese typography rules are maintained centrally on **Crossea Hub** (`https://hub.crossea.info/v1/ide-on/mcp`) so every project uses the live, up-to-date SSOT.

## Activation Boundary
- Activate **only** when the primary deliverable is a visible UI, frontend layout, design system specification, or UI/UX audit.
- Never override product requirements, WCAG 2.2 AA accessibility, security/HITL guardrails, localization, or an existing repository's established design system.
- When asked for an audit/review only, report structured findings (`PASS / REVISE / ESCALATE`) without modifying files. Never fabricate metrics or claims (`【要確認】`).

## Mandatory Hub-Backed Workflow
1. **Fetch Live Design System & Anti-Slop SSOT (Required before writing UI code)**:
   - Call `ide_search_references(domain="product-ux-growth", manualId="ui-design-systems-anti-slop")` (**1 cr**, authenticated MCP) to load the authoritative design system directory, 3-axis Expression Register rules (`R1`–`R4`), banned AI slop tells, and Design Engineering motion rules.
   - For quick topic discovery first, `ide_search_references(domain="product-ux-growth", query=...)` is available (Free tier: up to 5 free 0-cr summaries/month, 1 cr thereafter; Paid plans: unlimited 0-cr summaries).
2. **Pre-Build Gate (`DESIGN.md`) & Asset Boundary**:
   - Declare 1 Primary official design system, 1 non-mixed spacing scale (`4px` or `8px`), and the Expression Register (`R1`–`R4`) grounded in the fetched Hub manual (compatible with Google Labs `stitch-skills` `DESIGN.md` workflow) before generating HTML/CSS/TSX.
   - Restrict expressive animation/WebGL libraries (`react-bits`, `magicui`, `morphicons`, `threeui`, `scroll-craft`) to `R2`–`R3` brand/LP surfaces — never mix them into `R1` operational dashboards. Treat `FigmaToCode` and prototype generators (`open-design`, `superdesign`) strictly as draft inputs that must pass `DESIGN.md` token normalization and audit before production.
3. **Deterministic Hub Audit & Live Chrome DevTools QA**:
   - Run `cop_audit_web_site` and `cop_audit_ux_ergonomics` (`detailLevel="full"` for file/line findings, patches, and SARIF; `detailLevel="summary"` for quick pre-check under plan fair-use limits).
   - Run **Chrome DevTools MCP** (`chrome-devtools` / `a11y-debugging` / `debug-optimize-lcp`) across desktop (`1440px`) and mobile (`430px` / `360px`) viewports to verify zero horizontal overflow (`scrollWidth <= clientWidth`), WCAG 2.2 AA contrast/tap targets/focus visibility, healthy LCP, and zero console or 4xx/5xx network errors, then report `PASS / REVISE / ESCALATE`.

## Reference Pointers
- [references/anti-slop-checklist.md](references/anti-slop-checklist.md) — Hub MCP retrieval pointer (`manualId="ui-design-systems-anti-slop"` + `cop_audit_web_site`)
- [references/design-systems-directory.md](references/design-systems-directory.md) — Hub MCP retrieval pointer (Official Design Systems SSOT)
- [references/prompt-templates.md](references/prompt-templates.md) — Hub MCP retrieval pointer (Spec & Audit workflow templates)
