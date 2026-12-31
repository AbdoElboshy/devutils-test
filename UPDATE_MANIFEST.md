# Update Manifest — corrected release candidate

## Appearance and privacy preference feedback — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/platform/contracts.ts`, `src/platform/http-repositories.ts`, `src/platform/privacy.ts`, `src/components/ui.tsx`, `src/pages/account.tsx`, `scripts/test-account-delete-ui.tsx`, `UPDATE_MANIFEST.md`. Added: `server/profile-theme.mjs`, `scripts/test-profile-theme.mjs`, `scripts/test-settings-preferences.tsx`. No dependency or schema changes; client and server must be deployed together.
- Account theme updates now touch only theme/timestamp on the authenticated user's existing profile rather than upserting stale profile fields. The endpoint validates expected account identity; absent profiles return 404 rather than being created. Local theme changes notify the rest of the UI. Browser storage or account update failures are reported separately and an observed account switch stops retries.
- If privacy preference storage fails, the chosen values remain active in this tab's memory and the UI warns they may reset on reload. Privacy copy no longer claims that saved workflow/preset configuration cannot contain sensitive information. Local privacy settings are not account-synced.
- Mock HTTP/UI tests cover identity mismatch, update field isolation, storage failure, partial remote failure and session change during CSRF retry. Synthetic Chromium smoke passed 72 route/viewport/theme combinations with limited axe checks on four routes; it does not cover the settings journey. An already-dispatched request may complete. Real provider RLS, cross-tab behavior, and storage persistence remain unverified. Not deployed.


## Account deletion identity check — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/platform/auth.ts`, `src/platform/contracts.ts`, `src/pages/account.tsx`, `UPDATE_MANIFEST.md`. Added: `server/account-delete.mjs`, `scripts/test-account-delete.mjs`, `scripts/test-account-delete-ui.tsx`. No dependency or schema changes; deploy client and server together.
- Deletion now requires the client to send the intended account ID, compared by the server to the authenticated session immediately before the provider call. Missing IDs return 400 and mismatches return 409 without requesting deletion; old clients cannot delete until updated. This does not grant authority to delete another account. The UI names the account in the confirmation, guards duplicate clicks and observed session changes, and reports uncertain outcomes instead of silently ignoring failures.
- Provider errors or transport failures can occur after a deletion was dispatched, so the result is explicitly uncertain; already-dispatched provider calls cannot be canceled. Deletion of Storage objects, backups and all dependent data has not been demonstrated; the UI no longer claims complete removal. Real Supabase, cross-tab and recovery tests remain required. This destructive operation was not run against real accounts.
- HTTP and UI tests use mock provider/session/CSRF fixtures, including session mismatch, duplicate click and delayed requests. Synthetic Chromium smoke passed 72 route/viewport/theme combinations and limited axe checks on four routes, not the deletion journey. These tests do not exercise real middleware or provider cascades. Not deployed.


## Profile account-switch protection — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `src/platform/contracts.ts`, `src/platform/http-repositories.ts`, `src/platform/auth.ts`, `src/pages/account.tsx`, `UPDATE_MANIFEST.md`. Added: `scripts/test-profile-scope.tsx`. No schema or dependency changes.
- Profile saves and avatar uploads now guard against observed session changes before dispatch, after CSRF initialization/retry, and between profile, metadata and email requests. Save/upload actions cannot run concurrently, the profile form is keyed by account, and uncertain or partially completed updates are disclosed. A changed observed session disables further actions in that form.
- An already-dispatched write can still complete; an unobserved cross-tab cookie change can escape this client-side guard. Server-side authorization, real multi-account and cross-tab tests remain essential. Updating profile, metadata and email remains non-atomic, and refreshing the page does not roll anything back. No production changes.
- Mocked UI/HTTP tests cover a switch while waiting for CSRF, switches during profile or avatar requests, suppression of subsequent writes, and a partial metadata failure. Synthetic Chromium smoke passed 72 route/viewport/theme combinations with limited axe checks on four routes; it does not cover this profile journey. These are not live provider or real browser concurrency tests.


## Team creation uncertainty and button labels — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/pages/account.tsx`, `src/components/ui.tsx`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`. Added: `server/team-create.mjs`, `scripts/test-team-create.mjs`. No schema or dependency changes; deploy server and client together.
- Team creation no longer deletes a newly created team when owner membership insertion fails or its result is uncertain. It reports uncertainty, gives a team reference when available, and advises checking and contacting support before retrying. Successful creation is not reported as failed solely on an audit exception. **This is not an atomic fix:** it can leave a team without owner membership, invisible to the normal roster; recovery requires investigation, not blind retry or deletion.
- Team-name input and create button have accessible names; the shared Btn component now forwards explicitly supplied `aria-label`, including the existing shared-workflow delete label and the new shared-collection delete label.
- Tests inject mocked plans, repositories, transport and audit failures and verify the UI warning. Synthetic Chromium smoke passed 72 route/viewport/theme combinations and limited axe checks on four routes; it does not include a team journey. No provider, real-account, concurrency or recovery test was performed. Team functionality remains unverified and should not be enabled on this basis. Not deployed.


