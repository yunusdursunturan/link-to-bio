# AGENTS.md

A link-in-bio app.

- `web/`: Astro. Bun installs, builds and serves it. No API routes here.
- `api/`: Rust (axum, tokio). All data, auth and business logic.

## Commands

Use `bun` and `bunx`, never npm, pnpm or yarn.

`make check` at the root runs these for each folder that exists:

- `web/`: `bunx astro check`, `bun run build`, `bun test`
- `api/`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`

`make dev` runs both: the page at `http://127.0.0.1:8082/yunus-turan`, the API on 8083.
`API_ADDR` sets where the API listens, and `API_URL` tells `web/` where to find it.

Done means `make check` passes with no warnings and you ran the changed page or route.

## Read before writing

- `coding_standard.md`: any code.
- `design.md`: any UI.
