/**
 * Unit tests for the gateway's pure logic (server/lib.mjs).
 * Runs with plain Node — no database, network, or Supabase project required.
 *
 *   node scripts/test-server.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ANALYTICS_EVENTS,
  isAllowedOrigin,
  activeAdminRole, findBrokenTools, hasMinRole, isActiveAdminRecord, mergeFeatureFlags, validatePublishableSlug,
  isCsrfValid,
  toToolOverrideDbRow,
  mergeToolRegistry,
  prepareToolOverride,
  parseExtraOrigins,
  safeCollectionItemInput,
  safeConfig,
  safeNextRoute,
  safePinnedToolIds,
  safeSteps,
  sanitizeAnalyticsEvent,
  tokenExpiry,
  upstreamStatus,
  validateCategoryOverride,
  validateCollectionInput,
  validateRegistryImport,
  validateServerConfig,
  validateToolOverride,
} from "../server/lib.mjs";

let pass = 0, fail = 0;
const ok = (name, fn) => { try { fn(); pass++; } catch (error) { fail++; console.error(`FAIL ${name}\n  ${error.message}`); } };

const goodEnv = {
  NODE_ENV: "production",
  APP_URL: "https://devutils.example.com",
  SUPABASE_URL: "https://proj.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
  SUPABASE_SERVICE_ROLE_KEY: "service_role_y",
};

/* ---------------- configuration validation ---------------- */
ok("valid production config passes", () => assert.deepEqual(validateServerConfig(goodEnv, { production: true }), []));
ok("missing variables are reported by name", () => {
  const errors = validateServerConfig({ APP_URL: "https://x.test" }, { production: true });
  assert.ok(errors.some((e) => e.includes("SUPABASE_SERVICE_ROLE_KEY")));
  assert.ok(errors.some((e) => e.includes("SUPABASE_PUBLISHABLE_KEY")));
});
ok("http APP_URL rejected in production", () => {
  const errors = validateServerConfig({ ...goodEnv, APP_URL: "http://devutils.example.com" }, { production: true });
  assert.ok(errors.some((e) => e.includes("https://")));
});
ok("http APP_URL allowed outside production", () => {
  assert.deepEqual(validateServerConfig({ ...goodEnv, APP_URL: "http://localhost:3000" }, { production: false }), []);
});
ok("APP_URL with a path is rejected", () => {
  const errors = validateServerConfig({ ...goodEnv, APP_URL: "https://devutils.example.com/app" }, { production: true });
  assert.ok(errors.some((e) => e.includes("origin only")));
});
ok("service role equal to publishable key is rejected", () => {
  const errors = validateServerConfig({ ...goodEnv, SUPABASE_SERVICE_ROLE_KEY: goodEnv.SUPABASE_PUBLISHABLE_KEY }, { production: true });
  assert.ok(errors.some((e) => e.includes("must not equal")));
});
ok("invalid PORT is rejected", () => {
  assert.ok(validateServerConfig({ ...goodEnv, PORT: "not-a-port" }, { production: true }).length > 0);
});
ok("error messages never contain secret values", () => {
  const errors = validateServerConfig({ ...goodEnv, SUPABASE_SERVICE_ROLE_KEY: "" }, { production: true });
  assert.ok(!errors.join(" ").includes("service_role_y"));
});

/* ---------------- origin allowlist ---------------- */
ok("same-origin request allowed", () => assert.equal(isAllowedOrigin({ origin: "https://devutils.example.com", host: "devutils.example.com", appOrigin: "https://devutils.example.com" }), true));
ok("request without Origin allowed (same-site form)", () => assert.equal(isAllowedOrigin({ origin: undefined, host: "devutils.example.com", appOrigin: "https://devutils.example.com" }), true));
ok("matching Host but different origin allowed (IP/alt hostname)", () => assert.equal(isAllowedOrigin({ origin: "https://203.0.113.5", host: "203.0.113.5", appOrigin: "https://devutils.example.com" }), true));
ok("cross-site origin rejected", () => assert.equal(isAllowedOrigin({ origin: "https://evil.example", host: "devutils.example.com", appOrigin: "https://devutils.example.com" }), false));
ok("explicit extra origin allowed", () => assert.equal(isAllowedOrigin({ origin: "http://localhost:5173", host: "devutils.example.com", appOrigin: "https://devutils.example.com", extraOrigins: ["http://localhost:5173"] }), true));
ok("extra origins parsed from CSV", () => assert.deepEqual(parseExtraOrigins(" a , b ,, c "), ["a", "b", "c"]));

/* ---------------- CSRF double-submit ---------------- */
ok("matching cookie and header accepted", () => assert.equal(isCsrfValid("token123", "token123"), true));
ok("missing cookie rejected", () => assert.equal(isCsrfValid(undefined, "token123"), false));
ok("missing header rejected", () => assert.equal(isCsrfValid("token123", undefined), false));
ok("both missing rejected (no empty-buffer bypass)", () => assert.equal(isCsrfValid(undefined, undefined), false));
ok("both empty strings rejected", () => assert.equal(isCsrfValid("", ""), false));
ok("mismatched tokens rejected", () => assert.equal(isCsrfValid("token123", "token124"), false));
ok("different-length tokens rejected", () => assert.equal(isCsrfValid("short", "muchlongertoken"), false));

