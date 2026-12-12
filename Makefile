.DEFAULT_GOAL := check
.PHONY: check check-web check-api check-factory dev dev-web dev-api factory

WEB_PORT ?= 8082
API_PORT ?= 8083

# Page on http://127.0.0.1:$(WEB_PORT)/yunus-turan, API on $(API_PORT). Ctrl-C stops both.
dev:
	cd web && bun install --frozen-lockfile
	cd api && cargo build
	$(MAKE) -j2 dev-api dev-web

dev-web:
	cd web && API_URL=http://127.0.0.1:$(API_PORT) bun run dev --port $(WEB_PORT)

dev-api:
	cd api && API_ADDR=127.0.0.1:$(API_PORT) cargo run

check: check-api check-web check-factory

check-web:
	cd web && bun install --frozen-lockfile
	cd web && bunx astro check
	cd web && bun run build
	cd web && bun test

check-api:
	cd api && cargo fmt --check
	cd api && cargo clippy --all-targets -- -D warnings
	cd api && cargo test

check-factory:
	cd factory && bun test

# Dashboard on http://127.0.0.1:8084/dashboard.html, this machine only.
factory:
	cd factory && python3 -m http.server 8084 --bind 127.0.0.1
