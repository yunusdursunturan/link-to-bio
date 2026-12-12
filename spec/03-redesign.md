# Spec 03: Redesign

Status: draft, awaiting approval of the **design direction** below.

## Intent
Give the app a modern, professional *developer-profile* identity, defined once in `design.md` and enforced by tests.

## Current state
"Color-blocking" system: forest/lime/lilac/plum, Plus Jakarta Sans + Inter, one 640px centered column, text-only pills, no avatar, no dark/light switch. `tokens.test.ts` forces `tokens.css` ⇔ `design.md`.

## Proposed design direction (for your approval)
**"Quiet Terminal"** — calm, high-legibility developer aesthetic; restrained color, one accent.

| Aspect | Proposal |
| --- | --- |
| Mood | Clean, technical, confident; subtle monospace touches (handle, labels) |
| Theme | Light + dark via `prefers-color-scheme` (tokens swap, no JS) |
| Palette (light / dark) | canvas `#FAFAF9` / `#0B0F14`; surface `#FFFFFF` / `#121821`; text `#0F172A` / `#E6EAF0`; muted `#475569` / `#9AA7B8`; border `#E2E8F0` / `#243042`; **accent** indigo `#4F46E5` / `#8B93FF`; success-ish secondary teal `#0D9488` / `#2DD4BF` — all pairs to be AA-checked (≥4.5:1 text, ≥3:1 UI) in AC |
| Type | Display/body: **Inter** (variable, self-hosted via existing fontsource config); mono: **JetBrains Mono** for handle/labels. Scale 12/14/16/18/24/40(32 mobile)/56(36 mobile), tracking tightened on display |
| Spacing | Keep the 4px `--space-N` scale (unchanged API for components) |
| Shape | `--radius-sm 6 / md 10 / lg 16 / pill 9999`; 1px borders instead of hard offset shadows; `--shadow-soft` only for hover |
| Layout | Mobile: single column, avatar + name stacked, full-width cards. Desktop ≥ 768px: two-region "profile header" (avatar left, name/bio/handle right) over a 2-column card grid; max width 880px; pills wrap |
| Components | Avatar (96px mobile / 120px desktop, circle, 2px accent ring), link card (border, hover: border→accent + translateY(-2px)), featured card (accent-tinted surface), pill, group heading with small mono label |
| Motion | 150/220ms ease-out; all movement disabled under `prefers-reduced-motion` |
| Focus | 2px accent outline, 3px offset, both themes |

Alternatives available if you prefer: (B) keep color-blocking but re-palette; (C) editorial/serif, light only. → Q-R1.

## Target state
`design.md` fully rewritten (palette, typography, spacing, radii, shadows, motion, states, **component styles, breakpoints, dark-mode tokens**); `tokens.css` mirrors it; all `.astro` styles use only tokens; responsive and AA-compliant.

## Scope
In: `design.md`, `tokens.css`, `Page.astro`, `LinkGroup.astro`, `[username].astro` styles/markup, `astro.config.mjs` fonts, `tokens.test.ts` (extended), web page tests asserting markup.
## Out of scope
API/contract changes, content (spec 02), new pages, client JS (no theme toggle in v1), icons for links (optional later), analytics.

## Functional requirements
- FR1 Every visual value is a token in `design.md`; components use only tokens.
- FR2 Responsive at 320/768/1280px, no horizontal scroll or clipped text.
- FR3 Light/dark follow the OS; both pass AA.
- FR4 Semantics preserved: `h1`, section+`h2`, `ul`, whole-card link, `rel="noopener noreferrer nofollow ugc"`, 404/503 states.
- FR5 Works with JS disabled; honors reduced motion.

## Technical requirements
- New tokens added to `design.md` code blocks in `--name: value;` form so `tokens.test.ts` keeps working; dark theme in `@media (prefers-color-scheme: dark) { :root { … } }` inside design.md too (test regex must be checked to cover it → extend test).
- Fonts only via `astro.config.mjs` `fonts` (self-hosted, minimal weights); no new dependency.
- New breakpoints as tokens/documented constants (CSS can't use vars in `@media`; document them and test they match).

## Implementation plan
1. Approve direction. 2. Rewrite `design.md`. 3. Update `tokens.css` + `tokens.test.ts` (dark block, contrast assertions via a small pure-TS contrast function in tests). 4. Restyle layout/components (mobile first, then ≥768). 5. Update `page.test.ts` markup assertions as needed. 6. Browser verification + screenshots at 3 widths × 2 themes.

## Dependencies
After 02 (needs real content + avatar). Independent of 04.

## Risks and mitigations
| Risk | Mitigation |
| --- | --- |
| Token test rejects new format | Update test in same PR; keep one-token-per-line |
| Contrast failures in dark theme | Automated contrast test over declared pairs + axe manual scan |
| Layout shift with webfonts/avatar | `font-display`+fallback metrics via Astro Fonts; explicit avatar size |
| Scope creep into content/API | Out-of-scope list; no API files touched |

## Acceptance criteria
- R1 `design.md` documents color (light+dark), type, spacing, radius, shadow, motion, focus, component styles, breakpoints.
- R2 `tokens.css` ⊇ every `design.md` token (test) incl. dark block.
- R3 No raw hex/px/rem/ms/rgba in component styles (existing test, still passing).
- R4 Contrast test: every documented text/surface pair ≥ 4.5:1 (UI ≥ 3:1), light and dark.
- R5 Rendered markup still has the right link count/order/`href`/`rel` (existing W4).
- R6 404 and 503 pages restyled and still return correct statuses (W5).
- R7 (browser) 320/768/1280 no horizontal scroll or clipping, both themes.
- R8 (browser) Tab order = visual order, visible focus both themes.
- R9 (browser) axe/Lighthouse a11y: no AA violations.
- R10 (browser) JS off: all links work. R11 reduced-motion: no movement.
- R12 Screenshots attached for 3 widths × 2 themes.

## Deterministic verification
`make check`; `bun test tests/tokens.test.ts`; Lighthouse/axe CLI if available (otherwise manual).

## Manual verification
Resize 320→1280, toggle OS dark mode, tab through, JS-disabled, reduced-motion, screenshot.

## Definition of Done
ACs evidenced; `make check` clean; design.md and CSS agree; one PR with web-only changes.

## Open questions
- Q-R1 Approve "Quiet Terminal", or choose B/C, or give a reference site/brand color?
- Q-R2 Dark mode: follow OS (proposed) vs light only vs manual toggle (needs JS)?
- Q-R3 Fonts: OK with Inter + JetBrains Mono?
- Q-R4 Any must-keep elements from the current look (lime/forest)?
