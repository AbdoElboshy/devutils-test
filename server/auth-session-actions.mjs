/** Session endpoints with explicit provider-result and partial-success handling. */
export function createSessionActions({ createScopedClient, clearSessionCookies, sendError, audit }) {
  async function scopedClient(req) {
    const client = createScopedClient();
    const result = await client.auth.setSession({ access_token: req.devutils.access, refresh_token: req.devutils.refresh });
    if (result.error) throw result.error;
    return client;
  }

  async function logout(req, res) {
    const scope = ["local", "global", "others"].includes(req.body?.scope) ? req.body.scope : "local";
    try {
      const client = await scopedClient(req);
      const result = await client.auth.signOut({ scope });
      if (result.error) throw result.error;
      if (scope !== "others") clearSessionCookies(res);
      res.json({ ok: true });
    } catch (error) {
      // No confirmed provider result: do not claim revocation or remove the
      // current cookies. The user can retry or investigate their session.
      sendError(res, error, "Could not confirm session sign-out. Check your sessions before retrying.");
    }
  }

  async function changePassword(req, res) {
    const password = String(req.body?.password ?? "");
    if (password.length < 10) return res.status(400).json({ error: "Password must contain at least 10 characters." });
    let client;
    try {
      client = await scopedClient(req);
      const result = await client.auth.updateUser({ password });
      if (result.error) throw result.error;
    } catch (error) {
      return sendError(res, error, "Password update could not be confirmed. Try signing in before attempting another change.");
    }
    // The password has already changed. Never turn a later audit/revocation
    // failure into a misleading "password update failed" response.
    try { await audit(req.devutils.user.id, "password_changed", {}); } catch { /* best-effort audit */ }
    let allSessionsRevoked = false;
    try {
      const result = await client.auth.signOut({ scope: "global" });
      allSessionsRevoked = !result.error;
    } catch { /* expose the partial result without leaking provider details */ }
    clearSessionCookies(res);
    res.json({ ok: true, reauthenticationRequired: true, allSessionsRevoked });
  }

  return { logout, changePassword };
}
