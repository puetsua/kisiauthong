# AGENTS.md — kisiauthong

Guidance for AI agents and contributors. If it conflicts with a direct user request, the request wins. Decisions and their reasons are recorded as ADRs in `docs/decisions/` (`NNNN-short-title.md`): they are history, read them for context; a change that goes against one is made by writing a new ADR, not blocked by the old one. Older ADRs cite sections of this file (§1–§11) as it was before issue #179; the numbers are kept, and the longer earlier text is in git history (`git show bf5e306:AGENTS.md`).

## License

`AGPL-3.0-or-later`; full text in `LICENSE` (never edit it).

- New source files start with `SPDX-License-Identifier: AGPL-3.0-or-later` where the language allows (some add `Copyright (C) 2026 kisiauthong contributors`).
- Keep the source link visible in the web UI (Settings → About, `KISIAUTHONG_SOURCE_URL`; AGPL §13, ADR 0009).
- Dependencies must be AGPL-compatible; anything else (proprietary, SSPL, Commons Clause) needs user approval recorded in an ADR.
- Do not relicense, add a second license, or strip copyright/license notices.

## 1. What this is

**kisiauthong** (記數通, KiSiauThong) is a self-hostable personal bookkeeping app: accounts, transactions, categories/budgets, recurring templates, reserves, reports, export. Several users per server, each with private books (ADR 0007). User-facing behaviour is described in `README.md`.

| Platform | Where | State |
|---|---|---|
| Server + web UI | `server/` (Go), `web/` (plain JS, no build step), one binary / Docker image | the canonical deployment (ADR 0001) |
| Desktop + mobile | `apps/tauri/` (Tauri 2: Windows, macOS, Android; iOS not in CI) | online-only shell that loads the user's server's web UI (ADR 0019); Linux later |

Non-goals for now: bank sync, payments, trading, FX trading, tax/business accounting, split transactions, event-driven rules/webhooks.

## 2. Code layout

- `server/` — one Go `main` package, stdlib `net/http`, SQLite through `modernc.org/sqlite` (pure Go). Schema and migrations in `store.go`; `seed.json` is the sample book. With `-tags embedweb` the binary serves `web/` itself (release builds, Docker), so a self-hoster runs one process. Plain JSON is for seed/import/export only, never the live store (JSONC is deprecated: no comment parsing or shim).
- `web/` — `index.html`, `app.js`, `i18n.js`, `theme.js`, `style.css`; served as static files.
- `api/openapi.yaml` — the HTTP API (REST/JSON under `/api/…`, plus `/mcp`, ADR 0008); linted by Spectral; `TestOpenAPICoversRoutes` checks it against the routes.
- `apps/tauri/` — the apps; read `apps/tauri/README.md` before touching them.
- `deploy/Dockerfile`, `deploy/docker-compose.yml` (SQLite in the `kisiauthong-data` volume); `scripts/` (tests, checks, `build-release.sh`); `examples/sample-data.json` (a worked example, plain JSON); `docs/ui-guide.md`.
- `.docs/` is local-only and gitignored.

Changing the stack (language, framework, database, a new app) needs an ADR and the user's approval. No offline mode or sync exists yet (see §7): keep domain rules on the server, not only in the web UI, so it can come later.

## 3. Domain model

Five stored elements; everything else is a field or a derived view. Field names are in `api/openapi.yaml` (camelCase) and `server/store.go`.

