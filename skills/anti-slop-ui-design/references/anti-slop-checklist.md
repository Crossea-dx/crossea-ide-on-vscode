# Anti-Slop UI Checklist & Design Engineering Cheatsheet

## 1. Banned Patterns (Automatic `REVISE` Triggers Unless Explicitly Requested)

| Severity | Rule ID | Banned Pattern (AI Slop Tell) | Remediation |
| :---: | :--- | :--- | :--- |
| HIGH | `neon-purple-dark` | Pure `#000`/`#0a0a0a` background + purple/indigo/cyan neon glow or default Tailwind `bg-indigo-500`/`violet-500` brand color | Define semantic brand tokens on calibrated neutral surfaces with WCAG AA contrast |
| HIGH | `glass-by-default` | Decorative `backdrop-filter: blur()` glassmorphism panels over mesh gradients | Use solid surfaces, subtle tonal hierarchy, and a single elevation cue |
| HIGH | `three-card-hero` | Centered generic headline + vague subtitle + 3 identical icon-in-circle cards | Lead with user task, real product preview, or concrete interactive value |
| HIGH | `nested-cards` | Cards inside cards (>2 surface levels) or floating sidebar shells | Flatten hierarchy; operational sidebars use fixed `240–260px` solid surface + `1px border-right` |
| HIGH | `side-stripe-border` | One-sided colored `border-left` / accent bar on rounded cards or quotes | Use a full border, subtle surface tint, or leading semantic badge |
| HIGH | `eyebrow-cliche` | Uppercase `tracking-widest` eyebrow/kicker label above every section heading | Remove redundant kickers; establish hierarchy via type scale and spacing |
| HIGH | `gradient-text` | `background-clip: text` gradient headings | Use weight, size, and contrast for emphasis |
| HIGH | `glyph-icons` | Emoji or raw Unicode symbols standing in for UI icons | Use a single consistent SVG icon library with uniform stroke weight |
| MED | `over-round-data` | `rounded-3xl` / pill shells on dense tables, forms, or dashboards | Use `8–16px` card radii (`4–8px` for inputs/tables); reserve pills for compact chips/badges |
| MED | `fake-kpi-grid` | Decorative metric cards or unverified statistics ("10,000+ users") | Show real task-relevant metrics or explicit `【要確認】` placeholders |
| MED | `double-elevation` | Combining a `1px` border AND a wide soft drop shadow on the same card | Declare elevation once: crisp border OR subtle shadow |
| MED | `abstract-cta` | Vague button labels (`Submit`, `OK`, `Run`, `Click here`) or decorative `↗`/`↓` arrows | Use concrete `Verb + Object` labels (e.g., `差分を確認してアップロード`) |

---

## 2. Design Engineering & Motion Cheatsheet

| Area | Rule |
| :--- | :--- |
| **Frequency Test** | 0ms animation for elements seen 100+ times/day or triggered by keyboard shortcuts |
| **GPU Properties** | Animate ONLY `transform` and `opacity`; ban `transition: all` and layout properties (`width`/`height`/`top`/`margin`) |
| **Duration & Easing** | `< 300ms` (100–150ms feedback), Exit faster than Enter, `ease-out` / custom cubic-bezier, NEVER `ease-in` on UI |
| **Popover Entry** | `scale(0.9–0.97)` + `opacity: 0` (NEVER `scale(0)`), anchored at trigger via `transform-origin` (modals stay centered) |
| **Interruptibility** | Use CSS transitions or subtle springs (bounce `0.1–0.3`) instead of `@keyframes` for interactive state toggles |
| **Numeric Stability** | `font-variant-numeric: tabular-nums` on counters, prices, timestamps, and table columns |
| **Typography Polish** | `-0.02em` (max `-0.04em`) tracking on large headings; `max-width: 65ch` on body text (Japanese: `line-height: 1.6–1.75`, 35–45 chars) |
| **Tactile & Layout** | `:active { transform: scale(0.97); }` on primary buttons; `flex-shrink: 0` on avatars; eased multi-stop gradients |
| **Device & A11y** | Wrap hover styles in `@media (hover: hover)`; enforce `@media (prefers-reduced-motion: reduce)` with `opacity: 1` |

---

## 3. Pre-Ship Review Rubric (`PASS / REVISE / ESCALATE`)

1. **System Alignment**: Single Primary Design System declared, single spacing scale (`4px` or `8px`), zero mixed tokens.
2. **Complete States**: `default`, `hover`, `focus-visible`, `active`, `disabled`, `loading`, `error`, and `empty` states implemented.
3. **Multi-Viewport**: `1440px` / `1280px` desktop + `430px` / `360px` (or `375px`) mobile verified with `scrollWidth <= clientWidth` and decoded images.
4. **Contrast & Ergonomics**: WCAG 2.2 AA (`4.5:1` text, `3:1` UI/large text, scrim over photography), grayscale luminance check, `<= 1` Primary CTA per view, `<= 5` top-level nav items, touch target `>= 44px` mobile / `>= 36px` desktop.
5. **Verdict Output Format**:
   - `Verdict`: `PASS` | `REVISE` | `ESCALATE`
   - `Findings`: `[Severity] [Rule ID] file:line — concrete issue & exact fix`
   - `Unverified / Exceptions`: Honest declaration of any untested viewport or requirement tradeoff