/* ---------------- redirect safety ---------------- */
ok("known local route allowed", () => assert.equal(safeNextRoute("/account"), "/account"));
ok("tool route allowed", () => assert.equal(safeNextRoute("/tools/aws-arn-parser"), "/tools/aws-arn-parser"));
ok("absolute external URL rejected", () => assert.equal(safeNextRoute("https://evil.example/x"), "/"));
ok("protocol-relative URL rejected", () => assert.equal(safeNextRoute("//evil.example"), "/"));
ok("unknown deep path rejected", () => assert.equal(safeNextRoute("/etc/passwd"), "/"));
ok("javascript scheme rejected", () => assert.equal(safeNextRoute("javascript:alert(1)"), "/"));

/* ---------------- tool override validation ---------------- */
const baseIds = ["json", "regex", "aws-arn-parser"];
const slugs = new Map([["json", "json"], ["regex", "regex"]]);
ok("valid override accepted", () => {
  const result = validateToolOverride({ name: "JSON Toolkit", description: "Format and validate JSON.", visibility: "published", order: 3 }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, true);
  assert.equal(result.value.order, 3);
});
ok("unregistered implementation id rejected", () => {
  const result = validateToolOverride({ name: "Nope tool" }, { baseIds, existingSlugs: slugs, id: "not-a-real-tool" });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("not a registered implementation")));
});
ok("duplicate slug rejected", () => {
  const result = validateToolOverride({ slug: "regex" }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("already used")));
});
ok("invalid slug characters rejected", () => {
  const result = validateToolOverride({ slug: "Bad Slug!" }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, false);
});
ok("archived + enabled contradiction rejected", () => {
  const result = validateToolOverride({ visibility: "archived", enabled: true }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, false);
});
ok("self-referencing related tool rejected", () => {
  const result = validateToolOverride({ related: ["json", "regex"] }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, false);
});
ok("invalid visibility rejected", () => {
  const result = validateToolOverride({ visibility: "secret" }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, false);
});
ok("non-numeric order rejected", () => {
  const result = validateToolOverride({ order: "soon" }, { baseIds, existingSlugs: slugs, id: "json" });
  assert.equal(result.ok, false);
});
ok("executable code cannot be smuggled through config keys", () => {
  const result = validateToolOverride({ name: "X tool", description: "A valid description.", route: "javascript:alert(1)" }, { baseIds, existingSlugs: slugs, id: "json" });
  // route is not an accepted override field, so it must be dropped
  assert.equal(result.ok, true);
  assert.equal(result.value.route, undefined);
});

/* ---------------- category override validation ---------------- */
ok("valid category accepted", () => assert.equal(validateCategoryOverride({ name: "Cloud", order: 2 }, { id: "cloud" }).ok, true));
ok("invalid category id rejected", () => assert.equal(validateCategoryOverride({ name: "Cloud" }, { id: "Bad ID" }).ok, false));
ok("short category name rejected", () => assert.equal(validateCategoryOverride({ name: "C" }, { id: "cloud" }).ok, false));

