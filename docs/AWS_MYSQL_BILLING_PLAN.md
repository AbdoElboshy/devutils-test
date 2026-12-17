# AWS MySQL migration and real billing — execution plan

Status: planning and repository review, 2026-12-02. No AWS resources created,
data copied, database switched or payments enabled. The production system and
applied migrations have not been inspected by the agent.

## Recommendation and non-negotiable boundaries

Use an isolated **Amazon RDS for MySQL** test instance for application data,
while retaining Supabase Auth and existing user IDs initially. MySQL does not
replace Supabase Auth, Storage, PostgREST, PostgreSQL functions or RLS. The server
currently has approximately 174 `.from()` / `.rpc()` call sites, uses scoped
Supabase clients for user-authorized operations, service-role calls, Supabase
Auth administration and Storage avatars (`server/index.mjs`, `server/api-v1.mjs`).
A connection string swap is not a migration. Keeping Auth does not mean keeping
application data in Supabase forever; it is a staged identity decision that can
be revisited independently. Supabase Storage must remain available for existing
avatars until an independently tested storage migration is approved.

MySQL has no direct equivalent to the current PostgreSQL RLS policies. Every
MySQL access must go through a server-side authorization boundary using identity
validated by Supabase, parameterized queries, explicit owner/tenant filters and
least-privilege database credentials. Never accept a client-provided user or
organization ID as proof of authorization. Test two-user and cross-tenant denial,
admin restrictions, revocation, concurrent access and direct-object references
for every migrated domain. Do not drop existing RLS while old endpoints remain.

## Proposed test infrastructure — do not provision before cost approval

1. Confirm AWS account, EC2 region/VPC/subnets, budget and operational owner. No
   infrastructure credentials or secrets should be shared in chat.
2. Create a dedicated staging RDS MySQL instance, separate from any production
   target, in private subnets with public accessibility disabled. Database
   security-group ingress should allow TCP 3306 from the staging app's security
   group only, not the internet. Choose a supported engine version and small
   Single-AZ instance based on region, approved budget and actual availability.
3. Enable encryption at rest at creation, TLS with certificate verification in
   the application, automated backups/PITR, appropriate retention, monitoring,
   deletion protection as appropriate, maintenance window and a restore exercise.
   Create distinct migration and limited runtime database users; place secrets in
   approved server-side secret storage, never Git, logs or browser code.
4. Use synthetic users and synthetic data in the test environment. Isolate Auth
   too if testing destructive account changes. No shared production secret or
   shared production database access from the new test system.
5. Estimate instance, storage, backup, network and monitoring costs for the
   selected region before creation; free-tier eligibility is account-specific and
   must not be assumed. Creating a resource can incur costs even if idle.

Sources: AWS [RDS overview](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html),
[encryption](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Overview.Encryption.html),
[backups](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_WorkingWithAutomatedBackups.html).

## Migration sequence and safeguards

- **0 Inventory:** read-only schema and migration-history inventory from the real
  project, functions, triggers, grants, RLS, Storage, Auth settings, indexes,
  constraints, table sizes, untracked objects and dependent services. Compare to
  repository migrations; do not print credentials or customer rows. Identify a
  consistent backup and verify restoration before copying anything.
- **1 Foundation:** versioned MySQL schema and parameterized repositories,
  MySQL integration test environment, authorization service, metrics and a
  backend switch controlled server-side. No opportunistic broad SQL translation.
  Document mapping for UUIDs, timestamps/time zones, JSON, constraints, indexes,
  case/collation, upserts, transactions, PostgreSQL RPCs and deletes/cascades.
- **2 First slice:** migrate one low-risk domain, e.g. favorites, with synthetic
  data and contract/security tests; retain old implementation behind a switch.
  Test rollback and read/write parity without silently duplicating mutations.
- **3 Expand:** migrate profiles/admin, collections, workflows/presets, usage,
  API keys, teams, tool overrides, audit, billing and remaining domains as
  separately tested slices. Ensure dependent endpoints never mix incompatible
  sources of truth. Preserve API compatibility and existing tool execution.
- **4 Rehearse data transfer:** agree on a write-freeze window or design and test
  change-data-capture; a snapshot plus unrestricted concurrent writes loses data.
  Validate counts, ownership, checksums, important relationships and sampled
  authorized reads, and reconcile deletions and sensitive/secret fields. Test
  migrations on a sanitized dataset and document every transformation.
- **5 Cutover:** explicit approval after staged E2E and restore rehearsal.
  Freeze/drain writes and webhooks, take verified backups, do final sync, verify,
  switch and smoke-test. Maintain a documented recovery point and operator.
  After MySQL accepts writes, switching back to PostgreSQL without reverse-sync
  would lose changes; rollback requires a tested reverse migration or restore
  plus reconciliation and must account for payments accepted after cutover.

## Billing recommendation and blockers

