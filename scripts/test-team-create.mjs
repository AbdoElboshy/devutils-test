import assert from "node:assert/strict";
import express from "express";
import { createTeam } from "../server/team-create.mjs";
let mode = "ok", calls = [], inserted = [];
const service = {
  from(table) {
    return {
      insert(row) {
        calls.push(["insert", table]); inserted.push({ table, row });
        if (table === "teams") return { select() { return { single: async () => {
          if (mode === "team-throws") throw Error("transport");
          if (mode === "team-error") return { error: Error("provider") };
          if (mode === "missing-id") return { data: {} };
          return { data: { id: "team-id", name: row.name, created_at: "fixture" } };
        } }; } };
        if (mode === "member-throws") throw Error("transport");
        return Promise.resolve({ error: mode === "member-error" ? Error("provider") : null });
      },
      delete() { throw Error("creation must never delete the new team as compensation"); },
    };
  },
};
const app = express(); app.use(express.json()); app.use((req, _res, next) => { req.devutils = { user: { id: "user-id" } }; next(); });
app.post("/teams", createTeam({ service, planOfUser: async () => { if (mode === "plan-error") throw Error("provider"); return mode === "free" ? "free" : "team"; }, planAllowsTeams: plan => plan === "team", audit: async () => { if (mode === "audit-error") throw Error("provider"); }, sendError: (res, _error, message) => res.status(503).json({ error: message }) }));
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = name => fetch(`http://127.0.0.1:${server.address().port}/teams`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
try {
  mode = "free"; let r = await post("Fixture"); assert.equal(r.status, 403); assert.equal(calls.length, 0);
  mode = "plan-error"; r = await post("Fixture"); assert.equal(r.status, 503); assert.equal(calls.length, 0);
  for (mode of ["team-error", "team-throws", "missing-id"]) { calls = []; inserted = []; r = await post("Fixture"); assert.equal(r.status, 503); assert.match((await r.json()).error, /incomplete team may exist/); assert.equal(calls.length, 1); }
  for (mode of ["member-error", "member-throws"]) { calls = []; inserted = []; r = await post("Fixture"); assert.equal(r.status, 503); assert.match((await r.json()).error, /Team reference: team-id/); assert.deepEqual(calls.map(c => c[1]), ["teams", "team_members"]); }
  for (mode of ["ok", "audit-error"]) { calls = []; inserted = []; r = await post(" Fixture "); assert.equal(r.status, 200); assert.deepEqual((await r.json()).team, { id: "team-id", name: "Fixture", created_at: "fixture", role: "owner", memberCount: 1 }); assert.deepEqual(inserted[1].row, { team_id: "team-id", user_id: "user-id", role: "owner" }); }
  console.log("Team creation checks passed with mocked repositories; no atomicity or provider integration tested.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