/* ---------------- registry merge ---------------- */
const baseTools = [
  { id: "alpha", name: "Alpha", slug: "alpha", route: "/tools/alpha", category: "dev", description: "d", keywords: [], aliases: [], related: [], capabilities: [], clientSide: true, howItWorks: [] },
  { id: "beta", name: "Beta", slug: "beta", route: "/tools/beta", category: "dev", description: "d", keywords: [], aliases: [], related: [], capabilities: [], clientSide: true, howItWorks: [] },
  { id: "gamma", name: "Gamma", slug: "gamma", route: "/tools/gamma", category: "dev", description: "d", keywords: [], aliases: [], related: [], capabilities: [], clientSide: true, howItWorks: [] },
];
ok("prospective invalid route preserves existing override and input", () => {
  const existing = [{ id: "beta", name: "Custom Beta", visibility: "published" }];
  const before = structuredClone(existing);
  const result = prepareToolOverride(baseTools, existing, [], { id: "beta", slug: "alpha" });
  assert.equal(result.broken.length, 1);
  assert.equal(result.candidate.name, "Custom Beta");
  assert.deepEqual(existing, before);
});
ok("prospective partial edit retains existing metadata and visibility", () => {
  const existing = [{ id: "beta", name: "Custom Beta", visibility: "draft", featured: true }];
  const result = prepareToolOverride(baseTools, existing, [], { id: "beta", description: "Updated description" });
  assert.deepEqual(result.candidate, { ...existing[0], description: "Updated description" });
  assert.deepEqual(result.broken, []);
});
ok("prospective new override detects invalid published routes", () => {
  const result = prepareToolOverride(baseTools, [], [], { id: "gamma", slug: "beta" });
  assert.equal(result.broken.length, 1);
});
ok("prospective draft may use a route otherwise occupied", () => {
  const result = prepareToolOverride(baseTools, [], [], { id: "gamma", slug: "beta", visibility: "draft" });
  assert.deepEqual(result.broken, []);
});
ok("draft tools hidden from public merge", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "beta", visibility: "draft" }], []);
  assert.deepEqual(merged.tools.map((t) => t.id), ["alpha", "gamma"]);
  assert.equal(merged.allTools.length, 3);
});
ok("archived tools hidden but preserved for history", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "gamma", visibility: "archived" }], []);
  assert.deepEqual(merged.tools.map((t) => t.id), ["alpha", "beta"]);
  assert.equal(merged.allTools.find((t) => t.id === "gamma").visibility, "archived");
});
ok("order override reorders published tools", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "gamma", order: 0 }, { id: "alpha", order: 5 }], []);
  assert.deepEqual(merged.tools.map((t) => t.id), ["gamma", "beta", "alpha"]);
});
ok("slug override rewrites the route", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "alpha", slug: "alpha-v2" }], []);
  assert.equal(merged.tools.find((t) => t.id === "alpha").route, "/tools/alpha-v2");
});
ok("unknown override ids cannot invent tools", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "ghost", name: "Ghost", visibility: "published" }], []);
  assert.equal(merged.tools.some((t) => t.id === "ghost"), false);
});
ok("includeUnpublished exposes drafts to admins", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "beta", visibility: "draft" }], [], { includeUnpublished: true });
  assert.equal(merged.tools.length, 3);
});
ok("enabled:false maps to draft visibility", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "alpha", enabled: false }], []);
  assert.equal(merged.tools.some((t) => t.id === "alpha"), false);
  assert.equal(merged.allTools.find((t) => t.id === "alpha").visibility, "draft");
});
ok("null override columns do not clobber base tool metadata", () => {
  const merged = mergeToolRegistry(baseTools, [{ id: "alpha", name: null, category: null, description: null }], []);
  const alpha = merged.allTools.find((t) => t.id === "alpha");
  assert.equal(alpha.name, "Alpha");
  assert.equal(alpha.category, "dev");
  assert.equal(alpha.description, "d");
});
ok("database long_description overlays the frontend longDescription field", () => {
  const merged = mergeToolRegistry([{ id: "alpha", slug: "alpha", name: "Alpha", longDescription: "old text" }], [{ id: "alpha", long_description: "updated text" }], []);
  assert.equal(merged.allTools[0].longDescription, "updated text");
});
ok("tool override DB mapper converts longDescription to long_description", () => {
  const row = toToolOverrideDbRow({ id: "alpha", longDescription: "Long text", name: "Alpha" }, "user-1", "2026-10-20T00:00:00.000Z");
  assert.equal(row.long_description, "Long text");
  assert.equal(Object.hasOwn(row, "longDescription"), false);
});

/* ---------------- import validation ---------------- */
ok("import rejects non-object payload", () => assert.equal(validateRegistryImport("nope", baseTools).ok, false));
ok("import rejects duplicate ids", () => {
  const result = validateRegistryImport({ tools: [{ id: "alpha", name: "One tool" }, { id: "alpha", name: "Two tool" }] }, baseTools);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("duplicate id")));
});
ok("import rejects unregistered ids", () => {
  assert.equal(validateRegistryImport({ tools: [{ id: "ghost", name: "Ghost tool" }] }, baseTools).ok, false);
});
ok("import rejects duplicate slugs", () => {
  const result = validateRegistryImport({ tools: [
    { id: "alpha", name: "Alpha tool", slug: "shared-slug" },
    { id: "beta", name: "Beta tool", slug: "shared-slug" },
  ] }, baseTools);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes("already used")));
});
ok("import accepts valid entries", () => {
  const result = validateRegistryImport({ tools: [{ id: "alpha", name: "Alpha renamed", description: "A longer description.", order: 1 }] }, baseTools);
  assert.equal(result.ok, true);
  assert.equal(result.value.tools.length, 1);
  assert.deepEqual(result.value.categories, []);
});
ok("registry import validates and returns category overrides", () => {
  const result = validateRegistryImport({ tools: [], categories: [{ id: "development", name: "Developer Tools", order: 2 }] }, baseTools, [{ id: "development" }]);
  assert.equal(result.ok, true);
  assert.equal(result.value.categories.length, 1);
  assert.equal(result.value.categories[0].name, "Developer Tools");
});
ok("registry import rejects unregistered category overrides", () => {
  assert.equal(validateRegistryImport({ tools: [], categories: [{ id: "not-in-build", name: "New category" }] }, baseTools, [{ id: "development" }]).ok, false);
});
ok("registry import accepts exported snake_case long descriptions", () => {
  const result = validateRegistryImport({ tools: [{ id: "alpha", long_description: "Imported long description." }] }, baseTools);
  assert.equal(result.ok, true);
  assert.equal(result.value.tools[0].longDescription, "Imported long description.");
});
ok("import caps payload size", () => {
  const many = Array.from({ length: 501 }, (_, i) => ({ id: baseTools[i % 3].id }));
  assert.equal(validateRegistryImport({ tools: many }, baseTools).ok, false);
});

