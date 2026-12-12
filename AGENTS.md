# AGENTS.md

A link-in-bio app.

- `web/`: Astro. Bun installs, builds and serves it. No API routes here.
- `api/`: Rust (axum, tokio). All data, auth and business logic.
- `factory/`: the software factory. `/factory` (a skill in `.claude/skills/factory/`) runs seven agents from `.claude/agents/`. Its dashboard and tests live here.

## Commands

Use `bun` and `bunx`, never npm, pnpm or yarn.

`make check` at the root runs these for each folder that exists:

- `web/`: `bunx astro check`, `bun run build`, `bun test`
- `api/`: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`
- `factory/`: `bun test`

`make dev` runs both: the page at `http://127.0.0.1:8082/yunus-turan`, the API on 8083.
`WEB_PORT` and `API_PORT` change the ports (8082 and 8083), so a worktree can run beside `main`.
`API_ADDR` sets where the API listens, and `API_URL` tells `web/` where to find it.
`make factory` serves the dashboard at `http://127.0.0.1:8084/dashboard.html`.
The factory publishes to the `ydt` remote, never `origin`.

Done means `make check` passes with no warnings and you ran the changed page or route.

## Read before writing

- `coding_standard.md`: any code.
- `design.md`: any UI.
