import assert from "node:assert/strict";
import express from "express";
import { createSessionActions } from "../server/auth-session-actions.mjs";

let sessionError = false, updateError = false, signOutError = false, signOutThrows = false, auditThrows = false;
const calls = [];
const client = { auth: {
  async setSession() { calls.push("setSession"); return { error: sessionError ? new Error("private provider failure") : null }; },
  async updateUser() { calls.push("updateUser"); return { error: updateError ? new Error("private provider failure") : null }; },
  async signOut({ scope }) { calls.push(`signOut:${scope}`); if (signOutThrows) throw new Error("private provider failure"); return { error: signOutError ? new Error("private provider failure") : null }; },
} };
const actions = createSessionActions({
  createScopedClient: () => client,
  clearSessionCookies: (res) => res.setHeader("X-Test-Cookies-Cleared", "yes"),
  sendError: (res, _error, fallback) => res.status(503).json({ error: fallback }),
  audit: async () => { calls.push("audit"); if (auditThrows) throw new Error("private audit detail"); },
});
const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.devutils = { access: "fixture-access", refresh: "fixture-refresh", user: { id: "fixture-user" } }; next(); });
app.post("/logout", actions.logout);
app.post("/password", actions.changePassword);
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const base = `http://127.0.0.1:${server.address().port}`;
const post = (path, body) => fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
try {
  let response = await post("/logout", { scope: "others" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-test-cookies-cleared"), null);
  assert.deepEqual(calls, ["setSession", "signOut:others"]);
  calls.length = 0;
  response = await post("/logout", { scope: "global" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-test-cookies-cleared"), "yes");
  signOutError = true; calls.length = 0;
  response = await post("/logout", { scope: "global" });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("x-test-cookies-cleared"), null);
  assert.match((await response.json()).error, /Could not confirm/);
  sessionError = true; calls.length = 0;
  response = await post("/logout", { scope: "others" });
  assert.equal(response.status, 503);
  assert.deepEqual(calls, ["setSession"]);
  sessionError = false; signOutError = false; calls.length = 0;
  response = await post("/password", { password: "short" });
  assert.equal(response.status, 400);
  assert.deepEqual(calls, []);
  updateError = true; calls.length = 0;
  response = await post("/password", { password: "example-password" });
  assert.equal(response.status, 503);
  assert.deepEqual(calls, ["setSession", "updateUser"]);
  assert.equal(response.headers.get("x-test-cookies-cleared"), null);
  updateError = false; calls.length = 0;
  response = await post("/password", { password: "example-password" });
  assert.deepEqual(await response.json(), { ok: true, reauthenticationRequired: true, allSessionsRevoked: true });
  assert.equal(response.headers.get("x-test-cookies-cleared"), "yes");
  assert.deepEqual(calls, ["setSession", "updateUser", "audit", "signOut:global"]);
  signOutError = true; calls.length = 0;
  response = await post("/password", { password: "example-password" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, reauthenticationRequired: true, allSessionsRevoked: false });
  assert.equal(response.headers.get("x-test-cookies-cleared"), "yes");
  signOutError = false; signOutThrows = true; auditThrows = true;
  response = await post("/password", { password: "example-password" });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).allSessionsRevoked, false);
  console.log("Session action HTTP tests passed with mocked provider success, failure and partial password update outcomes.");
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