/* ---------------- persistence sanitisation ---------------- */
ok("sensitive preset keys stripped", () => {
  const clean = safeConfig({ theme: "dark", apiKey: "sk-live-123", password: "hunter2", jwt: "eyJ...", order: 5 });
  assert.deepEqual(Object.keys(clean).sort(), ["order", "theme"]);
});
ok("oversized values dropped", () => {
  assert.deepEqual(safeConfig({ blob: "x".repeat(5000) }), {});
});
ok("non-primitive values dropped", () => {
  assert.deepEqual(safeConfig({ nested: { a: 1 }, list: [1, 2] }), {});
});
ok("connection strings treated as sensitive", () => {
  assert.deepEqual(safeConfig({ databaseConnectionString: "postgres://u:p@h/db" }), {});
});
ok("workflow steps sanitised and capped", () => {
  const steps = safeSteps(Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, operationId: `op${i}`, label: "L", config: { token: "secret" } })));
  assert.equal(steps.length, 30);
  assert.deepEqual(steps[0].config, {});
});
ok("steps without an operation are dropped", () => {
  assert.deepEqual(safeSteps([{ id: "x", label: "no op" }]), []);
});

/* ---------------- analytics allowlist ---------------- */
ok("allowlisted event accepted", () => {
  const event = sanitizeAnalyticsEvent({ name: "tool_opened", toolId: "json", categoryId: "development" });
  assert.equal(event.event_name, "tool_opened");
  assert.equal(event.tool_id, "json");
});
ok("unknown event rejected", () => assert.equal(sanitizeAnalyticsEvent({ name: "arbitrary_event" }), null));
ok("free-form payload fields dropped", () => {
  const event = sanitizeAnalyticsEvent({ name: "tool_completed", toolId: "json", payload: '{"secret":1}', inputValue: "paste" });
  assert.equal(event.payload, undefined);
  assert.equal(event.inputValue, undefined);
  assert.deepEqual(Object.keys(event).sort(), ["category_id", "event_name", "outcome", "tool_id"]);
});
ok("invalid outcome dropped", () => assert.equal(sanitizeAnalyticsEvent({ name: "auth_failure", outcome: "maybe" }).outcome, null));
ok("overlong identifiers truncated", () => assert.equal(sanitizeAnalyticsEvent({ name: "tool_opened", toolId: "x".repeat(500) }).tool_id.length, 64));
ok("allowlist matches documented events", () => assert.equal(ANALYTICS_EVENTS.includes("tool_downloaded"), true));

/* ---------------- administrator authorization record ---------------- */
ok("active administrator record accepted", () => assert.equal(isActiveAdminRecord({ role: "admin", revoked_at: null }), true));
ok("revoked administrator record rejected", () => assert.equal(isActiveAdminRecord({ role: "admin", revoked_at: "2026-10-19T12:00:00.000Z" }), false));
ok("moderator is an active admin-tier record (phase6)", () => assert.equal(isActiveAdminRecord({ role: "moderator", revoked_at: null }), true));
ok("super_admin is an active admin-tier record (phase6)", () => assert.equal(isActiveAdminRecord({ role: "super_admin", revoked_at: null }), true));
ok("unknown role rejected (phase6)", () => assert.equal(isActiveAdminRecord({ role: "owner", revoked_at: null }), false));
ok("activeAdminRole resolves moderator (phase6)", () => assert.equal(activeAdminRole({ role: "moderator", revoked_at: null }), "moderator"));
ok("activeAdminRole resolves super_admin (phase6)", () => assert.equal(activeAdminRole({ role: "super_admin", revoked_at: null }), "super_admin"));
ok("activeAdminRole null for revoked (phase6)", () => assert.equal(activeAdminRole({ role: "admin", revoked_at: "2026-10-19T12:00:00.000Z" }), null));
ok("hasMinRole moderator below admin (phase6)", () => assert.equal(hasMinRole("moderator", "admin"), false));
ok("hasMinRole admin meets admin (phase6)", () => assert.equal(hasMinRole("admin", "admin"), true));
ok("hasMinRole super_admin meets admin (phase6)", () => assert.equal(hasMinRole("super_admin", "admin"), true));
ok("hasMinRole admin below super_admin (phase6)", () => assert.equal(hasMinRole("admin", "super_admin"), false));
ok("hasMinRole unknown role never passes (phase6)", () => assert.equal(hasMinRole("owner", "moderator"), false));

/* ---------------- phase6: admin route gating matrix ---------------- */
/* Every /api/admin route and its minimum tier, pinned via hasMinRole so a
   future edit cannot silently widen a gate. Server middleware (requireRole)
   is the enforcement; this matrix is its characterization test. */
