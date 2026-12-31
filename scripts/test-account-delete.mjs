import assert from "node:assert/strict";
import express from "express";
import { createAccountDeletion } from "../server/account-delete.mjs";
let mode = "ok", deletes = [], cookiesCleared = 0;
const service = { auth: { admin: { deleteUser: async id => { deletes.push(id); if (mode === "throws") throw Error("transport"); return mode === "error" ? { error: Error("fixture") } : { data: {} }; } } } };
const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.devutils = { user: { id: req.get("x-fixture-account") ?? "account-a" } }; next(); });
app.delete("/api/account", createAccountDeletion({ service, clearSessionCookies: () => { cookiesCleared++; } }));
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
try {
  const del = (body, account = "account-a") => fetch(`http://127.0.0.1:${server.address().port}/api/account`, { method: "DELETE", headers: { "content-type": "application/json", "x-fixture-account": account }, body: JSON.stringify(body) });
  let r = await del({}); assert.equal(r.status, 400); assert.equal(deletes.length, 0);
  r = await del({ expectedUserId: "account-a" }, "account-b"); assert.equal(r.status, 409); assert.equal(deletes.length, 0); assert.equal(cookiesCleared, 0);
  for (mode of ["error", "throws"]) { deletes = []; r = await del({ expectedUserId: "account-a" }); assert.equal(r.status, 503); assert.match((await r.json()).error, /could not be confirmed/); assert.deepEqual(deletes, ["account-a"]); assert.equal(cookiesCleared, 0); }
  mode = "ok"; deletes = []; r = await del({ expectedUserId: "account-a" }); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true }); assert.deepEqual(deletes, ["account-a"]); assert.equal(cookiesCleared, 1);
  console.log("Account deletion identity and uncertain-result HTTP checks passed with mock provider and fixture session.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
