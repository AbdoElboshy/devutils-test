import assert from "node:assert/strict";
import express from "express";
import { createPinnedReorder } from "../server/pinned-reorder.mjs";
let calls = [], mode = "ok";
const handler = createPinnedReorder({ userDb: (access) => {
  assert.equal(access, "fixture-access");
  return { rpc: async (name, input) => {
    calls.push([name, input]);
    if (mode === "transport") throw new Error("private transport detail");
    if (mode === "missing") return { error: { code: "PGRST202" } };
    if (mode === "changed") return { error: { code: "22023" } };
    return { data: 3, error: null };
  } };
} });
const app = express(); app.use(express.json());
app.use((req, _res, next) => { req.devutils = { access: "fixture-access" }; next(); });
app.put("/pinned", handler);
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const put = body => fetch(`http://127.0.0.1:${server.address().port}/pinned`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
try {
  for (const toolIds of [[], ["a", "a"], [" a"], [""], [5], Array.from({ length: 51 }, (_, i) => `id-${i}`)]) assert.equal((await put({ toolIds })).status, 400);
  assert.equal(calls.length, 0);
  let response = await put({ toolIds: ["a", "b"] });
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(calls, [["devutils_reorder_pinned_v1", { p_tool_ids: ["a", "b"] }]]);
  mode = "changed"; response = await put({ toolIds: ["a"] }); assert.equal(response.status, 409);
  mode = "missing"; response = await put({ toolIds: ["a"] }); assert.equal(response.status, 503); assert.match((await response.json()).error, /Refresh/);
  mode = "transport"; response = await put({ toolIds: ["a"] }); assert.equal(response.status, 503); assert.doesNotMatch(JSON.stringify(await response.json()), /private/);
  assert.equal(calls.length, 4, "only the RPC is called; no delete/insert fallback");
  console.log("Pinned reorder HTTP checks passed using a mocked RPC, including fail-closed and uncertain outcomes.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