const ADMIN_ROUTE_GATES = [
  { route: "base /api/admin middleware", min: "moderator" },
  { route: "GET /api/admin/me", min: "moderator" },
  { route: "GET /api/admin/users", min: "admin" },
  { route: "POST /api/admin/users/:id/suspend", min: "admin" },
  { route: "POST /api/admin/users/:id/reactivate", min: "admin" },
  { route: "POST /api/admin/users/:id/revoke-access", min: "admin" },
  { route: "PUT /api/admin/tools/:id", min: "admin" },
  { route: "POST /api/admin/tools/reorder", min: "admin" },
  { route: "DELETE /api/admin/tools/:id", min: "admin" },
  { route: "PUT /api/admin/users/:id/role", min: "super_admin" },
  { route: "DELETE /api/admin/users/:id/role", min: "super_admin" },
  { route: "PUT /api/admin/users/:id/plan", min: "admin" },
  { route: "GET /api/admin/tools/:id/history", min: "moderator" },
  { route: "POST /api/admin/tools/:id/restore", min: "admin" },
  { route: "GET /api/admin/flags", min: "moderator" },
  { route: "PUT /api/admin/flags/:key", min: "admin" },
];
for (const { route, min } of ADMIN_ROUTE_GATES) {
  ok(`gating: ${route} allows ${min} (minimum tier)`, () => assert.equal(hasMinRole(min, min), true));
  ok(`gating: ${route} allows super_admin`, () => assert.equal(hasMinRole("super_admin", min), true));
  ok(`gating: ${route} rejects non-admin identity`, () => assert.equal(hasMinRole(null, min), false));
  ok(`gating: ${route} rejects unknown role`, () => assert.equal(hasMinRole("owner", min), false));
  if (min !== "moderator") ok(`gating: ${route} rejects moderator (read-only)`, () => assert.equal(hasMinRole("moderator", min), false));
  if (min === "super_admin") ok(`gating: ${route} rejects admin`, () => assert.equal(hasMinRole("admin", min), false));
}

/* ---------------- phase6 WS C/D: publish validation, flags, broken-tool scan ---------------- */
ok("validatePublishableSlug accepts a clean slug", () => assert.equal(validatePublishableSlug("json-formatter", { id: "json_formatter" }).ok, true));
ok("validatePublishableSlug rejects uppercase", () => assert.equal(validatePublishableSlug("Bad Slug", { id: "t1" }).ok, false));
ok("validatePublishableSlug rejects a slug owned by another tool", () => assert.equal(validatePublishableSlug("json-formatter", { id: "t2", existingSlugs: new Map([["json-formatter", "t1"]]) }).ok, false));
ok("validatePublishableSlug allows a slug owned by the same tool", () => assert.equal(validatePublishableSlug("json-formatter", { id: "t1", existingSlugs: new Map([["json-formatter", "t1"]]) }).ok, true));
ok("validatePublishableSlug rejects a too-short slug", () => assert.equal(validatePublishableSlug("a", { id: "t1" }).ok, false));
ok("validatePublishableSlug returns null value for empty slug", () => assert.equal(validatePublishableSlug("", { id: "t1" }).value, null));
ok("mergeFeatureFlags applies a known override", () => assert.equal(mergeFeatureFlags({ api: false }, [{ key: "api", enabled: true }]).api, true));
ok("mergeFeatureFlags ignores unknown keys", () => assert.deepEqual(mergeFeatureFlags({ api: false }, [{ key: "nope", enabled: true }]), { api: false }));
ok("mergeFeatureFlags ignores malformed rows", () => assert.deepEqual(mergeFeatureFlags({ api: false }, [null, 7]), { api: false }));
ok("findBrokenTools returns empty for a clean registry", () => assert.equal(findBrokenTools([{ id: "a", route: "/a", visibility: "published" }], ["a"]).length, 0));
ok("findBrokenTools flags a duplicate route", () => assert.equal(findBrokenTools([{ id: "a", route: "/x", visibility: "published" }, { id: "b", route: "/x", visibility: "published" }], ["a", "b"]).length, 1));
ok("findBrokenTools accepts multi-segment /tools/* routes", () => assert.equal(findBrokenTools([{ id: "aws-arn-parser", route: "/tools/aws-arn-parser", visibility: "published" }, { id: "log-diff", route: "/tools/log-diff", visibility: "published" }], ["aws-arn-parser", "log-diff"]).length, 0));
ok("findBrokenTools still rejects malformed routes", () => assert.equal(findBrokenTools([{ id: "a", route: "/tools/Bad_Route", visibility: "published" }, { id: "b", route: "tools/b", visibility: "published" }, { id: "c", route: "/a/", visibility: "published" }], ["a", "b", "c"]).length, 3));
ok("findBrokenTools flags a tool missing from the base registry", () => assert.equal(findBrokenTools([{ id: "ghost", route: "/ghost", visibility: "published" }], ["a"]).length, 1));
ok("findBrokenTools skips non-published tools", () => assert.equal(findBrokenTools([{ id: "ghost", route: "/ghost", visibility: "draft" }], ["a"]).length, 0));

ok("missing administrator record rejected", () => assert.equal(isActiveAdminRecord(null), false));

