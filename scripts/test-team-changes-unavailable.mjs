import assert from "node:assert/strict";
import express from "express";
import { teamInvitationUnavailable, teamOwnershipUnavailable } from "../server/team-changes-unavailable.mjs";

const app = express();
// Fixture auth gate; production uses its own session/origin/CSRF middleware.
app.use("/api/account", (req, res, next) => req.get("x-fixture-session") ? next() : res.status(401).json({ error: "Session required." }));
app.post("/api/account/teams/:id/invitations", teamInvitationUnavailable);
app.post("/api/account/invitations/:ref/accept", teamInvitationUnavailable);
app.post("/api/account/teams/:id/owner", teamOwnershipUnavailable);
const server = await new Promise(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
try {
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, error] of [
    ["/api/account/teams/fixture/invitations", "Team invitations are temporarily unavailable."],
    ["/api/account/invitations/fixture/accept", "Team invitations are temporarily unavailable."],
    ["/api/account/teams/fixture/owner", "Team ownership transfers are temporarily unavailable."],
  ]) {
    const unauth = await fetch(base + path, { method: "POST" });
    assert.equal(unauth.status, 401);
    const response = await fetch(base + path, { method: "POST", headers: { "x-fixture-session": "test", "content-type": "application/json" }, body: JSON.stringify({ userId: "fixture", email: "fixture@example.invalid" }) });
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { error });
  }
  console.log("Team change quarantine HTTP checks passed with fixture middleware; no provider or production-auth integration was exercised.");
} finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
