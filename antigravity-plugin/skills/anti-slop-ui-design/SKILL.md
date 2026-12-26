---
name: anti-slop-ui-design
description: Design, build, and audit production-grade UI/UX without generic AI slop by grounding every interface in official vendor design systems (Apple HIG, Google Material Design 3, Microsoft Fluent 2, IBM Carbon, Atlassian ADS, Ant Design, Digital Agency Japan DADS, SmartHR, etc.), 3-axis Expression Register planning (R1-R4), strict motion/ergonomics rules, and deterministic multi-viewport verification. Use when designing new pages, dashboards, landing pages, or auditing/polishing existing frontend UI. Do not activate for backend-only, infrastructure, or non-UI code tasks.
---

# Anti-Slop UI Design & Official Design System Grounding Skill

Build deliberate, platform-authentic interfaces grounded in official design systems rather than vague aesthetic adjectives ("make it look premium/cool").

## Activation Boundary (Non-Negotiable Safety Rules)
- Activate **only** when the primary deliverable is a visible UI, frontend layout, design system specification, or UI/UX audit.
- Treat this skill as a **visual-quality and ergonomics layer**: NEVER override product requirements, WCAG 2.2 AA accessibility, security/HITL guardrails, localization, data correctness, or an existing repository's established design system. If a conflict arises, preserve the requirement and report the tradeoff.
- When asked for an **audit/review only**, report structured findings (`PASS / REVISE / ESCALATE`) without modifying files.
- Never fabricate metrics, customer counts, testimonials, or unverified claims—mark unprovided factual content explicitly as `【要確認】`.

---

## Workflow

### Phase 0: Pre-Build Gate & 3-Axis Declaration (Before Writing UI Code)
Before writing HTML/CSS/TSX, explicitly declare the following in a concise spec block (or `DESIGN.md`):
1. **Primary Design System (1 only) + Secondary Comparisons**:
   - Pick **one** primary official design system from [references/design-systems-directory.md](references/design-systems-directory.md) (e.g., Apple HIG, Material Design 3, Fluent 2, IBM Carbon, Atlassian ADS, Ant Design, Digital Agency Japan DADS, or SmartHR).
   - Optionally pull specific rules (e.g., grid or token naming) from 1–2 secondary systems, resolving all conflicts into one consistent rule set.
2. **Single Spacing Scale**: Lock to either `4px` base or `8px` base. **Never mix scales.**
3. **3-Axis Design Plan**:
   - **Expression Register**:
     - `R1 Utility`: Dashboards, admin consoles, dev tools, docs (`type ratio 1.125–1.2`, motion `80–250ms` state changes only)
     - `R2 Composed`: B2B marketing, standard LPs, e-commerce (`type ratio 1.25–1.333`, poster first viewport: 1 anchor + 1 claim + 1 primary CTA)
     - `R3 Expressive`: Brand sites, product launches, hospitality/editorial (`type ratio 1.4–1.6`, full-bleed art direction)
     - `R4 Experimental`: Campaigns, portfolios, interactive narratives
   - **Interaction Depth (`I1–I4`)**: Define at least one task-relevant signature interaction for persuasive/marketing pages, or clean keyboard-accessible flows for operational UIs.
   - **Design Language**: State the concrete surface palette, font pairing, and visual hierarchy (avoid generic defaults).

### Phase 1: Design Tokens & Wireframe Consistency
- Define semantic tokens (surface, foreground, muted, primary accent — **1 primary accent + semantic success/warning/danger only**, border, spacing, radius, elevation) following W3C DTCG structure.
- Declare elevation **once** per surface (either a `1px` border OR a subtle shadow—not a `1px` border under a wide soft shadow).
- Keep top-level navigation to **4–5 items max** and **1 Primary CTA per screen** (Fitts's Law & Hick's Law). Hide secondary settings/logs in Progressive Disclosure (drawers/collapsibles).
- For Japanese UI, enforce `line-height: 1.6–1.75`, left-aligned body copy, no `、` punctuation inside headings, `text-wrap: balance/pretty`, and explicit Latin-CJK sizing harmony.

### Phase 2: Implementation & Motion Discipline
Consult [references/anti-slop-checklist.md](references/anti-slop-checklist.md) during implementation:
- **Refuse AI Slop Tells**: No generic dark-mode purple/blue neon glows, decorative glassmorphism (`backdrop-filter: blur()`), identical 3-column icon-circle feature grids, nested cards (>2 levels), one-sided accent `border-left` stripes on cards, uppercase `tracking-widest` eyebrow labels above every heading, gradient text, oversized `rounded-3xl` on data panels, or emoji substituting for SVG icons.
- **Motion & Design Engineering Rules**:
  - **Frequency Test**: Elements seen 100+ times/day or triggered by keyboard shortcuts get **0ms** animation.
  - **GPU-Only**: Animate strictly `transform` and `opacity`. Never animate `width`, `height`, `top`, `left`, `padding`, `margin`, and never use `transition: all`.
  - **Timing & Curves**: Keep UI transitions `< 300ms` (100–150ms feedback), Exit faster than Enter, use `ease-out` or strong custom cubic-bezier curves (**never `ease-in` on UI**).
  - **Physicality**: Never animate popovers/dropdowns from `scale(0)`—use `scale(0.9–0.97)` + `opacity: 0` with trigger-anchored `transform-origin`. Prefer CSS transitions or subtle springs (bounce `0.1–0.3`) over keyframes for interruptible UI.
  - **Detail Polish**: `font-variant-numeric: tabular-nums` on dynamic numbers, `-0.02em` tracking on large headings, `max-width: 65ch` on body prose, `:active { transform: scale(0.97); }` on primary buttons, `flex-shrink: 0` on avatars, `@media (hover: hover)` around hover effects, and `@media (prefers-reduced-motion: reduce)` guaranteeing `opacity: 1` visibility.

### Phase 3: Deterministic Audit & Multi-Viewport Verification
Before completing any UI task, run a structured review against [references/anti-slop-checklist.md](references/anti-slop-checklist.md):
1. **Static Slop Scan**: Check for banned patterns, Tailwind default blue/indigo/violet brand leakage, unstyled browser defaults, and missing states (`hover`, `focus-visible`, `disabled`, `loading`, `error`, `empty`).
2. **Multi-Viewport Check**: Verify desktop (`1440px` / `1280px`) and mobile (`430px` / `360px` or `375px`) with zero horizontal overflow (`scrollWidth <= clientWidth`), full image decoding, and tap targets `>= 44px` on mobile (`>= 36px` desktop).
3. **Contrast Verification**: Ensure WCAG 2.2 AA (`4.5:1` normal text, `3:1` large text & UI components), including text over photography/gradients (scrim required) and grayscale luminance legibility.
4. **Structured Verdict**: Output `PASS`, `REVISE`, or `ESCALATE` with exact file references, severity (`HIGH` / `MED` / `LOW`), concrete fixes, and an honest exception list if any item could not be verified.

## Reference Files
- [references/anti-slop-checklist.md](references/anti-slop-checklist.md) — Banned patterns, UI/motion cheatsheet, and review rubric
- [references/design-systems-directory.md](references/design-systems-directory.md) — Official Design Systems & GitHub Accounts (Global 13 + Japan 6 + W3C/Primitives)
- [references/prompt-templates.md](references/prompt-templates.md) — Copy-ready prompt templates by product type