## Team member and invitation lookup hardening — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `UPDATE_MANIFEST.md`. Added: `server/team-member-add.mjs`, `server/team-invitations-list.mjs`, `scripts/test-team-member-add.mjs`, `scripts/test-team-invitations-list.mjs`. No schema or dependency changes.
- Direct member add now checks team management permissions before looking up an email; only owners can add admins, and capacity is checked against the team owner's plan rather than the acting admin's. Duplicates return 409; uncertain insertion results tell users to inspect the roster. Successful inserts are not misreported as failed solely because a later audit call fails. This is an API behavior change for admins adding admins or having a different plan from the owner.
- Invitation lookup no longer silently converts provider, roster, or team lookup failures into an empty invitation list. Team invitation creation and acceptance remain quarantined.
- Capacity checks and insert are still separate, non-atomic operations: concurrent additions can exceed the limit. Existing already-dispatched requests cannot be canceled, and member creation has no consent workflow. Mock HTTP tests do not prove real authentication, PostgREST behavior, RLS, provider isolation or concurrency. Teams remain unverified; no deployment made.


## Team invitation and ownership quarantine — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/pages/account.tsx`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`. Added: `server/team-changes-unavailable.mjs`, `scripts/test-team-changes-unavailable.mjs`. No schema, dependency or environment changes. Deploy client and server together.
- Deliberate availability change: authenticated invitation creation, invitation acceptance and ownership transfers now return 503 without database writes. Existing invitations are not modified; they cannot be accepted while quarantined, can expire, and managers can still list or revoke them. The UI states the unavailable actions and no longer offers their controls. Already dispatched requests from an old server cannot be canceled. Existing team data is not repaired by this change.
- This is containment, not a transactional implementation or team launch approval. Re-enabling requires independently reviewed atomic database transitions with appropriate locking, authorization, invitation validity, capacity, concurrency and failure/recovery tests against real isolated Supabase accounts. Other team operations still require review, including direct membership and concurrent limits. The legacy `scripts/smoke-api-v1.mjs` expects these operations to succeed and is outdated; it also mutates accounts and must not be run against production.
- HTTP tests exercise the unavailable handlers and fixture auth middleware; React tests cover unavailable controls. They do not exercise the real production middleware, provider, cross-account RLS or live concurrency. Not deployed.


## Team load errors — 2026-12-02

- Modified: `src/pages/account.tsx`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`. No API, schema or dependency changes.
- Team view now waits for the required lists, reports a failed load with a retry rather than displaying failed requests as empty data, and hides team actions until loading succeeds. Manager-only invitation lists are not requested for ordinary members. A failed refresh warns that a previous action may have completed. Stale observed loads cannot update the unmounted view or dispatch follow-up collection-item requests.
- UI tests use mocked fetch and repositories to check failure, retry, member permissions for invitation-list loading, and unmount with a request pending. They do not prove real account-switch or backend authorization behavior. Existing in-flight requests cannot be canceled by this guard. Team features remain unverified and should not be enabled on this basis.


## Team copy safety candidate — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/pages/account.tsx`, `UPDATE_MANIFEST.md`. Added: `server/team-collection-copy.mjs`, `src/platform/team-workflow-copy.ts`, `scripts/test-team-collection-copy.mjs`, `scripts/test-team-workflow-copy.ts`. No schema or dependency changes. Deploy server and client together.
- Collection copy no longer clears existing personal collection items; an existing copy name is refused and partial or uncertain outcomes are reported. The UI explains retry considerations. Concurrent same-name exclusion depends on the actual database uniqueness constraint and requires real PostgREST testing.
- Workflow copies use freshly generated IDs and account-scoped repositories rather than intentionally upserting the shared ID. Existing saves remain upserts, not atomic create-only operations; a pre-read cannot exclude concurrent ID collisions. Team deletion, leaving and shared-workflow deletion now require confirmation. Duplicate actions and observed account changes are guarded, but requests already dispatched can finish.
- Tests are mocked, not real authentication, RLS, concurrency, provider or full team-journey tests. Ownership transfer and invitation acceptance remain multi-step and non-atomic; team load errors may still appear as empty lists. Do not enable teams based on this change. Not deployed.