- **Account** — `kind` `own` or `external` (ADR 0002). Own accounts have a currency and opening balance; `icon` is display only, there is no account type (ADR 0005); a credit card or loan is an own account that runs negative, with an optional limit (a warning, never a block) and statement/due days. External accounts (employer, shop; `acc-external` is the built-in anonymous one) have no currency or balance and are never in totals. Balances are derived from transactions, never stored.
- **Transaction** — a money movement from one account to another, at least one own; amount is a positive integer in minor units. The type is derived from the accounts, never stored: own → external expense, external → own income, own → own transfer, external → external rejected (ADR 0029). Own → own needs one currency; no FX transfers. Zero or more tags (ADR 0010). Dated after today = scheduled: counted only from its date, and holds its amount on the account until then (ADR 0014).
- **Tag** — a category; with a limit + currency + period it is a budget (ADR 0004; groups removed, ADR 0031). Budget progress is derived, never stored: own → external spending minus external → own income with the tag, not floored at 0 (ADR 0021), own → own only when `countTransfers` is on (ADR 0029); only transactions in the budget's currency count (ADR 0011). Monthly budget amounts change from a given month and never rewrite past months (ADR 0030). Merge and undo: ADR 0017.
- **TransactionTemplate** — a template + schedule that generates transactions, or allocations for reserves; frequency `never` is a shortcut that only fills the add form (ADR 0012). An occurrence (`transaction_template_id`, `occurrence_date`) is generated at most once (unique in the schema). Editing a template affects future occurrences only. Month-end schedules clamp to the last day of shorter months.
- **Reserve** with its **Allocations** — money set aside, not a movement (ADR 0013). An allocation is a signed non-zero amount on an own account; per (reserve, account) the sum stays ≥ 0. An account's free amount = balance − reserved − held. Spending never changes a reserve.

Ids are generated by the server (`newID`), unique per user; every data table is keyed by (`user_id`, `id`).

## 4. Money, dates and numbers — hard rules

1. Money is integer minor units + ISO 4217 code everywhere (DB, API, client); a decimal point appears only in display formatting. Minor units follow ISO 4217 (JPY 0, USD 2, KWD 3). Display drops the decimals of currencies whose minor unit exists only on paper (TWD, HUF) unless an amount has a fraction; calculated figures (per-day, averages, forecasts) show full precision.
2. No floating point for money, balances or budget totals; floats only for rendering percentages.
3. Each account has one currency. Amounts in different currencies are shown per currency, never converted with an invented rate (ADR 0011).
4. User dates (`date`) are `YYYY-MM-DD` in the user's zone and never shifted through UTC. A time is local `HH:MM` with the IANA `tz` it was entered in; the server derives the instant; budgets and reports use the stored local date (ADR 0006). Timestamps on the wire are UTC ISO 8601. "Today" is the user's Settings zone, or `KISIAUTHONG_TZ` / the server zone when Auto.
5. Money and budget rules are computed on the server (Go, with tests). If the web UI repeats a computation and the two disagree, that is a bug.

## 5. Server rules

- Update `api/openapi.yaml` in the same change as a handler. A breaking API change needs an ADR.
- Auth: cookie sessions (`HttpOnly`), Argon2id passwords, TOTP, passkeys (ADR 0007); API keys with scopes as `Authorization: Bearer kst_…` (ADR 0008). Everything except sign-in, `/healthz` and static files requires auth and is scoped to the signed-in user — never take a user id from the request.
- Validate on the server; it is the trust boundary.
- Migrations: the `migrations` list in `server/store.go` is numbered by position and append-only — never edit or reorder a released one. A new database is created in the current shape; test both paths.
- Config through environment variables only (`.env.example`, fake values). No secrets in the repo.
- Logs never contain transaction contents (amounts, notes, payees).

## 6. Client rules

- Web: evergreen browsers, usable at phone width. Follow `docs/ui-guide.md` (layout, navigation, popups, toasts, controls) and update it when adding a pattern. Its Principles bind every design, including no nudging (ADR 0015): offer tools the user starts, never suggestions, "did you mean", highlighted duplicates or pre-selected choices.
- i18n: every user-visible string goes through `__()` / `N_()` from `web/i18n.js`; English source, `zh-TW` (Traditional Chinese as used in Taiwan) is first-class; no hardcoded currency or date formats.
- Ask before destructive actions with `askConfirm` in `web/app.js`, never a bare `confirm()`.
- Tauri apps (ADR 0019): the window shows the server's web UI and the apps ship no copy of it. The shell owns only the server screen, the App updates screen (ADR 0020, 0024), the desktop window frame (ADR 0026), the saved server list (`servers.json`) and the `kisiauthongApp` bridge (bundled screen and saved server origins only). No business logic in the shell. Unencrypted `http://` only on the local network. Android 10+ (API 29). `apps/tauri/README.md` lists what webviews cannot do (passkeys, `window.confirm()` on iOS, downloads on mobile).

## 7. Sync

