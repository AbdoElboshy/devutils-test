import assert from "node:assert/strict";
import express from "express";
import { mountBillingUnavailable } from "../server/billing-unavailable.mjs";

const app = express();
mountBillingUnavailable(app);
const server = await new Promise((resolve) => {
  const s = app.listen(0, "127.0.0.1", () => resolve(s));
});
try {
  const base = `http://127.0.0.1:${server.address().port}`;
  const config = await fetch(`${base}/api/account/billing/config`);
  assert.equal(config.status, 200);
  assert.deepEqual(await config.json(), { configured: false });
  assert.equal(config.headers.get("cache-control"), "no-store");
  for (const signature of ["", "ts=123;h1=abc"]) {
    const response = await fetch(`${base}/api/billing/paddle/webhook`, {
      method: "POST", headers: { "content-type": "application/json", "paddle-signature": signature },
      body: JSON.stringify({ event_id: "evt_test", data: { custom_data: { user_id: "untrusted" } } }),
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "Billing is temporarily unavailable." });
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  console.log("Billing quarantine HTTP tests passed; no webhook events acknowledged or plans changed.");
} finally {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
