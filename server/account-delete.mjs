/** Verify the requested identity against the authenticated session immediately
 * before deletion. A provider/network failure can still have an unknown outcome. */
export function createAccountDeletion({ service, clearSessionCookies }) {
  return async (req, res) => {
    const expected = req.body?.expectedUserId;
    if (typeof expected !== "string" || !expected || expected.length > 128) return res.status(400).json({ error: "Confirm the account again before deleting it." });
    if (expected !== req.devutils.user.id) return res.status(409).json({ error: "The signed-in account changed. No deletion was requested; review the account and confirm again." });
    try {
      const result = await service.auth.admin.deleteUser(req.devutils.user.id);
      if (result.error) return res.status(503).json({ error: "Account deletion could not be confirmed. Check your account or contact support before retrying." });
      clearSessionCookies(res);
      return res.json({ ok: true });
    } catch {
      return res.status(503).json({ error: "Account deletion could not be confirmed. Check your account or contact support before retrying." });
    }
  };
}
