/** Fail closed if the optional, separately installed atomic RPC is unavailable. */
export function createPinnedReorder({ userDb }) {
  return async (req, res) => {
    const ids = req.body?.toolIds;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 50 || ids.some(id => typeof id !== "string" || !id || id !== id.trim() || id.length > 200) || new Set(ids).size !== ids.length) {
      return res.status(400).json({ error: "Provide 1 to 50 distinct pinned tool IDs." });
    }
    try {
      const result = await userDb(req.devutils.access).rpc("devutils_reorder_pinned_v1", { p_tool_ids: ids });
      if (result.error?.code === "22023") return res.status(409).json({ error: "The pinned list changed or is invalid. Refresh and try again." });
      if (result.error) return res.status(503).json({ error: "Could not confirm pin reorder. Refresh the list before retrying." });
      return res.json({ ok: true });
    } catch {
      // A transport failure can occur after a committed reorder; do not claim it failed.
      return res.status(503).json({ error: "Could not confirm pin reorder. Refresh the list before retrying." });
    }
  };
}
