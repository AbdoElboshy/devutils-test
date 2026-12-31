/** Update only the authenticated account's theme; never upsert stale profiles. */
export function createProfileThemeUpdate({ userDb }) {
  return async (req, res) => {
    const { theme, expectedUserId } = req.body ?? {};
    if (!["light", "dark", "system"].includes(theme)) return res.status(400).json({ error: "Choose a valid theme." });
    if (typeof expectedUserId !== "string" || !expectedUserId) return res.status(400).json({ error: "Confirm the account before saving." });
    if (expectedUserId !== req.devutils.user.id) return res.status(409).json({ error: "The signed-in account changed. The account theme was not updated." });
    try {
      const result = await userDb(req.devutils.access).from("profiles").update({ theme, updated_at: new Date().toISOString() }).eq("user_id", req.devutils.user.id).select("user_id").maybeSingle();
      if (result.error) return res.status(503).json({ error: "Could not confirm the account theme. Check it before retrying." });
      if (!result.data) return res.status(404).json({ error: "Account profile not found; save your profile before setting an account theme." });
      return res.json({ ok: true });
    } catch { return res.status(503).json({ error: "Could not confirm the account theme. Check it before retrying." }); }
  };
}