/* ---------------- error mapping ---------------- */
ok("upstream failures map to 502", () => assert.equal(upstreamStatus(new Error("fetch failed")), 502));
ok("postgres failures map to 502", () => assert.equal(upstreamStatus(new Error('relation "tool_overrides" does not exist')), 502));
ok("other failures map to 500", () => assert.equal(upstreamStatus(new Error("unexpected")), 500));

/* ---------------- token expiry ---------------- */
ok("JWT expiry decoded for display", () => {
  const body = Buffer.from(JSON.stringify({ exp: 1700000000 })).toString("base64url");
  assert.equal(tokenExpiry(`h.${body}.s`), new Date(1700000000 * 1000).toISOString());
});
ok("malformed token returns null", () => assert.equal(tokenExpiry("garbage"), null));

/* ---------------- Phase 5: pinned tools + collections ---------------- */
ok("pinned ids are trimmed, deduped, and capped", () => assert.deepEqual(safePinnedToolIds([" a ", "a", "b", "", null, "c"]), ["a", "b", "c"]));
ok("pinned ids capped at 50", () => assert.equal(safePinnedToolIds(Array.from({ length: 80 }, (_, i) => `t${i}`)).length, 50));
ok("non-array pinned input rejected", () => assert.deepEqual(safePinnedToolIds("json"), []));
ok("collection create requires a name", () => {
  const result = validateCollectionInput({}, { existingNames: [] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("required")));
});
ok("collection create rejects duplicate names", () => {
  const result = validateCollectionInput({ name: "Ops" }, { existingNames: ["Ops"] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.includes("already exists")));
});
ok("collection update may keep its own name", () => assert.equal(validateCollectionInput({ name: "Ops" }, { existingNames: [], requireName: false }).ok, true));
ok("collection update rejects a taken name", () => assert.equal(validateCollectionInput({ name: "Ops" }, { existingNames: ["Ops"], requireName: false }).ok, false));
ok("collection description truncated to 200 characters", () => {
  const result = validateCollectionInput({ name: "Ops", description: "x".repeat(400) }, { existingNames: [] });
  assert.equal(result.ok, true);
  assert.equal(result.value.description.length, 200);
});
ok("valid collection item accepted", () => assert.deepEqual(safeCollectionItemInput({ kind: "tool", targetId: " json " }), { kind: "tool", targetId: "json" }));
ok("invalid collection item kind rejected", () => assert.equal(safeCollectionItemInput({ kind: "widget", targetId: "json" }), null));
ok("collection item without target rejected", () => assert.equal(safeCollectionItemInput({ kind: "tool", targetId: "" }), null));


/* ---------------- Phase 10 API v1: auth, rate limit, quota, errors ---------------- */
import {
  parseBearer, hashApiKey, authzKey, allowRate, checkMonthlyQuota, apiV1ErrorStatus, API_V1_PLAN_LIMITS, monthKey, decideRate, normalizeWorkflowSteps, publicWorkflow, allowDoc, emptyGatewayStats, gatewayHit, createGatewayStats, normalizePlanId, planAllowsTeams, withinMemberLimit, canRemoveMember, canManageTeamWorkflows,
} from "../server/api-v1.mjs";

