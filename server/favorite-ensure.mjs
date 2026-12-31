/** Idempotently add a favorite; the authenticated DB/RLS scope remains authoritative. */
export function createEnsureFavorite({ userDb, sendError }) {
  return async (req, res) => {
    const kind = typeof req.body?.kind === "string" ? req.body.kind : "";
    const target = typeof req.body?.targetId === "string" ? req.body.targetId : "";
    if (!["tool", "toolkit", "workflow", "integration"].includes(kind) || !target.trim() || target.length > 200) return res.status(400).json({ error: "Invalid favorite." });
    try {
      const result = await userDb(req.devutils.access).from("favorites").upsert(
        { user_id: req.devutils.user.id, kind, target_id: target },
        { onConflict: "user_id,kind,target_id", ignoreDuplicates: true },
      );
      if (result.error) return sendError(res, result.error, "Could not add favorite.");
      res.json({ ok: true });
    } catch (error) { sendError(res, error, "Could not add favorite."); }
  };
}
