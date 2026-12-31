import assert from "node:assert/strict";
import express from "express";
import { createProfileThemeUpdate } from "../server/profile-theme.mjs";
let mode = "ok", writes = [], filters = [];
const userDb = access => {
  assert.equal(access, "access-a");
  return { from(table) {
    assert.equal(table, "profiles");
    return { update(row) { writes.push(row); return { eq(key, value) { filters.push([key, value]); return { select(columns) { assert.equal(columns, "user_id"); return { maybeSingle: async () => mode === "error" ? { error: Error("fixture") } : { data: mode === "missing" ? null : { user_id: "account-a" } } }; } }; } }; } };
  } };
};
const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.devutils = { user: { id: "account-a" }, access: "access-a" }; next(); });
app.put("/profile/theme", createProfileThemeUpdate({ userDb }));
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
try {
  const put = body => fetch(`http://127.0.0.1:${server.address().port}/profile/theme`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let r = await put({ theme: "other", expectedUserId: "account-a" }); assert.equal(r.status, 400);
  r = await put({ theme: "dark", expectedUserId: "account-b" }); assert.equal(r.status, 409); assert.equal(writes.length, 0);
  mode = "error"; r = await put({ theme: "light", expectedUserId: "account-a" }); assert.equal(r.status, 503); assert.match((await r.json()).error, /confirm/);
  mode = "missing"; r = await put({ theme: "light", expectedUserId: "account-a" }); assert.equal(r.status, 404);
  mode = "ok"; writes = []; filters = []; r = await put({ theme: "dark", expectedUserId: "account-a", displayName: "must not be written" }); assert.equal(r.status, 200); assert.deepEqual(Object.keys(writes[0]).sort(), ["theme", "updated_at"]); assert.deepEqual(filters, [["user_id", "account-a"]]);
  console.log("Profile theme endpoint checks passed with mocked session/database; no real RLS testing.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