## Safer local-to-account merge — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `src/platform/account-sync.ts`, `src/platform/index.ts`, `src/pages/account.tsx`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`. Added: `scripts/test-local-merge.ts`. No deleted files, dependencies, schema, API or environment changes.
- Merge now requires account-specific confirmation, blocks duplicate clicks, creates new workflow/preset IDs, remaps workflow favorites to copies, deduplicates repeated favorites/recent tools, and reports processed counts and uncertain partial outcomes. Local data is not deleted. Repeated merges can create additional copies and recent timestamps may change.
- The service observes auth identity/revision before and after each asynchronous operation, preventing later writes when it has observed an account switch. It cannot cancel an already dispatched request or guarantee detection of an unobserved cross-tab cookie change; real multi-account authorization remains essential. Copy IDs are checked against pre-read IDs but underlying upserts are not atomic create-only operations. Merge uses the previously added `/api/account/favorites/ensure` endpoint, so server and client must be deployed together.
- Mocked tests cover session changes, partial results, mapped references, duplicates and confirmation/duplicate-click behavior. Real accounts, multi-tab races, Supabase/RLS, full recovery and transactionality are not established. No production changes.


## Pinned-tool reorder candidate — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `scripts/test-ui-interactions.tsx`, `server/index.mjs`, `src/pages/account.tsx`, `UPDATE_MANIFEST.md`. Added: `server/pinned-reorder.mjs`, `scripts/test-pinned-reorder-http.mjs`, `scripts/test-pinned-reorder-sql.mjs`, `docs/security/pinned-reorder-candidate.sql`, `docs/security/PINNED_REORDER_CANDIDATE.md`. No deleted files or dependency changes.
- Replaces the gateway delete/reinsert reorder with a fail-closed call to a separately installed versioned RPC. The candidate SQL is SECURITY INVOKER, filters by `auth.uid()`, updates existing rows in one statement and does not delete/insert pins. The UI blocks duplicate reorder actions and offers refresh on uncertain outcomes. Pin and unpin endpoints are unchanged.
- IMPORTANT: SQL is only a candidate and has NOT been applied. Without it, this branch's reorder route returns an error; no unsafe fallback. Installing it is a shared-database change requiring independent schema/RLS/grant review, isolated real Supabase testing, explicit approval and a coordinated rollout. Existing already-dispatched operations and simultaneous pin/unpin remain concurrency considerations; do not claim full serialization.
- Tests: synthetic PGlite RLS, validation, other-account isolation and rollback on injected update failure; mocked HTTP success, invalid input, missing RPC and uncertain transport; React interaction tests. Not a real provider, real two-account, PostgREST, backup/restore or concurrency test. Production unchanged.


## Safer account import — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/pages/account.tsx`, `src/platform/account-sync.ts`, `src/platform/adaptive-repositories.ts`, `src/platform/contracts.ts`, `src/platform/http-repositories.ts`, `src/platform/local-repositories.ts`, `scripts/test-account-scope.ts`, `UPDATE_MANIFEST.md`. Added: `server/favorite-ensure.mjs`, `src/platform/account-portability.ts`, `scripts/test-favorite-ensure.mjs`, `scripts/test-account-import.ts`. No deleted files, dependency, schema or environment changes. New authenticated server endpoint: `POST /api/account/favorites/ensure`; deploy server and client together.
- Account import now checks the entire versioned file and size before writes, requires confirmation, creates workflows/presets as new IDs and remaps references to workflow copies, avoids duplicate favorites/pins, skips collections with existing names, and reports partial completion without automatic retries or rollback. Existing collection content is not replaced. Account changes stop subsequent operations; an already-dispatched request may still complete. Export warns that saved configuration may contain sensitive information.
- Favorite insertion for imports and local merge uses an idempotent insert with the existing `(user_id,kind,target_id)` uniqueness constraint instead of a toggle that could remove an existing favorite. Workflow/preset copy IDs are checked against a pre-read and use browser UUIDs, but the backing upsert is not an atomic create-only endpoint; concurrent writes and UUID collisions are not formally excluded.
- CI adds mocked repository/import and fake database HTTP tests. These do not exercise real Supabase RLS, PostgREST upsert privileges, concurrent real accounts, or complete data restoration; validate against disposable accounts and preserve backups before release. Import is not transactional. Not deployed.