Not implemented: no offline mode, no client database, no sync protocol. Open pages refresh through Server-Sent Events (`/api/events`, ADR 0023), which is not sync. Offline use and sync need their own ADR; the earlier draft design (last-writer-wins per row, deletes win, idempotent retries) is in git history.

## 8. Security and privacy

- All books data is sensitive. No analytics, telemetry, ads or trackers.
- No network calls beyond the user's own server. The one exception: the apps' update check against GitHub releases, when the app opens (unless the user turned it off) and when the user asks; it sends no account, server or user data (ADR 0020, 0024, 0025).
- Passwords never leave the server. Sessions are `HttpOnly` cookies; never put session or API tokens in `localStorage`.
- Pin dependency versions and commit lockfiles (`server/go.sum`, `api/package-lock.json`, `apps/tauri/package-lock.json`, `apps/tauri/src-tauri/Cargo.lock`). `security.yml` runs govulncheck, Trivy and CodeQL.

## 9. Development workflow

### Build and test

```sh
cd server && go run .             # http://127.0.0.1:8080, SQLite at ../data/kisiauthong.db (see .env.example)
cd server && go test -race -count=1 ./...
cd server && gofmt -l . && go vet ./...
node scripts/check-i18n.js        # every UI string translated
node scripts/test-web.js          # web rendering smoke tests
node scripts/test-themes.js       # theme tokens and contrast
node scripts/check-numfmt.js      # number formats
node scripts/test-app.js          # the app's server screen
cd api && npm ci --ignore-scripts && npm run lint      # OpenAPI (Spectral)
bash scripts/build-release.sh <version> <out-dir>      # release binaries
docker compose -f deploy/docker-compose.yml up -d      # the published image; uncomment `build:` to build this checkout
```

Apps (`apps/tauri/`, needs Rust; iOS/Android steps in `apps/tauri/README.md`): `npm ci`, then `npx tauri build --debug --no-bundle --config src-tauri/tauri.dev.conf.json` and `cd src-tauri && cargo test`. Build and install only the **dev build** (`tauri.dev.conf.json`, its own identity and data) on a developer's machine; a release-identity build replaces their installed app (#114). Do not use `npx tauri dev` (#115).

CI (`.github/workflows/`): `ci.yml` runs the commands above plus a Docker image health check on every push and PR; `app.yml` and `android.yml` build the apps when `apps/tauri` changes; `release.yml` runs on version tags; `security.yml` scans.

### Conventions

- Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`…), one logical change per commit. Do not commit, push or tag unless asked.
- Feature branches off `main`; the PR says which platforms it affects and how it was tested.
- Versions have no `v` prefix (`0.2.0`, ADR 0009); builds stamp version, commit, build time and channel (ADR 0018); the server and apps share one version (ADR 0022).
- Tests ship in the same commit as the change: server handler tests, including that one user cannot reach another's data; migration tests from an older schema; boundary cases for dates (month-end, leap year) and money (zero, negative).
- User-visible behaviour changes update `README.md`; architectural decisions add an ADR.

### Definition of done

1. Works on a fresh database and on one upgraded from an older schema.
2. Tests for the touched area pass locally; new behaviour has new tests.
3. §4 respected: no floats for money, no time-zone-shifted dates.
4. OpenAPI spec, migrations and i18n strings updated where relevant.
5. No secrets, real financial data or personal data in code, tests, fixtures or commits; test data is obviously fake.

## 10. Instructions for agents

- Read this file, `README.md` and the ADRs for your area. Check `git status` first; never overwrite uncommitted work.
- Keep changes to the platform(s) the task names; ask when the scope is unclear (server, web and apps release separately).
- Before proposing UI, read the Principles in `docs/ui-guide.md`.
- Never invent a second money representation, date format or DTO shape; reuse the OpenAPI contract.
- Verify before reporting done: run the touched area's build, tests and the CI gates above, and quote the result. Name any platform you could not build (e.g. no Android SDK) instead of claiming full verification.
- §8 limits apply to every change: no telemetry or external calls beyond the user's server, except the app update check.

## 11. Open decisions

Each needs an ADR when it comes up: offline sync and its revision scheme (§7); attachments (none exist yet); budget rollover between periods (ADR 0004, 0021: none for now); whether template occurrences post by themselves (hand-entered scheduled transactions post on their date, ADR 0014).
