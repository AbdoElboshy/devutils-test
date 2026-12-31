/** Copy a team collection without modifying an existing personal collection. */
export function createTeamCollectionCopy({ service, userDb, sendError }) {
  return async (req, res) => {
    const teamId = String(req.params.id).slice(0, 64);
    const colId = String(req.params.colId).slice(0, 200);
    let collectionId = null;
    try {
      const me = await service.from("team_members").select("role").eq("team_id", teamId).eq("user_id", req.devutils.user.id).maybeSingle();
      if (me.error) return sendError(res, me.error, "Team collection copy failed.");
      if (!me.data) return res.status(404).json({ error: "Unknown team." });
      const col = await service.from("team_collections").select("id,name,description").eq("team_id", teamId).eq("id", colId).maybeSingle();
      if (col.error) return sendError(res, col.error, "Team collection copy failed.");
      if (!col.data) return res.status(404).json({ error: "Unknown collection." });
      const items = await service.from("team_collection_items").select("kind,target_id,sort_order").eq("team_id", teamId).eq("collection_id", colId).order("sort_order");
      if (items.error) return sendError(res, items.error, "Team collection copy failed.");
      const db = userDb(req.devutils.access);
      const copyName = `${col.data.name} (team copy)`.slice(0, 60);
      const existing = await db.from("collections").select("id").eq("user_id", req.devutils.user.id).eq("name", copyName).maybeSingle();
      if (existing.error) return sendError(res, existing.error, "Team collection copy failed.");
      if (existing.data) return res.status(409).json({ error: "A personal collection with the copy name already exists. It was not changed." });
      const created = await db.from("collections").insert({ user_id: req.devutils.user.id, name: copyName, description: String(col.data.description ?? "").slice(0, 200) }).select("id").single();
      if (created.error?.code === "23505") return res.status(409).json({ error: "A personal collection with the copy name already exists. It was not changed." });
      if (created.error) return sendError(res, created.error, "Could not confirm collection creation. Check your personal collections before retrying.");
      collectionId = created.data?.id;
      if (!collectionId) return res.status(503).json({ error: "Could not confirm collection creation. Check your personal collections before retrying." });
      const rows = (items.data ?? []).map((row) => ({ collection_id: collectionId, user_id: req.devutils.user.id, kind: row.kind, target_id: row.target_id, sort_order: row.sort_order ?? 0 }));
      if (rows.length) {
        const inserted = await db.from("collection_items").insert(rows);
        if (inserted.error) return res.status(503).json({ error: "A new personal collection was created, but its items could not be confirmed. Inspect it before retrying.", partial: true, collectionId });
      }
      return res.json({ ok: true, collectionId, name: copyName });
    } catch {
      return res.status(503).json({ error: collectionId ? "A new personal collection was created, but copying its items could not be confirmed. Inspect it before retrying." : "Could not confirm collection copy. Check your personal collections before retrying.", ...(collectionId ? { partial: true, collectionId } : {}) });
    }
  };
}