## Session revocation and password-change outcomes — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `server/index.mjs`, `src/platform/contracts.ts`, `src/platform/auth.ts`, `src/pages/auth.tsx`, `src/pages/account.tsx`, `src/components/chrome.tsx`, `src/components/ui.tsx`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`. Added: `server/auth-session-actions.mjs`, `src/platform/auth-notice.ts`, `scripts/test-auth-session-actions.mjs`. No deleted files, dependencies, database schema or environment changes. The password endpoint now returns `allSessionsRevoked` in addition to its existing fields; deploy server and client together.
- Logout checks Supabase `setSession` and `signOut` error results instead of reporting success when the provider reports failure. After a confirmed password change the gateway returns a partial result if global sign-out cannot be confirmed, clears this browser's session cookies, and avoids incorrectly reporting that the password change failed. Login shows the warning even when sessionStorage is blocked. Sign-out UI errors are surfaced and messages acknowledge existing access tokens may remain valid until expiry.
- Local HTTP tests inject a fake auth provider and cover successful/failed logout, password update, failed global sign-out and audit errors. React tests cover warning display and storage fallback. Existing authentication middleware, real Supabase semantics, actual multi-device session invalidation and delivery remain unverified by these mocks; perform controlled real-account testing before production release. Not deployed.


## Account-switch stale response protection — 2026-12-02

- Modified: `.github/workflows/ci.yml`, `package.json`, `src/App.tsx`, `src/components/presets.tsx`, `src/components/ui.tsx`, `src/pages/account.tsx`, `src/pages/workflows.tsx`, `src/platform/adaptive-repositories.ts`, `src/platform/http-repositories.ts`, `src/platform/http.ts`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`. Added: `scripts/test-account-scope.ts`. No deleted files, dependency, database, server API or environment changes.
- Adaptive subscriptions now ignore callbacks from superseded bindings; favorites, recents, workflows, presets, pins and collections check account scope around mutations and refreshes. Dispatch is rechecked after CSRF initialization and before a retry. A change detected after a request was sent reports an uncertain result rather than claiming it failed or retrying automatically. Favorite/pin and preset failures now reach accessible UI feedback.
- Added mocked-HTTP tests for six repository types, delayed responses, pending CSRF, account changes before refresh and stale source callbacks; included in CI. Browser smoke uses synthetic accounts. These client guards are not a substitute for server authorization, cannot cancel an already-dispatched operation, and do not prove isolation or cross-tab timing with real provider sessions. Two-account live tests remain required. Not deployed.


## Authentication state correctness — 2026-12-02

- Modified: `src/platform/auth.ts`, `src/platform/auth-context.tsx`, `src/platform/contracts.ts`, `src/pages/auth.tsx`, `src/App.tsx`, `scripts/test-ui-interactions.tsx`, `scripts/test-browser-ui.mjs`, `UPDATE_MANIFEST.md`. No added/deleted files, dependencies, database, server API or environment changes.
- A signup awaiting email verification no longer emits a signed-in user or fabricates a placeholder account. Session lookups started before newer auth events cannot overwrite them; auth context refreshes also ignore stale results. Verify screen no longer claims unverified users are verified, forms reset between auth modes, and success messages avoid asserting unverified delivery or global session invalidation.
- Tests use synthetic responses and identities to exercise signup states and delayed-session races; local Chromium includes login, signup, and forgot-password page rendering at four widths in both themes. Existing limited axe audits remain scoped to the four previously listed routes. Live signup, recovery links, real session revocation, authorization and provider delivery require separately controlled end-to-end tests. Not deployed.


## API request builder reliability — 2026-12-02

- Modified: `src/pages/api-testing.tsx`, `scripts/test-ui-interactions.tsx`, `UPDATE_MANIFEST.md`; added: `src/lib/api-request.ts`. No deleted files, dependencies, database, API or environment changes.
- The request timeout now covers response body consumption as well as response headers. Browser storage failures no longer falsely report a request or environment saved, or remove a collection from the UI when deletion was not persisted. Storage status and request errors are announced.
- Tests simulate a stalled response body and blocked localStorage; no external endpoints, real account data or secrets are used. Full live CORS/server behavior and large-response resource limits remain untested. Not deployed.


## Workflow draft safety and privacy — 2026-12-02

- Modified: `src/pages/workflows.tsx`, `src/lib/workflow-history.ts`, `scripts/test-ui-interactions.tsx`, `scripts/verify.ts`, `UPDATE_MANIFEST.md`. No added/deleted files, dependency, database or API changes.
- Creating a new workflow while a saved workflow is selected now creates a distinct ID instead of overwriting the selected workflow. Edit-save failures retain the draft; duplicate saves are blocked while pending. Workflow action failures are shown rather than silently rejected; editor controls have accessible names.
- Corrected storage disclosure: signed-in workflows can sync to the account; local version snapshots include configuration. New run-history entries no longer persist exception messages, which can contain input. Existing browser history is not deleted or rewritten; the UI warns that older entries may contain details and offers its existing per-workflow Clear control.
- Regression tests use mocked repositories and browser fixtures, not production accounts. Real account synchronization, live authorization, screen-reader behavior, and a complete frontend audit remain outstanding. Not deployed.


## Mobile users and browser accessibility — 2026-12-02

- Modified: `src/pages/admin.tsx`, `src/pages/account.tsx`, `src/components/chrome.tsx`, `src/components/presets.tsx`, `src/components/ui.tsx`, `scripts/test-ui-interactions.tsx`, `package.json`, `package-lock.json`, `UPDATE_MANIFEST.md`. Added: `scripts/test-browser-ui.mjs`. No deletions, database, API or runtime environment changes; Playwright Core and axe-core are development dependencies.
- Users now display stacked details and visible actions on phones; desktop retains a table. Improved labels and scoped contrast issues detected during the review.
- Local Chromium smoke with synthetic API fixtures: six routes, four widths (320/375/768/1440), light and dark; search focus/Escape, account outside-click, mobile action visibility and confirmation dismissal. Automated axe WCAG-tagged checks ran on four routes at 320 and 1440 in both themes. To repeat, run a local Vite server and set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` before `UI_AXE=1 npm run test:browser-ui`. These are limited automated checks, not a full accessibility audit, screen-reader test, live authentication/authorization test or production validation.
- Local UI, server (241), verification (392), site-theme, favorites, billing quarantine, synthetic SQL, TypeScript and build passed; `npm audit --omit=dev` reported zero vulnerabilities. Not deployed; no production data modified.

