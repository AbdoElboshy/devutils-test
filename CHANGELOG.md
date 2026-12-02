# Changelog

All notable changes to DevUtils are recorded here. This file is append-only;
existing history is never rewritten.

## [2026-10-19] Arena repair, authentication parity, Tools Management, Admin platform

Branch: `feature/repair-tools-admin`
Base commit: `4233b469dad3de746fb0b53a71a0630ec8ba8c7d` (tag `pre-repair-baseline`)

### ADDED

- `server/lib.mjs` — Dependency-free, side-effect-free gateway helpers: startup
  config validation, origin allowlist, CSRF double-submit validation, upstream
  error mapping, persistence sanitisation, Tools Management validation and
  registry merge, analytics allowlist, and redirect safety. Extracted so the
  security-critical logic is unit-testable without a database or network.
- `src/pages/admin.tsx` — Administrator dashboard: Overview, Tools Management,
  Category Management, Analytics, Audit log, and Health. Renders only real data;
  unauthorized users see an explicit denial, never an editable UI.
- `src/platform/admin-api.ts` — Typed admin API client (registry, overrides,
  reorder, categories, import/export, analytics, audit, health). Same-origin,
  cookie-authenticated, CSRF-protected via `apiFetch`.
- `src/lib/analytics.ts` — Privacy-conscious analytics client. Allowlisted event
  names and short identifiers only; off by default for anonymous visitors; never
  sends tool input, tokens, or payloads.
- `supabase/migrations/202610190002_tools_admin_analytics.sql` — Adds
  `admin_users`, `tool_overrides`, `category_overrides`, `analytics_events` with
  RLS, least-privilege grants, retention helper, and service-role-only
  `grant_admin`/`revoke_admin` bootstrap functions. Affects database structure.
- `registry.generated.json` — Base tool/category catalogue generated from
  `src/lib/registry.ts`, read by the gateway at startup and merged with admin
  overrides. Regenerate with `npx tsx scripts/generate-registry.ts`.
- `scripts/generate-registry.ts` — Emits `registry.generated.json` from the single
  code-level registry source of truth.
- `scripts/test-server.mjs` — 68 unit tests for `server/lib.mjs` covering config
  validation, origin/CSRF/redirect safety, tool/category/import validation,
  registry merge, persistence sanitisation, and the analytics allowlist.
- `docs/TOOLS_MANAGEMENT.md` — How the registry, overrides, permissions, and
  admin workflow fit together, and how to add a tool or category in code.
- `docs/IMPLEMENTATION_REPORT.md` — Problems found, root causes, fixes, tests,
  and outstanding limitations for this change set.
- `docs/GIT_AND_ROLLBACK.md` — Backup reference, review commands, deployment
  steps, and two distinct recovery procedures.

### UPDATED

