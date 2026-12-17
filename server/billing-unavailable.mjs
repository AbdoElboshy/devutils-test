/**
 * Fail closed while billing is under construction. Do not acknowledge webhooks:
 * a non-2xx lets the provider retain/retry delivery rather than silently losing
 * paid subscription events. No environment flag can enable legacy checkout.
 * Existing subscriptions, if any, require provider reconciliation before use.
 */
export function mountBillingUnavailable(app) {
  app.get("/api/account/billing/config", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ configured: false });
  });
  app.post("/api/billing/paddle/webhook", (_req, res) => {
    res.set("Cache-Control", "no-store").status(503).json({ error: "Billing is temporarily unavailable." });
  });
}
