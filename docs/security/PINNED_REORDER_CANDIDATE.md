# Atomic pinned-tool reorder candidate

Status: **not installed, not deployed**. Test and production share one Supabase project. This is a candidate for separate review and explicit authorization, not an instruction to run SQL now.

The current deployed route deletes and recreates pins. A failure between those requests can lose data. The candidate server calls one `SECURITY INVOKER` RPC instead: it updates existing order values in one database statement, never inserts or deletes pins, and fails closed if the RPC is unavailable. A transport error is reported as an unknown outcome, not assumed to have rolled back. Pin/unpin concurrency is not fully serialized; users should refresh on an error.

`pinned-reorder-candidate.sql` creates a versioned function and grants execution to `authenticated`, with PUBLIC/anon denied. It relies on existing caller privileges, `auth.uid()`, and RLS; it does not grant table access or bypass policies. The script uses CREATE, not CREATE OR REPLACE, and aborts if the signature already exists. Installing the function does not itself modify pin rows; calling it changes their order.

## Gates before release

1. Independently inspect the current `pinned_tools` schema, RLS policies, grants, triggers, function namespace/ownership, and real PostgreSQL/PostgREST configuration. Check backup and recovery readiness. Do not install if the signature is already occupied or assumptions differ.
2. Test in a genuinely isolated Supabase project first, including two real authenticated accounts and an anonymous caller, cross-account IDs, partial lists, invalid inputs, privilege failures, simultaneous reorder/pin/unpin, timeout/uncertain outcomes, and statement rollback under a controlled failure. PGlite tests here are synthetic only.
3. Because the current staging and production share Supabase, obtain explicit approval before any shared-database change. Coordinate SQL, API and frontend deployment and record the reviewed function definition/grants and rollout version. Until the function is installed and API cache refreshed, the candidate route returns an error rather than using the unsafe fallback; pinning/unpinning remain separate.
4. Verify with disposable test accounts without deleting existing users' data, then independently inspect service health, pins and permissions. Paid checkout remains disabled.

Rollback planning: stop or disable callers first, confirm whether any reorder has committed, and preserve an export/backup of pin order before changes. A function removal should only be considered after reviewing dependencies and permissions and receiving explicit approval; it does not restore prior sort orders. Avoid reverting to the older delete/reinsert route without a separate mitigation. No SQL here has been applied to production.
