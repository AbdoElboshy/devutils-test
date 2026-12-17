# Pre-launch readiness: free release first

Status: in progress, not authorization to deploy. The operator says there are no
users and the production site is the pre-launch test environment. The production
application was reported healthy at `5e92593`; Aurora publication and final
browser verification were not independently observed. AWS MySQL is a separate
single EC2 instance, not connected to the app. Supabase remains the system of
record. Paddle account/configuration and existing subscriptions are unknown.

## 48-hour priority (time estimates are not guarantees)

1. **Safety and clarity:** audit live billing configuration without disclosing
   secrets; ensure no real payments or subscriptions are active before deploying
   the checkout quarantine. No environment setting enables legacy checkout in the
   candidate: config returns `configured: false` and webhooks return 503 instead
   of acknowledging events that were not processed. If any live subscriptions or
   pending payments exist, do not deploy until a recovery and reconciliation plan
   is approved; 503 delivery retries can expire. This is not a billing fix.
2. **Free launch on current backend:** verify login/signup, email confirmation,
   recovery, admin and ordinary-user permissions, tools/search/workflows, mobile
   and accessibility, rate limits, production origin and HTTPS; document failures.
   Admin publishing Aurora needs a final browser check. No fake plan or usage data.
3. **Recovery:** export and protect data, store an encrypted copy off-host and
   test restore in an isolated project. Existing raw pg_dump files are separately
   captured, not a consistent full restore, and exclude storage objects/settings.
4. **Operations and legal:** identify support contact, privacy policy and terms,
   incident contact, metrics/alerts, disk/expiry monitoring, AWS credit expiry and
   continuing costs. Owner supplies legal content; do not invent claims.
5. **Release candidate:** exact SHA, file manifest, dependencies audit, tests,
   verified backup, production smoke and rollback. User approval before public
   announcement and any new deployment, especially changes to billing.

## Longer work: MySQL and billing

MySQL favorites passed local synthetic integration on the user's MySQL 8.4 server;
connection TLS options were tested only as pure configuration. Remote TLS,
complete authorization, account deletion, migration reconciliation, other data
and backup restore are unfinished. Never switch production DB based on this.
Paddle requires seller onboarding approval, sandbox credentials and tests, trusted
server-side account mapping, atomic/idempotent and ordered webhook processing,
refund/cancellation support and provider reconciliation. No real charges before
these requirements are met. A two-day completion cannot be guaranteed.

## Verification status

The quarantine's HTTP tests mount the route on an isolated Express app, not the
full gateway or provider. They check config and a 503 webhook; they do not test
provider retries, auth, a deployed environment or subscription reconciliation.

## Live privilege review (operator-provided SQL results)

RLS was reported enabled on all public tables. However, `anon` and
`authenticated` both have TRUNCATE, REFERENCES and TRIGGER on `rate_limit_hits`,
`team_members`, `team_workflows` and `teams`. TRUNCATE is not governed by RLS:
this is a launch blocker. `docs/security/revoke-unsafe-table-privileges.sql` is a
manual, atomic, scoped candidate; not yet executed or tested against a PostgreSQL
server by this agent. Capture the live ACLs first, verify after application and
smoke test service-role operations. It deliberately preserves CRUD grants and
does not resolve unrelated issues. Recheck all privileges and default grants.

The live owner-mismatch query reported zero collection items with a different
parent owner. The observed INSERT/UPDATE RLS checks only the item's user ID, not
the parent owner; an authorization vulnerability is possible with a known foreign
collection ID. Reproduce using isolated synthetic users and inspect live FK and
constraints before implementing a policy fix. The profile plan-update privilege
result was not supplied. Paddle was reported sandbox-only, no real payments.

## Consolidated hardening candidate

`docs/security/prelaunch-hardening.sql` combines the remaining MAINTAIN and other
client table-grant removal on the four service-only tables with collection item
parent-ownership checks. It refuses unexpected policies, existing owner mismatch,
missing RLS, inherited client privileges or changed service-role CRUD grants.
`npm run test:prelaunch-sql` passed in an isolated PGlite PostgreSQL 19 synthetic
fixture including positive/negative RLS and atomic rollback. The live provider is
PostgreSQL 17.11: it has NOT been tested there, or against real Supabase roles.
Do not interpret policy presence checks as a substitute for a real two-user test.
SQL operator must save live policies/ACLs, run script on the correct project, and
verify the reported checks plus existing service operations. It is not an automatic
migration and database rollback needs an independently reviewed plan.

## Operator-reported live application

The operator ran `prelaunch-hardening.sql` against the shared Supabase project and
reported all three verification rows as true. The verification checks privilege
flags and policy names, not policy semantics or end-to-end behavior. The saved
prior ACL and policy definitions were supplied in the conversation. A real
cross-user authorization test, browser smoke for collections/favorites and service
operations remain required. Do not replay old grants or broad SQL to roll back.