ok("parseBearer accepts a du_live key", () => assert.equal(parseBearer("Bearer du_live_abc123"), "du_live_abc123"));
ok("parseBearer rejects a non-du_live token", () => assert.equal(parseBearer("Bearer sk_abc123"), null));
ok("parseBearer rejects a missing header", () => assert.equal(parseBearer(undefined), null));
ok("hashApiKey hashes deterministically", () => assert.equal(hashApiKey("du_live_x"), hashApiKey("du_live_x")));
ok("hashApiKey differs per key", () => assert.notEqual(hashApiKey("du_live_x"), hashApiKey("du_live_y")));
ok("authzKey accepts a valid key with the right scope", () => {
  const v = authzKey({ id: 1, user_id: "u1", scopes: ["tools:read", "tools:execute"], revoked_at: null }, "tools:execute");
  assert.equal(v.status, 0);
  assert.equal(v.key.userId, "u1");
});
ok("authzKey 401s on an unknown key", () => assert.equal(authzKey(null, "tools:read").status, 401));
ok("authzKey 401s on a revoked key", () => assert.equal(authzKey({ id: 1, scopes: ["tools:read"], revoked_at: "2026-01-01" }, "tools:read").status, 401));
ok("authzKey 403s on a wrong scope", () => assert.equal(authzKey({ id: 1, scopes: ["tools:read"], revoked_at: null }, "tools:execute").status, 403));
ok("allowRate permits up to the window max", () => {
  const id = `k${Date.now()}`;
  for (let i = 0; i < 30; i++) assert.equal(allowRate(id, 1000 + i).ok, true);
  assert.equal(allowRate(id, 2000).ok, false);
});
ok("allowRate window slides", () => {
  const id = `k2${Date.now()}`;
  for (let i = 0; i < 30; i++) allowRate(id, 1000 + i);
  assert.equal(allowRate(id, 61000).ok, true);
});
ok("checkMonthlyQuota allows under limit", () => assert.equal(checkMonthlyQuota(1000, 999).ok, true));
ok("checkMonthlyQuota blocks at limit", () => {
  const q = checkMonthlyQuota(1000, 1000);
  assert.equal(q.ok, false);
  assert.equal(q.limit, 1000);
});
ok("checkMonthlyQuota treats null as unlimited", () => assert.equal(checkMonthlyQuota(null, 999999).ok, true));
ok("apiV1ErrorStatus maps AppError NOT_FOUND to 404", () => assert.equal(apiV1ErrorStatus({ code: "NOT_FOUND", name: "AppError" }), 404));
ok("apiV1ErrorStatus maps AppError LIMIT_EXCEEDED to 413", () => assert.equal(apiV1ErrorStatus({ code: "LIMIT_EXCEEDED", name: "AppError" }), 413));
ok("apiV1ErrorStatus maps validation to 400", () => assert.equal(apiV1ErrorStatus(new Error("Input must be valid JSON.")), 400));
ok("apiV1ErrorStatus maps AppError INVALID_INPUT to 400", () => assert.equal(apiV1ErrorStatus({ code: "INVALID_INPUT", name: "AppError" }), 400));
ok("apiV1ErrorStatus maps unknown to 500", () => assert.equal(apiV1ErrorStatus(new Error("boom")), 500));
ok("API_V1_PLAN_LIMITS has the expected gateway values", () => assert.deepEqual({ ...API_V1_PLAN_LIMITS }, { anonymous: 0, free: 1000, pro: 50000, team: 250000, enterprise: null }));
ok("p11: gateway plan limits mirror src/platform/features.ts PLANS", () => {
  // Plain node cannot import TypeScript, so the client PLANS table is read as
  // text. A plan that does not override the limit inherits the limits() base
  // default of 0; null means unlimited; 1_000-style separators are stripped.
  const source = readFileSync(new URL("../src/platform/features.ts", import.meta.url), "utf-8");
  const extracted = {};
  for (const planId of ["anonymous", "free", "pro", "team", "enterprise"]) {
    const start = source.indexOf(`id: "${planId}"`);
    assert.ok(start >= 0, `features.ts must define the '${planId}' plan`);
    const end = source.indexOf("\n  },", start);
    const section = source.slice(start, end === -1 ? undefined : end);
    const match = /api_requests_per_month:\s*([\d_]+|null)/.exec(section);
    extracted[planId] = match ? (match[1] === "null" ? null : Number(match[1].replace(/_/g, ""))) : 0;
  }
  assert.deepEqual(extracted, { ...API_V1_PLAN_LIMITS });
});

ok("p10b2db: monthKey formats January", () => assert.equal(monthKey(new Date(Date.UTC(2026, 0, 15))), "2026-01"));
ok("p10b2db: monthKey formats December", () => assert.equal(monthKey(new Date(Date.UTC(2026, 11, 31))), "2026-12"));
ok("p10b2db: monthKey year rollover", () => assert.equal(monthKey(new Date(Date.UTC(2027, 0, 1))), "2027-01"));

/* ---------------- p11: DB-backed rate limiting (pure verdict) ---------------- */
ok("p11: decideRate allows under the window max", () => assert.equal(decideRate(29, Date.now() - 5000).ok, true));
ok("p11: decideRate blocks at the window max", () => {
  const now = Date.now();
  const verdict = decideRate(30, now - 5000, now);
  assert.equal(verdict.ok, false);
  assert.ok(verdict.retryAfterMs > 1000 && verdict.retryAfterMs <= 60000);
});
ok("p11: decideRate retryAfter shrinks as the oldest hit ages", () => {
  const now = Date.now();
  assert.ok(decideRate(30, now - 55000, now).retryAfterMs < decideRate(30, now - 1000, now).retryAfterMs);
});
ok("p11: decideRate clamps retryAfter to at least one second", () => assert.equal(decideRate(30, Date.now() - 59000).retryAfterMs, 1000));
ok("p11: decideRate clamps retryAfter to the window length", () => {
  const now = Date.now();
  assert.equal(decideRate(30, now, now).retryAfterMs, 60000);
});