## Tool safety and accessibility — 2026-12-02

- Modified: `server/lib.mjs`, `server/index.mjs`, `scripts/test-server.mjs`, `src/App.tsx`, `src/components/chrome.tsx`, `src/index.css`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, `docs/IMPLEMENTATION_REPORT.md`. No additions, deletions, migrations, environment or dependency changes. Server tests 241, verification 392, theme/favorites tests, TypeScript, build and npm audit passed. Concurrent updates and live Supabase/browser tests remain outstanding.


## Aurora navy refinement — 2026-12-02

- Modified: `src/index.css`, `src/pages/admin.tsx`, `docs/SITE_THEME.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, `CHANGELOG.md`. Added/deleted: none. No database, API, environment or dependency changes. Automated checks passed; staging visual review remains outstanding.


## Emerald dark mode — 2026-12-02

- Modified: `src/index.css`, `src/pages/admin.tsx`, `docs/SITE_THEME.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, `CHANGELOG.md`. Added/deleted files: none. No database, API, environment or dependency changes. Automated checks passed; staging browser review remains outstanding.


## Graphite dark mode — 2026-12-02

- Modified: `src/index.css`, `src/components/aurora-home.tsx`, `scripts/verify.ts`, `docs/SITE_THEME.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, `CHANGELOG.md`. Added/deleted files: none. No database, API, environment, or dependency changes. Automated checks passed; staging visual review is outstanding.


## Aurora dark refinement — 2026-12-02

- Modified: `src/index.css`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`. No added or deleted files, database, API, environment or dependency changes. Automated checks passed; staging browser review remains required.


## Aurora Ocean refinements — 2026-12-02

- Modified: `src/components/chrome.tsx`, `src/index.css`, `src/pages/admin.tsx`, `docs/SITE_THEME.md`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`. Added/deleted files: none. No database, API, environment or dependency changes. Automated checks pass; staging browser validation remains required.


## Aurora visual redesign — 2026-12-02

- Added: `src/components/aurora-home.tsx`. Modified: `src/App.tsx`, `src/components/chrome.tsx`, `src/components/ui.tsx`, `src/index.css`, `src/pages/admin.tsx`, `src/platform/site-theme.ts`, `docs/SITE_THEME.md`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`. Deleted: none. No database, API, environment, or dependency changes. Automated checks pass; visual and staging validation are outstanding.


## Appearance patch — 2026-12-02