Provisional choice: evaluate **Paddle first**, because the repository already has
an integration and Paddle acts as merchant of record. Its buyer-country list
includes Egypt, but buyer support is not proof that this business is eligible to
onboard or receive payouts. Verify seller legal country, product eligibility,
payout methods, currencies, fees, local payment support and account approval
with Paddle before choosing. Stripe is another option, but eligibility varies by
business country and product; its payout or tax country lists do not prove Stripe
account availability. Do not invent plan prices or promises. Sources:
[Paddle supported buyers](https://developer.paddle.com/concepts/sell/supported-countries-locales),
[Paddle pricing](https://www.paddle.com/pricing),
[Stripe global availability](https://stripe.com/global).

The existing integration is **not ready for real payments** (`server/index.mjs`
lines around `/api/billing/paddle/webhook`, `src/pages/account.tsx`):

- Event deduplication is inserted before processing. A failed processing attempt
  can be marked duplicate on retry; profile, subscription, auth metadata and
  ledger writes are not one atomic unit, and some errors are only logged.
- Events can arrive out of order, and unrecognized statuses currently default to
  active. Handle status and event types explicitly, no permissive default; order
  by provider state/sequence or reconcile against authoritative provider data.
- Checkout `customData.user_id` is supplied by the browser. A signed provider
  webhook establishes sender authenticity, not that client-supplied user mapping
  is trustworthy. Design a server-created, expiring checkout intent and verify
  provider-side customer/subscription/price mapping before granting access.
- Confirm cancellation timing, past-due policy, refunds/chargebacks, plan changes,
  customer self-service and taxes against the provider's documented behavior.
  Webhook retry, replay, concurrent delivery and recovery must be tested end-to-end.

Target architecture: provider-specific signature verification on raw bytes;
validated events durably recorded with processing status; transactional,
idempotent subscription/entitlement/ledger updates in one system of record;
outbox/retry for non-transactional side effects; reconciliation, alerts and
manual recovery. Use a server-trusted mapping for account and approved price.
Never collect card details directly; no secrets or raw sensitive payloads in logs.
Migrate billing only once a canonical data store and migration boundaries are
clear; do not claim an exact cross-system transaction across Auth and MySQL.

## Sandbox acceptance checklist

- Sandbox-only provider account, test prices and publicly reachable HTTPS test
  webhook, all wired to isolated staging data. No live secrets in staging.
- Create subscription, renew, change plan, cancel at end of period and immediately,
  failed payment/recovery, refund/chargeback as supported; verify provider state,
  entitlement, receipts, ledger and customer portal behavior.
- Invalid/stale signatures, duplicate deliveries, out-of-order events, crashes
  between writes, retry after failure, multiple concurrent events, unknown prices,
  account mismatch and forged client identifiers must fail safely and recover.
- Load/rate/quota and team permission boundaries tested; billing data retention,
  privacy, support processes and provider disclosures reviewed.
- Go live only after migration, billing and operational rehearsals pass, business
  onboarding and pricing are approved, and the user separately authorizes release.

## First local implementation slice

`server/paddle-signature.mjs` verifies exact raw request bytes, timestamp and one
of multiple HMAC signatures. The existing webhook uses it; deterministic tests
cover invalid/stale signatures and body tampering. This only verifies the sender:
it does not fix the other blockers above or make checkout safe for live use. The
existing 300-second tolerance is retained to avoid an unreviewed compatibility
change; Paddle documents a five-second default in its SDK, so review tolerance
and clock synchronization during sandbox testing. No MySQL backend or test RDS
has been created; no provider end-to-end tests have run.

## Favorites candidate (local only)

`server/mysql/migrations/001_favorites.sql` and `server/mysql/favorites.mjs`
provide a candidate MySQL 8 favorites slice. It is not wired to routes or a
production MySQL pool. `scripts/test-mysql-favorites.mjs` checks scoped SQL and
transaction/rollback paths with a fake pool; it does not prove database behavior.
Before use: test against a supported real MySQL version using an isolated DB,
including case and trailing-space collation semantics, UTC timestamp conversion,
simultaneous toggles from multiple connections, failure/recovery, two-user
isolation, actual route authentication, migration parity and account deletion.
There is no cross-database FK to Supabase Auth; account deletion and orphan
cleanup need a reliable, tested implementation before switching. Preserve the
existing Supabase routes and perform no backfill or cutover yet.

## Real-engine CI test added (not yet verified on a running server)

`scripts/test-mysql-integration.mjs` creates the candidate favorites schema only
in an explicitly named, empty, disposable database and checks isolation, binary
case distinction and concurrent toggles against MySQL. GitHub CI defines an
isolated MySQL 8.4 service. This test was **not run locally** because this
workspace has no MySQL server or container runtime; CI must pass before relying
on it. Never run it against staging or production. This test does not establish
TLS, authentication, account deletion, backup/restore or migration parity.

## MySQL TLS connection foundation

`server/mysql/connection-config.mjs` prepares mysql2 options for a future remote
connection, with a provisioned CA, hostname verification enabled explicitly,
TLS 1.2 minimum and no plaintext fallback. It requires a DNS hostname (not an IP)
matching a certificate SAN; DNS and certificate provisioning are still required.
It is not wired to application routes, and unit tests do not verify a real TLS
handshake. A local-socket test on the user's disposable MySQL 8.4 server at
commit `2933fce` passed isolation, case distinctions and concurrent toggles.
Production is still on Supabase. Re-test the subsequent UUID normalization change
against real MySQL; it was not included in that run.
