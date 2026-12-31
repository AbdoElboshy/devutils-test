import assert from "node:assert/strict";
import express from "express";
import { createTeamCollectionCopy } from "../server/team-collection-copy.mjs";
let mode = "ok", calls = [], inserted = [];
function builder(table, layer) {
  const b = {
    select(fields) { calls.push([layer, table, "select", fields]); return b; },
    eq(field, value) { calls.push([layer, table, "eq", field, value]); return b; },
    maybeSingle() {
      if (table === "team_members") return Promise.resolve({ data: mode === "not-member" ? null : { role: "member" }, error: null });
      if (table === "team_collections") return Promise.resolve({ data: { id: "shared", name: "Shared", description: "desc" }, error: null });
      if (table === "collections") return Promise.resolve({ data: mode === "exists" ? { id: "existing" } : null, error: null });
      throw new Error("unexpected maybeSingle");
    },
    order() { return Promise.resolve({ data: [{ kind: "tool", target_id: "json", sort_order: 0 }], error: null }); },
    insert(rows) {
      calls.push([layer, table, "insert"]); inserted.push({ table, rows });
      if (table === "collections") return { select() { return { single: async () => mode === "conflict" ? { data: null, error: { code: "23505" } } : mode === "create-fail" ? { data: null, error: new Error("fixture error") } : { data: { id: "new-id" }, error: null } }; } };
      if (table === "collection_items") return Promise.resolve({ error: mode === "items-fail" ? new Error("fixture error") : null });
      throw new Error("unexpected insert");
    },
    delete() { throw new Error("Copy must never delete existing data"); },
  };
  return b;
}
const handler = createTeamCollectionCopy({ service: { from: table => builder(table, "service") }, userDb: access => { assert.equal(access, "fixture-access"); return { from: table => builder(table, "user") }; }, sendError: (res, _e, text) => res.status(503).json({ error: text }) });
const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.devutils = { user: { id: "fixture-user" }, access: "fixture-access" }; next(); });
app.post("/teams/:id/collections/:colId/copy", handler);
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = () => fetch(`http://127.0.0.1:${server.address().port}/teams/team-a/collections/shared/copy`, { method: "POST" });
try {
  mode = "not-member"; let r = await post(); assert.equal(r.status, 404); assert.equal(inserted.length, 0);
  mode = "exists"; r = await post(); assert.equal(r.status, 409); assert.equal(inserted.length, 0);
  mode = "conflict"; r = await post(); assert.equal(r.status, 409); assert.equal(inserted.length, 1); assert.equal(inserted[0].table, "collections");
  inserted = []; mode = "create-fail"; r = await post(); assert.equal(r.status, 503); assert.match((await r.json()).error, /Check your personal collections/); assert.equal(inserted.length, 1);
  inserted = []; mode = "items-fail"; r = await post(); assert.equal(r.status, 503); const partial = await r.json(); assert.equal(partial.partial, true); assert.equal(partial.collectionId, "new-id"); assert.match(partial.error, /Inspect/);
  assert.deepEqual(inserted.map(x => x.table), ["collections", "collection_items"]);
  inserted = []; mode = "ok"; r = await post(); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true, collectionId: "new-id", name: "Shared (team copy)" });
  assert.deepEqual(inserted[1].rows, [{ collection_id: "new-id", user_id: "fixture-user", kind: "tool", target_id: "json", sort_order: 0 }]);
  assert.equal(calls.some(call => call[2] === "delete"), false);
  console.log("Team collection copy checks passed: access fixture, collision safety, no deletion and partial results (mocked repositories).");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
