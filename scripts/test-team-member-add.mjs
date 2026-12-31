import assert from "node:assert/strict";
import express from "express";
import { createTeamMemberAdd } from "../server/team-member-add.mjs";

let scenario = {}, calls = [], writes = [];
const targetId = "11111111-1111-4111-8111-111111111111";
const service = {
  rpc: async (name, params) => { calls.push(["rpc", name, params]); return scenario.rpcError ? { error: new Error("fixture") } : { data: scenario.noUser ? null : targetId }; },
  from(table) {
    let fields = "";
    const b = {
      select(value, options) { fields = value; calls.push(["select", table, value, options]); return b; },
      eq(field, value) { calls.push(["eq", table, field, value]); return b; },
      async maybeSingle() {
        if (table === "team_members") return scenario.meError ? { error: new Error("fixture") } : { data: scenario.role ? { role: scenario.role } : null };
        if (table === "teams") return { data: { owner_user_id: "owner-id" } };
        if (table === "profiles") return { data: scenario.noProfile ? null : { user_id: targetId } };
        throw new Error(`unexpected ${table}`);
      },
      then(resolve, reject) { assert.equal(table, "team_members"); assert.equal(fields, "team_id"); return Promise.resolve({ count: scenario.count ?? 1, error: null }).then(resolve, reject); },
      async insert(row) { writes.push(row); if (scenario.insertThrows) throw new Error("connection reset"); return { error: scenario.conflict ? { code: "23505" } : scenario.insertError ? new Error("fixture") : null }; },
    }; return b;
  },
};
const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.devutils = { user: { id: "caller-id" } }; next(); });
app.post("/teams/:id/members", createTeamMemberAdd({ service, planOfUser: async id => { calls.push(["plan", id]); return "owner-plan"; }, withinMemberLimit: (plan, count) => plan === "owner-plan" && count < 3, audit: async () => { if (scenario.auditError) throw Error("fixture"); }, sendError: (res, _error, text) => res.status(503).json({ error: text }) }));
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = body => fetch(`http://127.0.0.1:${server.address().port}/teams/team-id/members`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const reset = values => { scenario = values; calls = []; writes = []; };
try {
  reset({ role: "member" }); let r = await post({ email: "fixture@example.invalid" }); assert.equal(r.status, 403); assert.equal(calls.some(c => c[0] === "rpc"), false); assert.equal(writes.length, 0);
  reset({}); r = await post({ email: "fixture@example.invalid" }); assert.equal(r.status, 403); assert.equal(calls.some(c => c[0] === "rpc"), false);
  reset({ role: "admin" }); r = await post({ email: "fixture@example.invalid", role: "admin" }); assert.equal(r.status, 403); assert.equal(calls.some(c => c[0] === "rpc"), false);
  reset({ role: "admin", count: 3 }); r = await post({ email: "fixture@example.invalid" }); assert.equal(r.status, 429); assert.deepEqual(calls.find(c => c[0] === "plan"), ["plan", "owner-id"]); assert.equal(calls.some(c => c[0] === "rpc"), false);
  reset({ role: "admin" }); r = await post({ email: "fixture@example.invalid" }); assert.equal(r.status, 200); assert.deepEqual(writes, [{ team_id: "team-id", user_id: targetId, role: "member" }]);
  reset({ role: "owner", conflict: true }); r = await post({ userId: targetId, role: "admin" }); assert.equal(r.status, 409); assert.equal(writes[0].role, "admin");
  reset({ role: "owner", insertThrows: true }); r = await post({ userId: targetId }); assert.equal(r.status, 503); assert.match((await r.json()).error, /roster before retrying/);
  reset({ role: "owner", auditError: true }); r = await post({ userId: targetId }); assert.equal(r.status, 200); assert.equal(writes.length, 1);
  console.log("Team member add checks passed with mocked database and session; concurrency and real provider not tested.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