- `server/index.mjs` — **Authentication and reliability fixes (see report):**
  routed every Supabase client through one factory that supplies the `ws`
  WebSocket transport (Node 20 has no global WebSocket, which previously crashed
  the process at startup); origin check now also accepts requests whose `Origin`
  host matches the request `Host` plus an optional `ALLOWED_ORIGINS` list (login
  previously 403'd when reached by IP or alternate hostname); CSRF check rejects
  missing tokens (previously two absent values compared equal and bypassed the
  check); upstream errors now map to 502/500 instead of always 400; added
  `/api/auth/me` rate limiting; confirmation redirects pass through
  `safeNextRoute`; added Tools Management, analytics, and admin endpoints. Affects
  authentication and deployment.
- `src/lib/registry.ts` — Added `tags` to the `Tool` type and a runtime overlay
  layer (`applyRegistryOverlays`, `resetRegistry`, `subscribeRegistry`,
  `loadRegistryOverlays`) that mutates the canonical `TOOLS`/`CATEGORIES`/
  `TOOL_MAP`/`ROUTE_MAP` in place so search, home, categories, routing,
  breadcrumbs, and the sitemap all read one merged source. Affects tool routing.
- `src/App.tsx` — Loads and subscribes to registry overlays at startup; added
  `/admin` and `/admin/*` routes; consumes `?auth_next=`/`?auth_error=` exactly
  once via `history.replaceState` so a reload can no longer pin the user to the
  verification screen; added admin title metadata.
- `src/components/chrome.tsx` — Account menu shows an Admin link only after the
  gateway confirms the role (convenience only; authorization stays server-side);
  emits `search_used` analytics on palette selection and on no-result searches.
- `src/components/ui.tsx` — `ToolScaffold` emits a `tool_opened` analytics event
  alongside existing recent-tool tracking.
- `src/pages/account.tsx` — Added an unverified-email banner with resend;
  password change now routes to `/login` because the gateway revokes all sessions
  after a password update; the change-password button is disabled while pending.
- `src/pages/auth.tsx` — Reads the `auth_error` signal from `sessionStorage`
  (set once by `App.tsx`) instead of a persistent URL query parameter.
- `scripts/verify.ts` — Added registry-overlay tests (rename, reorder, draft
  hiding, slug rewrite, unknown-id rejection, category overlay, reset) and made
  the JSON Patch assertion order-insensitive (RFC 6902 `replace` legitimately
  reorders keys). 155 assertions.
- `package.json` — Added the `ws` runtime dependency required by the gateway on
  Node 20. No scripts were added (project policy: `package.json` scripts are not
  hand-edited here); all commands are documented instead.
- `.env.example` — Rewritten to document exactly the seven variables the code
  reads (`NODE_ENV`, `APP_URL`, `PORT`, `ALLOWED_ORIGINS`, `SUPABASE_URL`,
  `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), with required vs
  optional marked and the SMTP-in-Supabase rationale explained. No invented
  variables.
- `public/sitemap.xml` — Regenerated from the merged registry (117 routes).

### DELETED

- `src/lib/registry-store.ts` — Removed before it shipped. It duplicated the
  registry as a parallel `RuntimeTool[]`; the overlay layer in `registry.ts`
  supersedes it and keeps a single source of truth. No references remained.
- `src/platform/supabase.ts`, `src/platform/supabase-repositories.ts` — Removed
  earlier in this branch. The browser-direct Supabase adapter stored session
  tokens in web storage, which the HttpOnly-cookie gateway replaces. All account
  data now flows through `src/platform/http-repositories.ts`.
- `supabase/functions/*` (api-keys, delete-account, api-v1, integrations,
  `_shared/*`, `deno.json`) — Removed earlier in this branch. Their behaviour now
  lives in the Node gateway, so there is one server runtime to deploy and secure
  rather than two.

### RENAMED

- None.

### DATABASE AND CONFIGURATION

- Migrations required: **yes** —
  `supabase/migrations/202610190002_tools_admin_analytics.sql` (after the
  existing `202609200001_platform.sql`).
- New environment variables: `ALLOWED_ORIGINS` (optional, empty by default).
- Changed environment variables: none renamed; `.env.example` now documents the
  real set and drops the unused `VITE_*` names (the browser reads no env vars).
- New runtime dependency: `ws` (required for Supabase realtime transport on
  Node 20). Run `npm ci` after pulling.
- Configuration required on the server: apply migration 0002, then bootstrap the
  first administrator with `select public.grant_admin('<user-uuid>');` (run in the
  Supabase SQL editor; there is no client-side promotion path).
- Backup requirements: back up the Supabase project before applying migration
  0002. The migration is additive (new tables, indexes, functions) and does not
  alter or drop existing user data.

### TESTS

- Commands executed:
  - `node scripts/test-server.mjs` — 68 passed, 0 failed.
  - `npx tsx scripts/verify.ts` — 155 passed, 0 failed.
  - `npx tsc --noEmit` — clean.
  - `npm run build` — success (909.45 kB, 267.76 kB gzip).
  - `node --check server/index.mjs && node --check server/lib.mjs` — clean.
  - Manual gateway smoke test on Node 20: startup, `/api/health` (503 degraded
    with an unreachable DB), `/runtime-config.js`, `/api/tools/registry`
    (103 tools, degraded flag), homepage CSP nonces, `/api/auth/me`, admin 401
    without a session, CSRF 403 on missing/mismatched tokens, cross-origin 403,
    404 JSON for unknown API routes.
- Results: all of the above pass.
- Known failures: none. End-to-end signup/login/reset email delivery could not be
  exercised here because it requires a provisioned Supabase project and SMTP
  credentials; those paths are code-complete and unit/smoke-tested up to the
  provider boundary. See `docs/IMPLEMENTATION_REPORT.md`.


## 2026-10-20 — Release candidate hardening (not yet deployed)

- Restored Account loading stability by depending on the stable user ID and removed a redundant refresh/reload sequence.
- Restored request deduplication and user-scoped caching for Favorites, including source subscription fan-out and stale-result protection.
- Admin authorization now selects `revoked_at` and checks the active admin record explicitly.
- Added a forward Supabase migration to allow the tool-management audit action values while preserving existing values.
- Reorder/import use checked bulk writes; registry import now validates and imports category overrides as well as tool overrides. Long-description fields now map to the actual database column, and unknown category IDs and duplicate import slugs are rejected. The Admin health guidance names both migrations.
- Admin mutations report a clear post-write audit failure instead of silently claiming full success.
- Added regression tests and the AI/project status/manifest documentation.
- This candidate has not been deployed and still requires dependency installation, full TypeScript/build verification, and Supabase staging checks.

## 2026-10-21/22 — Phase 5: pinned tools, collections, account personalization

Branch: `phase5/accounts`

### ADDED

- `supabase/migrations/202610210001_pinned_tools_collections.sql` — `pinned_tools`,
  `collections`, `collection_items` with per-user RLS (12 policies), check
  constraints, and least-privilege grants.
- `src/platform/models.ts` / `contracts.ts` — `PinnedTool`, `Collection`,
  `CollectionItem` types and the `PinnedToolsRepository` /
  `CollectionsRepository` interfaces (single-call `reorder`, `update` patch,
  `items()` per collection).
- `src/platform/local-repositories.ts` / `adaptive-repositories.ts` /
  `http-repositories.ts` — local, adaptive, and HTTP repositories for both
  features; cloud bindings wired in `src/platform/index.ts` (anonymous work
  stays local, signed-in work routes to the user's cloud rows, scope changes
  hand off via `setUserScope`).
- `server/index.mjs` — 9 pinned-tools + 8 collections endpoints under
  `/api/account`, with validation helpers in `server/lib.mjs`
  (`safePinnedToolIds`, `validateCollectionInput`, `safeCollectionItemInput`).
- `src/pages/account.tsx` — dashboard Pinned tools panel (pin via picker,
  reorder up/down, unpin); Collections section (create, delete, add/remove
  items); Data portability panel (JSON export + import with per-record
  validation and duplicate skipping). Security is consolidated into Settings;
  `/account/security` URLs still route so no bookmark breaks.
- `src/App.tsx` / `src/components/ui.tsx` — `usePinned` hook, Pinned chip row
  on Home (above Recent), pin toggle beside the favorite star on tool cards.
- `scripts/verify.ts` — 14 assertions covering the local repositories and
  two-user isolation through the adaptive layer (scope hand-off, routing
  flips, subscriber sequence proves no cross-user cache bleed); 2 route
  assertions for the new account sections.

### UPDATED

- `src/lib/routes.ts` — `"collections"` added to `ACCOUNT_SECTIONS`.

### DATABASE AND CONFIGURATION

- Migrations required: **yes** — `202610210001_pinned_tools_collections.sql`
  followed by `202610220001_restore_account_table_grants.sql` (hotfix, see below).
- Incident: `202610210001` followed the platform migration's style with a
  schema-wide `revoke all on all tables in schema public from anon,
  authenticated;` but re-granted only the three new tables, silently removing
  the `authenticated` grants on every pre-existing account table. Test and
  production share one Supabase project, so both began failing all
  `/api/account` requests once the account page was next opened. The unit and
  server gates stayed green throughout because they never touch the live
  database. `202610220001` restores exactly the grants `202609200001` created
  (nothing new, no column widening, nothing for `anon`); applied 2026-10-22
  and verified with `has_table_privilege` — all user tables restored, admin/
  override tables intentionally ungranted.
- Checklist change going forward: any migration containing a schema-wide
  REVOKE must be followed in the same file by explicit re-grants of every
  table the affected roles need, and a post-apply privilege check
  (`has_table_privilege`) is now part of the migration checklist.

### TESTS

- `npx tsc --noEmit` — clean.
- `npx tsx scripts/verify.ts` — 247 passed, 0 failed.
- `npm run build` — success (944.54 kB, 275.16 kB gzip).
- `npm run test:server` — 90 passed, 0 failed.
- Known failures: none. The live two-user browser spot-check (pin/reorder,
  collection CRUD, export/import round-trip, cross-user isolation) is the
  remaining acceptance step before merge.

## [2026-12-02] Markdown preview security

- Escaped link attribute delimiters and generated markup in the Markdown preview to prevent event-handler injection from crafted link URLs.
- Added Markdown security regression checks and included the existing favorites regression suite in CI.
- No database, API contract, environment, or dependency changes. Live deployment and Supabase integration were not tested.

## [2026-12-02] Instance-local appearance themes

- Added an opt-in Aurora palette with light and dark modes and reduced-motion support, preserving Original as the default.
- Added administrator-only publishing and per-tab preview, with separate instance-local storage so staging and production need not share their theme.
- Added storage tests and CI coverage. New optional environment variable: `DEVUTILS_THEME_FILE`; see `docs/SITE_THEME.md`. No database migration or new dependency. Actual browser, authorization, Supabase and staging deployment testing remain outstanding. Theme publishes are not in the Supabase audit log.

## [2026-12-02] Aurora visual redesign

- Redesigned the opt-in Aurora experience around a navy, violet and blue visual system, with a new responsive home, illustrated editor, search, tool shortcuts, glass navigation and shared tool surfaces.
- Preserved the Original theme, existing tool implementations, per-instance publishing and light/dark preference. Added reduced-motion-aware animation. Browser and staging visual validation remain required.

## [2026-12-02] Aurora Ocean refinements

- Replaced Aurora's purple accents with an ocean-blue and cyan palette, introduced a theme-specific code-mark logo, layered grid background and additional motion with reduced-motion support.
- Original theme, tool behavior, server APIs, environment and database are unchanged. Automated checks pass; browser and staging validation remain required.

## [2026-12-02] Aurora dark contrast refinement

- Fixed dark-mode body variables falling back to the original near-black background and refined navy surfaces, text and accent glow. Light Aurora and Original are unchanged.
- Automated checks passed; staging browser review remains required.

## [2026-12-02] Aurora graphite dark mode

- Replaced Aurora dark navy/cyan with graphite and amber, added motion and a dark-mode operations section linking to existing developer and DevOps tools. The light palette and Original theme are unchanged.
- Automated checks pass; browser/staging visual testing remains outstanding. No database, API, environment, or dependency changes.

## [2026-12-02] Aurora emerald dark mode

- Replaced the graphite/amber dark palette with forest emerald and green accents. Light Aurora and Original remain unchanged.
- Automated checks passed; staging browser review remains outstanding. No database, API, environment or dependency changes.

## [2026-12-02] Aurora navy refinement

- Restored Aurora's navy dark mode with more layered surfaces, restrained highlights and operations shortcuts; light Aurora and Original remain unchanged.
- Automated checks pass; staging browser review remains outstanding. No database, API, environment, or dependency changes.

## [2026-12-02] Current branch — complete manifest from 5369c4c

This manifest describes the cumulative branch diff, not all historical changes.
The production server has not been directly inspected or deployed from this workspace.

### ADDED
- `DEPLOYMENT.md` — current observed topology, production gate and recovery guidance; deployment documentation.
- `INSTALL.md` — actual install, test, build and registry commands; developer setup.
- `docs/SITE_THEME.md` — instance-specific theme configuration, limitations and verification; deployment/environment.
- `scripts/test-site-theme.mjs` — local theme storage and failure regression tests; testing.
- `server/site-theme.mjs` — validated, atomic instance-local theme persistence; server behavior.
- `src/components/aurora-home.tsx` — optional Aurora homepage and registered-tool shortcuts; frontend.
- `src/platform/site-theme.ts` — per-tab preview and published theme synchronization; frontend.

### UPDATED
- `.env.example` — documents optional instance-specific `DEVUTILS_THEME_FILE`; environment/deployment.
- `.github/workflows/ci.yml` — runs existing favorites and new theme tests; CI.
- `CHANGELOG.md` — append-only change history and this cumulative manifest; documentation.
- `PROJECT_STATUS.md` — records theme progress and unverified deployment gates; documentation.
- `README.md` — architecture and setup/deployment links; documentation.
- `UPDATE_MANIFEST.md` — records this branch's changes and verification status; documentation.
- `docs/GIT_AND_ROLLBACK.md` — warns that earlier Git/rollback commands are historical; recovery safety.
- `docs/IMPLEMENTATION_REPORT.md` — distinguishes earlier report from current verified scope; documentation.
- `package.json` — theme test script and Vite 7.3.8 patch upgrade; development dependencies.
- `package-lock.json` — lockfile refresh including security advisory fixes; dependency install and deployment.
- `scripts/verify.ts` — Markdown injection and operations shortcut regression checks; testing.
- `server/index.mjs` — public theme read and administrator-only theme publish endpoints; server/API/environment.
- `src/App.tsx` — switches homepage for selected theme and marks shared surfaces; frontend.
- `src/components/chrome.tsx` — scoped theme branding and chrome styling hooks; frontend.
- `src/components/ui.tsx` — scoped shared tool panel/button styling hooks; frontend.
- `src/index.css` — optional responsive Aurora light/dark styles and reduced-motion support; frontend.
- `src/lib/phase7-engine.ts` — escapes generated Markdown link attributes to prevent injection; security.
- `src/lib/routes.ts` — recognizes admin Appearance route; frontend navigation.
- `src/main.tsx` — initializes and refreshes published theme; frontend.
- `src/pages/admin.tsx` — private preview and admin publish controls; frontend/admin.

### DELETED / RENAMED
- None.

### DATABASE, CONFIGURATION AND VALIDATION
- No database migrations or auth provider changes in this cumulative diff.
- Optional `DEVUTILS_THEME_FILE` is instance-specific; publishing is disabled if unset. See `docs/SITE_THEME.md`.
- Before production, back up and compare the actual deployed files; staging and production share Supabase according to the operator. See `DEPLOYMENT.md`.
- `npm ci`, `npm audit` (zero known advisories at execution time), theme tests,
  server tests (237), favorites regression, verification suite (392), TypeScript
  and production build passed locally. Live Supabase, production parity, browser
  accessibility and end-to-end authorization remain unverified in this workspace.

## [2026-12-02] Tool management safety and accessibility

### UPDATED
- `server/lib.mjs` — prepares a complete prospective tool override and validates its routes without mutating persisted data; administration reliability.
- `server/index.mjs` — validates registered categories and prospective routes before writing, rather than deleting an existing override on validation failure; server/API behavior.
- `scripts/test-server.mjs` — adds regression checks for prospective invalid routes, preserved metadata and draft visibility; testing.
- `src/App.tsx` — adds tool-specific accessible favorite/pin names and shows controls on keyboard focus and small screens; accessibility.
- `src/components/chrome.tsx` — gives the appearance toggle an explicit accessible name; accessibility.
- `src/index.css` — respects reduced motion in both themes and shows favorite/pin controls on touch devices; accessibility.
- `CHANGELOG.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, `docs/IMPLEMENTATION_REPORT.md` — record scope, limitations and verification; documentation.

### ADDED / DELETED / RENAMED
- None. No database migrations, environment variables or dependencies changed.

### TESTS AND LIMITATIONS
- Server helper tests: 241 passed; theme storage, favorites regression, 392 verification checks, TypeScript, build and npm audit passed locally.
- Route prevalidation is not transactional across concurrent admin requests; the existing database slug constraint remains important. The server route and provider behavior still require isolated Supabase integration testing. No production deployment was performed.
