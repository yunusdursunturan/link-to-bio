# Spec 02: Personalization

Status: approved on 2026-12-12 with the owner's answers below. Links and avatar are deferred.

## Decisions (from the owner)

- Display name `Yunus Turan`. URL username is the slug `yunus-turan`, because a space cannot appear in a URL path.
- Bio `Yazılımcıyım.` (the owner wrote "yazılımcıyım").
- No avatar. `avatar_url` is therefore **not added** in this spec; it comes with the first avatar (no field before something needs it).
- No links, cards or prices yet. The profile has `groups: []`, so the page shows only the name and bio. Price fields stay in the contract for later.
- Tests that need groups, prices and descriptions use a generic sample profile (`api/tests/fixtures/sample-profile.json`, `example.com` URLs), which the Rust and web tests share. Real content lives in `api/tests/fixtures/profile.json`.

## Intent
Replace Param Harrison's identity, offers and promotion with the owner's own, with no invented facts.

## Current state
One hard-coded profile `learnwithparam` (name, bio, 1 buildcamp, 3 workshops, 5 social links, Maven prices) in `api/src/profile.rs`, mirrored in `api/tests/fixtures/profile.json`, `spec/01-links.md`, and URL/test strings. No avatar. Page title `Param Harrison | Links`.

## Target state
A profile for the owner (`{{USERNAME}}`): name, bio, avatar, and *their* links only. All courses/workshops/Maven pricing removed. Page still renders groups generically.

## Scope
In: profile content (name, bio, username/route, links, avatar), additive optional `avatar_url` field, rendering of the avatar, updating fixtures/tests/docs/Makefile/AGENTS.md URLs, superseding the Param content in `spec/01-links.md`.
## Out of scope
Editing UI, database, auth, analytics, visual restyle (spec 03), Go migration (spec 04), analytics, multi-profile support.

## Functional requirements
- FR1 `GET /api/profiles/{{USERNAME}}` returns the owner's profile; the old `learnwithparam` now returns 404.
- FR2 Name, bio, links, page title (`{{NAME}} | Links`) and meta description come from the new content.
- FR3 Optional `avatar_url` (string|null). When non-null the page shows an `<img>` with meaningful `alt` (`{{NAME}}`), explicit width/height, no layout shift; when null nothing renders.
- FR4 Groups: only groups the owner has links for; empty groups still hidden. Layouts (`featured|cards|pills`) and `price_usd`/`description` nullability unchanged.
- FR5 No remnants of "Param", "learnwithparam", "KaaS", "Maven" (unless owner's own) anywhere in tracked files.

## Technical requirements
- Image is a local static file in `web/public/` (no external hotlink) or an owner-provided https URL; ≤ ~200 KB, square.
- `avatar_url` validated in `api/` (https or `/`-rooted path) and in the zod schema (`web/src/lib/api.ts`); fixture updated on both sides (rule: "the API owns every shape; a test on each side pins it").
- Link URLs allowed schemes stay `http|https|mailto` (coding_standard Security).
- Only the Rust module + fixture hold content (unchanged architecture; if spec 04 lands first, the Go file instead).

## Implementation plan
1. Collect missing info (Open questions). 2. Update `profile.rs` + fixture + `avatar_url`. 3. Update zod schema, `[username].astro` (avatar markup), `LinkGroup` untouched unless layout needs it. 4. Replace strings in tests, AGENTS.md, Makefile, README-ish docs. 5. Mark Param content in `spec/01-links.md` as superseded (add a note; do not rewrite history). 6. `make check`; run the page.

## Dependencies
None upstream. Blocks 03 (final copy/avatar slot) and 04 (final contract).

## Risks and mitigations
| Risk | Mitigation |
| --- | --- |
| Invented/placeholder personal data ships | Hard-block implementation until every `{{…}}` is answered; AC-P7 greps for placeholders |
| Contract change breaks one side | Fixture shared by A1 and W1; both must pass |
| Leftover Param strings | AC-P5 repo-wide grep |
| Large/unsafe image | Size + alt + dimension checks (AC-P4) |

## Acceptance criteria
- P1 API returns 200 + JSON equal to fixture for `{{USERNAME}}`; old username → 404 `profile_not_found`.
- P2 Group/link counts, unique ids/urls, https-only, offer/social nullability tests updated to the new content and pass.
- P3 `avatar_url` appears in fixture; web zod test (W1) parses it; null case renders no `<img>`.
- P4 Rendered avatar has non-empty `alt`, width/height attrs; file ≤ 200 KB.
- P5 `grep -rniE 'param|learnwithparam|kaas|maven' --exclude-dir={.git,node_modules,target,dist,.astro}` returns only an allow-listed spec-01 "superseded" note.
- P6 Title = `{{NAME}} | Links`, meta description = bio.
- P7 No `{{` placeholders in tracked files.
- P8 Each configured link opens the intended page (manual, B6-style).
- P9 Unknown user → 404 page; API down → 503 page (unchanged).

## Deterministic verification
`make check`; the grep in P5/P7; `curl -s localhost:8083/api/profiles/{{USERNAME}} | diff - api/tests/fixtures/profile.json` (semantic compare); `curl -si localhost:8083/api/profiles/learnwithparam` → 404.

## Manual verification
Browser at 320/768/1280px: avatar crisp, no overflow; tab order; JS disabled; each link opens correctly; screenshot saved for the report.

## Definition of Done
All ACs have recorded evidence; `make check` clean with no warnings; page run in browser; one PR.

## Open questions (**needed from you — I will not invent these**)
- Q-P1 Display name; Q-P2 username/slug for the URL; Q-P3 bio text (1–2 sentences); Q-P4 avatar: file path to provide, or URL?
- Q-P5 Which links: social handles (LinkedIn, GitHub, X, website, email…) with exact URLs; any projects/offers worth listing as cards (title, description, URL; price only if real).
- Q-P6 Group titles/layout wanted (e.g. "Projects" cards + "Find me online" pills)? Keep the featured card or drop it?
- Q-P7 Is `price_usd` still wanted at all (probably no) — keep field nullable, just unused?
- Q-P8 Page language (English only?).