- Added: `server/site-theme.mjs`, `src/platform/site-theme.ts`, `scripts/test-site-theme.mjs`, `docs/SITE_THEME.md`.
- Modified: `server/index.mjs`, `src/index.css`, `src/lib/routes.ts`, `src/main.tsx`, `src/pages/admin.tsx`, `package.json`, `.github/workflows/ci.yml`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`. Previous Markdown fix also modifies `src/lib/phase7-engine.ts` and `scripts/verify.ts`. Deleted: none.
- New same-origin endpoints: `GET /api/site-theme`, `GET` and `PUT /api/admin/site-theme` (admin required). New optional environment variable: `DEVUTILS_THEME_FILE`; unset disables publishing. No database or dependency changes.
- Automated checks pass; staging, browser, and live Supabase checks remain outstanding. Theme publications are not currently recorded in Supabase audit logs.


## Local security patch — 2026-12-02

- Modified: `src/lib/phase7-engine.ts`, `scripts/verify.ts`, `.github/workflows/ci.yml`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, `CHANGELOG.md`.
- Added/deleted files: none. Database migrations, API contracts, environment and dependencies: unchanged.
- Local verification passed: 391 verification checks, 237 server checks, favorites regression, TypeScript and production build. No live Supabase or deployment validation was performed.


Date: 2026-10-20
Status: awaiting dependency installation, full test/build verification, and staging review. Not deployed.

## Added files
- `AI_CONTEXT.md` — architecture and AI change rules.
- `PROJECT_STATUS.md` — current project state and deployment gates.
- `UPDATE_MANIFEST.md` — file-level release manifest.
- `PATCHING_AND_DEPLOYMENT.md` — local validation, staging, and production deployment sequence.
- `scripts/test-favorites.ts` — regression test for request deduplication, toggle refresh, and cache user-scope invalidation.
- `supabase/migrations/202610200001_audit_admin_actions.sql` — forward migration permitting the admin audit actions while preserving existing action values.

## Modified files
- `src/pages/account.tsx` — uses stable user ID dependency; avoids redundant auth refresh + explicit account reload after profile save.
- `src/platform/http-repositories.ts` — request cache and in-flight deduplication for favorites; cache scoped by user and protected against stale in-flight responses.
- `src/platform/adaptive-repositories.ts` — centralizes each adaptive repository's source subscription and clears old account data on identity/source change.
- `src/pages/admin.tsx` — clarifies the two required migrations and bootstrap warning in the health view.
- `server/index.mjs` — selects `revoked_at`, checks the admin record helper, maps tool fields to database columns, restricts category overrides to registered categories, records audit failures safely, validates writes for reorder/import, bulk-upserts tools, imports categories too, and checks all admin analytics queries for errors.
- `server/lib.mjs` — adds pure `isActiveAdminRecord` and DB-column mapping helpers, correctly maps `long_description` to the frontend's `longDescription`, and validates/imports category overrides instead of silently dropping them, and rejects duplicate import slugs before writing.
- `scripts/test-server.mjs` — adds admin record/revocation and category-import regression checks.
- `package.json` — adds `test:server` and `test:favorites` scripts.

## Database changes
- New forward migration `202610200001_audit_admin_actions.sql` adds `tool_config_changed` and `tool_visibility_changed` to the existing audit action constraint while preserving the prior values.
- Do not apply until the actual Supabase schema and migration history are inspected and a backup is available.

## API changes
- Admin reorder/import now return an error rather than reporting success when the Supabase write fails.
- Admin mutations return a clear error response with `saved: true` if the database write succeeded but audit insertion failed. The operator should inspect audit history before retrying.

## Environment changes
- None required by this patch.
- Keep production values in `/etc/devutils/devutils.env`.

## Dependency changes
- No new npm dependency intentionally added by these corrections. The package scripts use the existing `tsx` dev dependency.

## Deleted files
- None.

## Verification status
- `node scripts/test-server.mjs`: passed (78 tests).
- `node --check server/index.mjs`: passed.
- `node --check server/lib.mjs`: passed.
- `npm ci`: did not complete within the available command window.
- `npm run build`: not run successfully because `vite` was not installed after the interrupted install.
- The committed `scripts/test-favorites.ts`, `npx tsx scripts/verify.ts`, and `npx tsc --noEmit`: not yet independently executed because the candidate dependencies could not be installed in this environment. An equivalent runtime harness loaded the actual Favorites repository/adaptive source through the globally available TypeScript transpiler and passed shared-request, toggle-propagation, user-cache invalidation, and adaptive resubscription checks.
- Live Supabase migration/RLS tests: not executed.

## Deployment status
- No production files or live database were changed by this work.

## Current validation and dependency update — 2026-12-02

- Updated `.env.example`, `README.md`, `docs/GIT_AND_ROLLBACK.md`, `docs/IMPLEMENTATION_REPORT.md`, `package.json`, `package-lock.json`, `PROJECT_STATUS.md`, `UPDATE_MANIFEST.md`, and `CHANGELOG.md`; added `INSTALL.md` and `DEPLOYMENT.md`.
- Vite 7.3.8 and refreshed transitive dependencies resolve the advisories observed locally; `npm ci`, `npm audit`, theme/server/favorites/verification tests, TypeScript, and build passed. Stage the updated lockfile before production.
- See the complete cumulative file manifest in `CHANGELOG.md`. No migrations; optional per-instance theme file remains required for publishing. No direct production comparison or deployment was performed.

## Local billing signature slice (not deployed)

- `server/paddle-signature.mjs`: raw-body Paddle signature verification helper.
- `server/index.mjs`: webhook uses the helper; no entitlement logic changed.
- `scripts/test-paddle-signature.mjs`, `package.json`, `.github/workflows/ci.yml`: regression tests and CI.
- `docs/AWS_MYSQL_BILLING_PLAN.md`: migration and billing plan, known blockers.
- `docs/PRODUCT_AUDIT_2026-12-02.md`, `docs/PRODUCT_ROADMAP_2026-12-02.md`, `docs/research/2026-12-02.md`: audit, roadmap and research baseline.

This is not a complete payment integration or MySQL migration. No SQL migration,
configuration change, database copy, deployment, or live provider test was made.
Rollback of the code slice requires reverting these code/test changes as a unit;
provider-side and database state are not backed up or restored by that revert.

## Local MySQL favorites foundation (not wired or deployed)

- `server/mysql/migrations/001_favorites.sql`: candidate test-only MySQL schema.
- `server/mysql/favorites.mjs`: injected-pool, user-scoped repository.
- `scripts/test-mysql-favorites.mjs`, `package.json`, `.github/workflows/ci.yml`:
  fake-pool contract checks. This does not verify a real MySQL server, SQL dialect,
  collation, isolation, actual concurrency, TLS, time-zone handling, account
  deletion or HTTP authentication. No application endpoint uses this adapter.
  Rollback is removal of these files; no database changes have been applied.

## MySQL real-engine integration test preparation (not deployed)

- `scripts/test-mysql-integration.mjs`: integration tests requiring an empty,
  explicitly opted-in disposable `devutils_ci_favorites` database.
- `.github/workflows/ci.yml`: isolated MySQL 8.4 service job.
- `package.json`, `package-lock.json`: mysql2 test dependency and test command.
- `docs/AWS_MYSQL_BILLING_PLAN.md`: test scope and limitations.
- No real MySQL execution in this workspace; CI success remains unverified.

## MySQL connection safety groundwork (not deployed)

- `server/mysql/connection-config.mjs`, `scripts/test-mysql-config.mjs`: CA-backed
  TLS and hostname-verification options and unit tests; no connection is made.
- `server/mysql/favorites.mjs`, `scripts/test-mysql-favorites.mjs`,
  `scripts/test-mysql-integration.mjs`: canonicalize UUID case and regressions.
- `package.json`, `.github/workflows/ci.yml`, `docs/AWS_MYSQL_BILLING_PLAN.md`:
  test command, CI and status. No schema/data change; not wired to live routes.

## Billing launch safety candidate (not deployed)

- `server/billing-unavailable.mjs`, `server/index.mjs`: quarantine online checkout
  and return 503 for Paddle webhooks without acknowledging or mutating data.
  This intentionally disables existing checkout/webhook processing in this build;
  check for real provider activity and reconcile before deployment. Removing it
  would restore known-unsafe legacy processing, not fix billing.
- `src/pages/account.tsx`: accurately reports online checkout unavailable.
- `scripts/test-billing-unavailable.mjs`, `package.json`, `.github/workflows/ci.yml`:
  isolated HTTP regression and CI. `docs/LAUNCH_READINESS.md`: scope/gates.
- Local checks pass; no production release, provider E2E or database migration.

## Consolidated prelaunch database security candidate

- `docs/security/prelaunch-hardening.sql`: atomic guarded ACL and collection RLS
  hardening candidate, plus read-only verification. Not applied to Supabase.
- `scripts/test-prelaunch-sql.mjs`: synthetic PGlite tests for ACL isolation,
  cross-owner denial, idempotency and transactional rollback, not live Supabase.
- `package.json`, `package-lock.json`, `.github/workflows/ci.yml`: dev-only PGlite
  dependency and CI test. `docs/LAUNCH_READINESS.md`: limitations and gates.

## Aurora-only appearance and first paint

- `index.html`, `public/theme-init.js`: select Aurora in initial markup and apply
  the saved light/dark/system preference before paint; same-origin script works
  with the gateway CSP. Include the new file in the built `dist` deployment.
- `src/App.tsx`, `src/main.tsx`, `src/platform/site-theme.ts`,
  `src/components/chrome.tsx`, `src/pages/admin.tsx`: remove the old home/theme
  selection and legacy preview, retain light/dark preference. Shared baseline CSS
  remains because other pages and tools depend on it.
- `server/site-theme.mjs`: legacy stored `original` is read as Aurora without
  overwriting the file; attempts to publish the old theme are rejected.
- `scripts/test-site-theme.mjs`: tests legacy settings and first-paint preferences.
- Staging/browser verification is required before production; rollback needs the
  previous application build, including its corresponding `dist` assets.

## UI/UX first slice

- `src/components/chrome.tsx`: dismiss account disclosure on outside pointer,
  Escape (with focus return), route change and account change.
- `src/pages/admin.tsx`: padded responsive Users filters, readable role label,
  debounced search and stale-request protection.
- `src/pages/account.tsx`: persistent collection form labels and distinct
  loading/error/retry/empty states; no silent empty list on read errors.
- `src/pages/workflows.tsx`: confirm saved workflow deletion and report errors.
- `src/pages/api-testing.tsx`: warn that saved requests may contain secrets.
- The base branch lacked the already deployed Aurora-only `57dbe7f` changes;
  this slice includes those changes to avoid reverting production appearance.
- `scripts/verify.ts`: check disclosure semantics rather than claiming ARIA menu behavior.
- Browser, keyboard, mobile and real authenticated account checks remain required.

## CI registry resilience

- `.github/workflows/ci.yml`: start disposable MySQL 8.4 explicitly after trying
  Google mirror, AWS ECR and Docker Hub in order. The integration test still
  fails if no image is available or the database/test fails; no test is skipped.
  CI-only container uses loopback port 33306 and is removed after the job.

## UI/UX second slice

- `src/components/ui.tsx`, `src/pages/account.tsx`: synchronize a saved profile
  theme with the header in the same tab and when another tab changes its local
  preference; oversized avatar rejection no longer leaves the upload button busy.
- `scripts/test-ui-interactions.tsx`, `package.json`, `package-lock.json`,
  `.github/workflows/ci.yml`: jsdom interaction tests for menu dismissal, Escape
  focus, theme synchronization, and collection failure/retry. These are DOM tests,
  not real-browser layout, accessibility, or deployed Supabase tests. jsdom 31
  requires Node 22.22.2 or newer in the Node 22 line.
- `package.json`/lock: update `ws` to 8.23.4 after a new production advisory was
  reported. Review and test this dependency update along with the UI changes.

## UI/UX third slice

- `src/pages/account.tsx`: independently retain successful results when other
  account requests fail, gate affected sections with a retry instead of showing
  false empty data, and prevent stale responses crossing account changes. Account
  navigation now marks the current page. Requests still settle as a group; this
  does not address a request that never completes.
- Collections: filter tools by name and open known saved tools directly; retain
  explicit empty/error/loading states and do not change collection ownership.
- `scripts/test-ui-interactions.tsx`: cover isolated account failure, retry and
  empty-search behavior with mocked data. Live accounts and browser layout still
  require staging and real-user verification.

## UI/UX keyboard and dialog slice

- `src/components/ui.tsx`: shared modal focus containment, Escape handling and
  focus restoration; tool tabs move keyboard focus with arrows/Home/End.
- `src/components/chrome.tsx`: search dialog has a visible close control, starts
  focused, and uses keyboard navigation without trapping list options in Tab order.
- `src/pages/admin.tsx`: confirmation dialog receives focus handling, padding,
  mobile-height scrolling, and disables repeated submit/cancel during an action.
  Error copy avoids claiming that a failed request could not have changed state.
- `scripts/test-ui-interactions.tsx`: DOM-level keyboard/focus regression checks.
  Real browser, screen-reader, zoom and mobile testing are still required.

## Account resilience and API key feedback

- `src/pages/account.tsx`: account resources settle independently so a slow
  request no longer holds unrelated sections loading; failures remain scoped and
  stale account responses are ignored. Retry restarts the resource requests.
- API key creation preserves the one-time secret even if refreshing the key list
  fails, prevents accidental duplicate creation, reports clipboard/revoke errors,
  and requires an explicit acknowledgement before dismissing the secret.
- `scripts/test-ui-interactions.tsx`: mocked DOM tests for a slow unrelated
  request and one-time-key behavior after refresh/copy failures. No live API keys
  are created. Real browser, auth and backend integration tests remain required.

## Saved-item action feedback

- `src/pages/account.tsx`: account favorite actions and workflow/preset deletion
  have descriptive accessible names, visible request errors and guarded requests;
  workflow and preset deletion require confirmation.
- `scripts/test-ui-interactions.tsx`: mocked cancellation and deletion failure
  regression checks. Does not exercise the live backend.
