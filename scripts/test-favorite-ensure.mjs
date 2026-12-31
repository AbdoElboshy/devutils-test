import assert from "node:assert/strict";
import express from "express";
import { createEnsureFavorite } from "../server/favorite-ensure.mjs";
const rows = new Map(); let calls = 0; let fail = false;
const handler = createEnsureFavorite({
  userDb: (access) => { assert.equal(access, "fixture-access"); return { from: (name) => { assert.equal(name, "favorites"); return { upsert: async (row, options) => {
    calls++; assert.deepEqual(options, { onConflict: "user_id,kind,target_id", ignoreDuplicates: true });
    if (fail) return { error: new Error("private failure") };
    const key = `${row.user_id}:${row.kind}:${row.target_id}`; if (!rows.has(key)) rows.set(key, row); return { error: null };
  } }; } }; },
  sendError: (res, _error, fallback) => res.status(503).json({ error: fallback }),
});
const app = express(); app.use(express.json());
app.use((req, _res, next) => { req.devutils = { access: "fixture-access", user: { id: "fixture-user" } }; next(); });
app.post("/ensure", handler);
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = body => fetch(`http://127.0.0.1:${server.address().port}/ensure`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
try {
  for (let i = 0; i < 2; i++) assert.equal((await post({ kind: "tool", targetId: "json" })).status, 200);
  assert.equal(rows.size, 1); assert.equal(calls, 2);
  assert.equal((await post({ kind: "unknown", targetId: "json" })).status, 400);
  assert.equal((await post({ kind: "tool", targetId: " " })).status, 400);
  assert.equal(calls, 2);
  fail = true; const response = await post({ kind: "tool", targetId: "json" });
  assert.equal(response.status, 503); assert.deepEqual(await response.json(), { error: "Could not add favorite." });
  console.log("Favorite ensure HTTP checks passed against a mocked idempotent database.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
