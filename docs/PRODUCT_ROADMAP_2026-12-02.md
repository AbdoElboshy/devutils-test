# Architecture and roadmap — decision proposal, not an implementation commitment

Date: 2026-12-02. Status: proposed; review before Gate 3. The product priority is
reliable, privacy-conscious developer/operations workflows, not maximum tool count.

## Operating gates

1. **Product & technical audit:** baseline in `PRODUCT_AUDIT_2026-12-02.md`;
   complete isolated RLS/auth and deployment verification. No broad rewrite.
2. **Architecture & roadmap:** review the choices below, define measurable
   acceptance criteria and approve one small milestone.
3. **Implementation:** one reviewable vertical slice at a time, explicit tests,
   change manifest and migrations if required.
4. **Staging & release:** isolated provider, security/privacy review, recovery
   rehearsal and user approval before production. Shared-Supabase staging is
   unsuitable for destructive integration tests.

## Priorities (impact / effort are estimates, not validated measurements)

| Order | Work | Impact / effort | Acceptance gate |
|---|---|---|---|
| P0 | Separate test Supabase; auth/session/RLS/admin/tenant integration tests and backup restore drill | High / M | Two synthetic users, cross-user denial, session/reset/role scenarios, no production writes. |
| P0 | Tool override atomicity, publish history, URL compatibility | High / M–L | Concurrent edit and import failure tests; no lost prior data; explicit stable route policy. Requires reviewed PostgreSQL transaction/migration if adopted. |
| P0 | Theme audit and instance storage operational controls | Medium / M | Admin-only publish logged without secrets, per-instance isolation, persistence and rollback tested. |
| P1 | Tool discovery, accessibility and dashboard | High / M | Keyboard/mobile/screen reader tests; realistic tasks and privacy-accurate labels. |
| P1 | Workflow contracts and reliable presets | High / M–L | Typed/versioned operations, compatibility checks, bounded inputs, deterministic test vectors, clear failure steps and no raw-input persistence by default. |
| P2 | Local-first troubleshooting playbooks | High / M | Start with deterministic error/log evidence, source citations and explicit uncertainty; never claim it is AI. Measure successful next-action selection without collecting raw inputs. |
| P2 | AI troubleshooter experiment | Uncertain / L | User demand validated first; explicit per-run consent, redaction/review, provider boundaries, cost/rate controls, retention rules and offline fallback. No secrets in prompts or logs. |
| P3 | API hardening then selected MCP and CLI adapters | Medium / L | Contract tests, atomic quotas, scoped tokens, safe allowlist and bounded execution; separate risk review before MCP. |
| P3 | Team workspace | High / L | Tenant isolation, invitation and revocation tests, roles, audit, quotas and migration/rollback; do not rely on hidden UI. |
| Later | Extension / enterprise / new billing packages | Uncertain / L | Evidence of demand, minimal permissions, pricing research, billing lifecycle and support readiness. Do not impose speculative restrictions. |

## Tool SDK and metadata boundaries

Keep executable implementations in a trusted, reviewed code registry. Introduce a
versioned operation manifest only after inventorying current operations: stable ID,
version, input/output schemas, size limits, capability/privacy declaration,
deterministic test vectors and explicit client/server execution location. An
admin may configure only allowlisted metadata and select a registered implementation;
no uploaded executable code or command execution. The website, workflows, CLI,
public API and eventual MCP should share the same contracts but each exposure has
its own access policy. Persist published/draft versions and audit history with
transactional validation; stable ID and redirect policy must precede slug edits.
Do not expose all operations merely because they appear in the registry.

## Database decision — AWS vs engine

AWS hosting and MySQL are separate choices. The current code and migrations rely
on PostgreSQL, Supabase APIs, Auth, `auth.users`, `auth.uid()` and RLS. RDS/Aurora
PostgreSQL is closer at the SQL level but is **not** a drop-in Supabase replacement:
Auth, PostgREST/API behavior, storage, policies, JWT verification, RLS claims,
roles, extensions, backup and operations must all be designed and tested. MySQL
is a larger redesign: SQL syntax, RLS/tenant isolation, transactions and auth
integration all need reimplementation and migration testing. Do not create a
migration or move data until goals, costs, security ownership and rollback are
agreed. Evaluate managed Supabase versus AWS-hosted PostgreSQL/Supabase versus a
new AWS service architecture with a proof of concept, data export/integrity and
cutover/rollback drills. Never move production credentials into test environments.

## API / UI proposal

No API or database change is proposed for the current audit. Next candidate is a
versioned, testable tool/operation contract shared by the existing API and local
workflow executor; preserve `/api/v1` compatibility. UI should focus on task-first
search, clear local/network labels, safe copy/export, accessible focus, and
personalization based on consent. Treat individual transformations, local
workflows and external network calls as different privacy boundaries.

## Release measures

For each phase define an owner and measurable outcomes: task completion and
search-to-tool success based on opted-in aggregated events; workflow completion
without collecting input; API error/quota metrics; accessibility checks; P95
performance from synthetic or consented telemetry; and restore time from a real
backup drill. Specify sample sizes before claiming improvement. Protect users from
telemetry that captures data they paste into tools.
