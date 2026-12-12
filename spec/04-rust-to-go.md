# Spec 04: Rust → Go migration

Status: draft, awaiting approval.

## Intent
Replace the Rust API with a Go API that is byte-for-byte contract compatible, so `web/` needs no changes.

## Current state
`api/`: axum+tokio, 3 files, one endpoint, one error, static data, 5 tests (A1–A5), clippy/fmt gates, `Cargo.toml` lints (`unsafe_code=forbid`, deny unwrap/expect). Env: `API_ADDR` (default `127.0.0.1:8083`). Prints `api listening on http://<addr>`.

## Target state
`api/` is a Go module using **only the standard library** (`net/http` ServeMux with `GET /api/profiles/{username}`, `encoding/json`, `httptest`). Same endpoint, JSON shape (field names/order, `null` for absent description/price, lowercase layout enum), 404 `{"error":"profile_not_found"}`, same env var/port/startup line. Rust code removed in the final step only after parity is proven.

## Scope
In: `api/` rewrite; `Makefile` (`check-api`, `dev-api`, `dev` build step); `AGENTS.md` (stack line, commands); `coding_standard.md` (replace "API (Rust)" section with Go conventions); `.gitignore` (Go artefacts); docs mentioning Rust; migrated tests; migration/rollback plan.
## Out of scope
Any contract change, new endpoints, DB, auth, web changes (except doc strings), containerization/CI, performance work.

## Functional requirements
- FR1 `GET /api/profiles/{username}` → 200 JSON identical to `tests/fixtures/profile.json` for the known user.
- FR2 Unknown user → 404 `{"error":"profile_not_found"}` with `content-type: application/json`.
- FR3 Other paths → 404 and wrong methods → 405 *as the Rust version behaves today* (to be **captured as characterization tests from the running Rust app before deletion**; including `HEAD`, trailing slash, percent-encoded username, empty username).
- FR4 `API_ADDR` honored; default `127.0.0.1:8083`; same startup log line; graceful shutdown on SIGINT/SIGTERM (new; harmless improvement – confirm).
- FR5 Clients never see internal errors; panics recovered → generic 500 `{"error":"internal_error"}` (new; Rust version had no such path – confirm).

## Technical requirements
- Layout (no abstraction before need, per coding_standard):
  ```
  api/go.mod            (module link-to-bio/api, go 1.2x, no third-party deps)
  api/main.go           env, listener, server, shutdown
  api/server.go         NewHandler() http.Handler; handler + writeError
  api/profile.go        types + static content + Find()
  api/server_test.go    A1–A5 via httptest on NewHandler()
  api/testdata → keep api/tests/fixtures/profile.json path (web tests import it; do not move)
  ```
- Types use `json` tags; `*string`/`*uint32` (or custom) so absent values marshal as `null`; static slice order preserved. Fixture compare is semantic (unmarshal both) — same as Rust test.
- Server `ReadHeaderTimeout`, `MaxBytesReader`/small header limits (standard Go "limit input" convention).
- Go conventions for AGENTS.md/coding_standard: `gofmt`/`go vet`/`go test -race`, errors returned not panicked, `context` for cancellation, no globals except immutable data, table tests, `staticcheck` optional (only if installed—no new dep requirement). `make check-api` = `gofmt -l` (fail if output) + `go vet ./...` + `go test -race ./...`.
- Port-compatibility: `make dev-api` = `cd api && go run .`.

## Implementation plan
1. Install/verify Go (Q-G1); record Rust baseline (`cargo test`, `make check`).
2. **Characterization**: run Rust API, capture responses for the FR table (status, headers of interest, body) into `api/testdata/`/test table.
3. Write Go tests first (A1–A5 + characterization) → red; implement → green.
4. Run Go API on 8083 and diff responses against Rust running on 8084 (script, one-off, not committed unless useful).
5. Run web `page.test.ts` + manual browser against the Go API.
6. Switch Makefile/docs; delete `Cargo.*`, `src/`, `clippy.toml`, `target/` ignore entry.
7. PR. **Rollback**: single revert of the PR restores Rust (it's fully in git); during review Rust code stays until step 6; tag `pre-go-migration` before merge.

## Dependencies
After 02 (port the final contract once). Independent of 03. Needs Go toolchain.

## Risks and mitigations
| Risk | Mitigation |
| --- | --- |
| Subtle JSON diffs (null vs omitted, key order, HTML-escaping `&` as `&` by `encoding/json`) | semantic fixture test + `SetEscapeHTML(false)` + live diff vs Rust |
| 404/405/HEAD behavior differs from axum | characterization tests captured from Rust first |
| Percent-encoded/`/`-containing usernames | explicit tests (web already encodes into one segment) |
| Dev workflow breaks (Makefile `-j2`, ports) | AC-G9 runs `make dev` end to end |
| Loss of Rust strictness (lints) | `go vet` + `-race` gates, documented standard |
| Go not installed | blocker surfaced in Q-G1 before any work |

## Acceptance criteria
- G1 Go `GET /api/profiles/{known}` equals fixture (semantic) – migrated A1.
- G2 Group order/counts `buildcamp/workshops/social` equivalents per final content – A2.
- G3 Unique ids/urls, https – A3. G4 Offer/social nullability, `null` (not omitted) – A4.
- G5 Unknown username → 404 + exact error body + JSON content type – A5.
- G6 Characterization tests for 404-route, 405, HEAD, trailing slash, encoded username equal the captured Rust behavior.
- G7 Live diff of every endpoint response Rust vs Go: identical bodies (and status).
- G8 `make check` passes with Go (gofmt/vet/race tests + web gates, unchanged web tests, **no web source changes**).
- G9 `make dev` serves page on 8082 using the Go API on 8083; page renders all links.
- G10 `API_ADDR` override works; SIGTERM exits 0 cleanly.
- G11 No dependency beyond stdlib in `go.mod`; no Rust files remain; `grep -ri 'cargo\|rust\|clippy'` only hits history/spec notes.
- G12 `AGENTS.md`, `coding_standard.md`, Makefile updated to Go; `git diff` for `web/` is empty (docs aside).
- G13 Rollback rehearsed: `git revert` on a scratch branch restores a passing Rust `make check`.

## Deterministic verification
`make check`; `cd api && go test -race -count=1 ./...`; `gofmt -l api` empty; `go vet ./...`; script diffing Rust vs Go responses; `git diff --stat -- web/`.

## Manual verification
`make dev` → open page; kill API → 503 page; unknown user → 404 page; run SIGTERM test.

## Definition of Done
ACs evidenced; `make check` clean; Rust removed; docs updated; rollback documented and rehearsed; separate PR.

## Open questions
- Q-G1 Go isn't on this shell's PATH (nor cargo/bun) — is it installed elsewhere, or may I assume you'll install it (version 1.24+ ok)? How should I run tools (a different PATH/`mise`/`asdf`)?
- Q-G2 Stdlib-only (proposed) vs allow `chi`/`gin`? (I recommend stdlib: Go 1.22+ routing covers it.)
- Q-G3 OK to add graceful shutdown + panic→500 (small behavior additions), or strict parity only?
- Q-G4 Go module path preference (e.g. `github.com/<you>/link-to-bio/api`)?
- Q-G5 Hard cutover in one PR (proposed) vs run both side-by-side for a period?
