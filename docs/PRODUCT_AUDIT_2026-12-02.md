# DevUtils product and technical audit — preliminary baseline

Date checked: 2026-12-02 (UTC). Repository branch: `arena/abe03837-devutils-test`,
code revision inspected: `5e92593`; base: `5369c4cd16fc25fcec43dda4bba32634388ed33d`.
This is a scoped, evidence-linked baseline, not a completed penetration test,
production file inspection, customer research study, or live provider audit.

## Architecture and observed deployment

- React 19, TypeScript, Vite 7, Tailwind; code in `src/`. `vite.config.ts`
  builds a single HTML file; the last local build was 1,117,597 bytes, about
  319,158 bytes gzip measured locally, not a field performance measurement.
- Express 5 / Node 22 gateway in `server/index.mjs`, domain helpers in
  `server/lib.mjs`, versioned API in `server/api-v1.mjs`; Supabase Auth and
  PostgreSQL, schema/RLS in `supabase/migrations`. Browser account access uses
  gateway-backed HttpOnly sessions (`src/platform/auth.ts`, `server/index.mjs`).
- Operator reports Ubuntu EC2, Nginx/HTTPS, production service `devutils` at
  `127.0.0.1:3000` and `/opt/devutils/app`; staging service
  `devutils-staging-20261020` at port 3001, directory
  `/opt/devutils/staging-candidate-20261020`. User-reported staging and production
  share Supabase. Production `/api/health` returned 200; the tracked baseline
  comparison excluded secrets, generated files, extra files and permissions.
  No direct server or live schema access exists in this workspace.
- The generated registry merges code-defined tools (`src/lib/registry.ts`) with
  database metadata overrides (`server/lib.mjs`). Public output falls back to compiled metadata when the
  database is unavailable. Tools and operation contracts are distinct: not every
  tool is automatically a workflow or API operation.

## Feature inventory and gap classification

| Area | Classification | Evidence and boundary |
|---|---|---|
| Authentication | Partially verified | Signup/login/reset/cookie/session endpoints and origin/CSRF checks in gateway; real recovery, expiry, provider outage, cross-user isolation and deployed configuration remain unverified. |
| Discovery | Implemented, needs testing | Registry/search, filters, categories, related tools, command palette; browser accessibility and SEO route parity require tests. |
| Dashboard / favorites / collections | Partially implemented | Account and local/adaptive/HTTP repositories; favorites regression passes; isolated two-user/RLS and team behavior unverified. |
| Workflows / presets | Partially implemented | `src/platform/operations.ts`, `workflows.ts` actually execute registered steps; persistence/export/history exist. Contracts are operation-specific, not a universal visual automation engine. |
| Tools management | Partial | Registered implementation metadata, categories, import/export, history and role-protected routes exist. New executable code still requires development; new independent categories, generalized tool schemas, published URL redirects and full administrative transactionality not established. |
| Public API | Partial | `/api/v1` key hashes/scopes and operation/workflow endpoints, rate/quota and OpenAPI source exist; live end-to-end, concurrency/quota and contract coverage need review. It is not MCP. |
| Admin / analytics | Partial | Admin, usage/event summaries, feature flags, audit and health exist. Queries such as `analytics_events` and `usage_records` use `limit(20000)`; completeness, definitions and retention scheduling must be verified. No fabricated metric should be added. |
| Billing and teams | Partial | Team/member endpoints and Paddle webhook code exist; configuration, authorization, subscription lifecycle, isolation, transactional behavior and production wiring are not proven. |
| AI / MCP / extension / CLI / SDK | Not established | Existing deterministic error/log analyzers and operation registry are not an external AI assistant, an MCP server, browser extension, CLI or documented public SDK. |
| Aurora appearance | Implemented, incomplete operational controls | Admin preview and per-instance publish; per-instance file storage, no Supabase audit trail, single-instance assumption. Staging reported active; production not changed. |
| Security / QA | Partial | Unit tests, dependency audit and CI exist. No configured lint script, full browser/a11y or isolated provider integration suite. Cross-request tool edit prevalidation is not transactional. |

## Findings requiring attention

1. **Isolation / recovery — high:** staging and production reportedly share the
   database and identities. Do not run destructive auth/admin/RLS tests there.
   Establish a separate Supabase project, separate credentials, safe synthetic
   identities, and verified backup/restore before rollout. Treat credential
   exposure as unverified; if copying or disclosure is confirmed, rotate through
   the provider and replace each instance's secrets safely.
2. **Tools management — high:** prospective validation now happens before a
   single edit write, avoiding prior-override deletion on invalid routes. It is
   still a snapshot followed by a database write, not a transaction; concurrent
   edits/import/restore can produce races. Import explicitly reports partial
   success, rather than being atomic. URL redirects and schema-level route
   integrity need design and isolated testing.
3. **Billing / quota — high:** usage/rate checks and writes are separate
   operations (`server/api-v1.mjs`, `server/index.mjs`), so inspect concurrent
   overrun and retry/idempotency risks; admin plan changes can partially succeed
   before a later metadata/audit/ledger error. Verify with synthetic load before
   using quotas for financial or abuse guarantees.
4. **CSP / bundle — medium:** HTML nonce insertion rewrites one exact module script
   string in the built HTML. The current build worked and staging loaded, but add
   a fail-closed build/HTTP smoke test before changing Vite or bundling. The
   single-file output prevents ordinary code splitting; measure real user
   performance and preserve CSP behavior before changing it.
5. **Privacy / analytics — medium:** analytics is preference-gated in
   `src/lib/analytics.ts` and event payload is allowlisted in `server/lib.mjs`.
   Account usage is recorded separately. Test for input/token leakage and RLS;
   ensure event totals are not presented as complete when truncated. Confirm
   actual retention scheduling, not just existence of a SQL helper.
6. **Theme / accessibility — medium:** per-instance state has no integrated
   admin audit and requires persistent writable storage; multiple replicas need
   coordination. Keyboard/touch labels and reduced motion improved; contrast,
   screen reader, focus management and mobile interactions need actual tests.
7. **Production deployment — high:** the branch is not production; verify the
   actual `dist`, registry, config, overrides, permissions, data backup and
   service state. No migrations should be applied without inspecting real history.

## Validation to date

On Node 22.22.3 locally: `npm ci`, `npm audit` (zero known advisories at the time),
`npm run test:server` (241), `npm run test:site-theme`, `npm run test:favorites`,
`npx tsx scripts/verify.ts` (392), `npx tsc --noEmit`, `npm run build` passed.
Staging reported 241 server checks and the theme endpoint after deployment. No
browser automation, isolated Supabase/RLS integration, live staging admin edits,
production smoke suite or restore drill was run by this agent.

See `docs/PRODUCT_ROADMAP_2026-12-02.md` for the architecture decision and gates;
see `docs/research/2026-12-02.md` for sourced market research. No database,
provider, MCP, pricing or production change has been authorized by this document.
