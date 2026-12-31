import assert from "node:assert/strict";
import express from "express";
import { createMyTeamInvitationsList } from "../server/team-invitations-list.mjs";
let mode = "ok", calls = [];
const fixture = { id: "invite", team_id: "team", role: "member", expires_at: "2099-01-01" };
const service = {
  auth: { admin: { getUserById: async id => { calls.push(["user", id]); return mode === "auth" ? { error: Error("fixture") } : { data: { user: { email: mode === "email" ? null : "TEST@EXAMPLE.INVALID" } } }; } } },
  from(table) {
    const b = {
      select() { return b; }, eq(field, value) { calls.push([table, field, value]); return b; }, is() { return b; },
      gt() { return Promise.resolve(mode === "invites" ? { error: Error("fixture") } : { data: mode === "empty" ? [] : [fixture] }); },
      then(resolve, reject) { return Promise.resolve(mode === "member" ? { error: Error("fixture") } : { count: mode === "already" ? 1 : 0 }).then(resolve, reject); },
      maybeSingle() { return Promise.resolve(mode === "team" ? { error: Error("fixture") } : { data: { name: "Fixture team" } }); },
    }; return b;
  },
};
const app = express(); app.use((req, _res, next) => { req.devutils = { user: { id: "fixture-user" } }; next(); });
app.get("/invitations", createMyTeamInvitationsList({ service, sendError: (res, _error, text) => res.status(503).json({ error: text }) }));
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
try {
  const get = () => fetch(`http://127.0.0.1:${server.address().port}/invitations`);
  for (mode of ["auth", "email", "invites", "member", "team"]) { const r = await get(); assert.equal(r.status, 503, mode); assert.deepEqual(await r.json(), { error: "Invitation lookup unavailable." }); }
  mode = "already"; let r = await get(); assert.deepEqual(await r.json(), { invitations: [] });
  mode = "ok"; calls = []; r = await get(); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { invitations: [{ id: "invite", teamId: "team", teamName: "Fixture team", role: "member", expiresAt: "2099-01-01" }] });
  assert.ok(calls.some(call => call[0] === "team_invitations" && call[1] === "email" && call[2] === "test@example.invalid"));
  console.log("Invitation list checks passed with mocked provider; real provider and account isolation not tested.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