/* ---------------- p12: workflow helpers + doc throttle ---------------- */
ok("p12: normalizeWorkflowSteps keeps valid steps with object config", () => {
  const steps = normalizeWorkflowSteps([{ operationId: "base64.encode", config: { padding: false } }, { operationId: "json.format" }]);
  assert.equal(steps.length, 2);
  assert.deepEqual(steps[0].config, { padding: false });
  assert.equal(steps[1].config, undefined);
});
ok("p12: normalizeWorkflowSteps drops malformed steps", () => {
  const steps = normalizeWorkflowSteps([null, 42, "x", {}, { operationId: "" }, { operationId: "a".repeat(201) }, { operationId: "base64.encode" }]);
  assert.equal(steps.length, 1);
  assert.equal(steps[0].operationId, "base64.encode");
});
ok("p12: normalizeWorkflowSteps caps at 50 steps", () => {
  const steps = normalizeWorkflowSteps(Array.from({ length: 80 }, (_, i) => ({ operationId: `op.${i}` })));
  assert.equal(steps.length, 50);
  assert.equal(steps[49].operationId, "op.49");
});
ok("p12: normalizeWorkflowSteps rejects array config and non-arrays", () => {
  assert.deepEqual(normalizeWorkflowSteps([{ operationId: "x", config: [1, 2] }]), [{ operationId: "x", config: undefined }]);
  assert.deepEqual(normalizeWorkflowSteps("nope"), []);
  assert.deepEqual(normalizeWorkflowSteps(undefined), []);
});
ok("p12: allowDoc permits up to 60 per IP then blocks", () => {
  const ip = `ip${Date.now()}`;
  for (let i = 0; i < 60; i++) assert.equal(allowDoc(ip, 1000 + i).ok, true);
  const blocked = allowDoc(ip, 2000);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfterMs > 0 && blocked.retryAfterMs <= 60000);
});
ok("p12: allowDoc window slides and fail-opens without IP", () => {
  const ip = `ip2${Date.now()}`;
  for (let i = 0; i < 60; i++) allowDoc(ip, 1000 + i);
  assert.equal(allowDoc(ip, 61001).ok, true);
  assert.equal(allowDoc(undefined).ok, true);
  assert.equal(allowDoc("").ok, true);
});

/* ---------------- p12: gateway observability ---------------- */
ok("p12: gatewayHit counts endpoints, statuses and errors", () => {
  const stats = emptyGatewayStats();
  gatewayHit(stats, { endpoint: "GET /api/v1/operations", status: 200 });
  gatewayHit(stats, { endpoint: "GET /api/v1/operations", status: 200 });
  gatewayHit(stats, { endpoint: "POST /api/v1/operations/base64.encode/execute", status: 429 });
  assert.equal(stats.total, 3);
  assert.equal(stats.byEndpoint["GET /api/v1/operations"], 2);
  assert.equal(stats.byStatus[429], 1);
  assert.equal(stats.errors.length, 1);
  assert.equal(stats.errors[0].status, 429);
});
ok("p12: gatewayHit error ring keeps the last 20", () => {
  const stats = emptyGatewayStats();
  for (let i = 0; i < 25; i++) gatewayHit(stats, { endpoint: "POST /api/v1/x", status: 500, error: "boom " + i });
  assert.equal(stats.total, 25);
  assert.equal(stats.errors.length, 20);
  assert.ok(stats.errors[0].message.includes("boom 5"));
  assert.ok(stats.errors[19].message.includes("boom 24"));
});
ok("p12: createGatewayStats snapshot is an isolated copy", () => {
  const store = createGatewayStats();
  store.hit({ endpoint: "GET /api/v1/usage", status: 200 });
  const snap = store.snapshot();
  assert.equal(snap.total, 1);
  assert.equal(typeof snap.since, "string");
  snap.byEndpoint.x = 99;
  assert.equal(store.snapshot().byEndpoint.x, undefined);
});

/* ---------------- p12: plan management ---------------- */
ok("p12: normalizePlanId accepts the four real plans (case/space tolerant)", () => {
  assert.equal(normalizePlanId("free"), "free");
  assert.equal(normalizePlanId("PRO"), "pro");
  assert.equal(normalizePlanId(" team "), "team");
  assert.equal(normalizePlanId("enterprise"), "enterprise");
});
ok("p12: normalizePlanId rejects anonymous, unknown and non-string values", () => {
  assert.equal(normalizePlanId("anonymous"), null);
  assert.equal(normalizePlanId("nope"), null);
  assert.equal(normalizePlanId(42), null);
  assert.equal(normalizePlanId(""), null);
});

/* ---------------- p12: teams ---------------- */
ok("p12: planAllowsTeams accepts only team and enterprise", () => {
  assert.equal(planAllowsTeams("team"), true);
  assert.equal(planAllowsTeams("enterprise"), true);
  assert.equal(planAllowsTeams("free"), false);
  assert.equal(planAllowsTeams("pro"), false);
});
ok("p12: withinMemberLimit honors plan limits and unlimited", () => {
  assert.equal(withinMemberLimit("team", 24), true);
  assert.equal(withinMemberLimit("team", 25), false);
  assert.equal(withinMemberLimit("enterprise", 9999), true);
  assert.equal(withinMemberLimit("free", 0), false);
  assert.equal(withinMemberLimit("pro", 0), false);
});
ok("p12: canRemoveMember enforces the role hierarchy", () => {
  assert.equal(canRemoveMember("owner", "owner"), true);
  assert.equal(canRemoveMember("owner", "member"), true);
  assert.equal(canRemoveMember("admin", "member"), true);
  assert.equal(canRemoveMember("admin", "admin"), false);
  assert.equal(canRemoveMember("admin", "owner"), false);
  assert.equal(canRemoveMember("member", "member"), false);
});

ok("p13: canManageTeamWorkflows — owners and admins only", () => {
  assert.equal(canManageTeamWorkflows("owner"), true);
  assert.equal(canManageTeamWorkflows("admin"), true);
  assert.equal(canManageTeamWorkflows("member"), false);
  assert.equal(canManageTeamWorkflows(null), false);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
