/** A lookup failure must not be represented as an empty invitation list. */
export function createMyTeamInvitationsList({ service, sendError }) {
  return async (req, res) => {
    try {
      const who = await service.auth.admin.getUserById(req.devutils.user.id);
      if (who.error) return sendError(res, who.error, "Invitation lookup unavailable.");
      const email = String(who.data?.user?.email ?? "").trim().toLowerCase();
      if (!email) return res.status(503).json({ error: "Invitation lookup unavailable." });
      const result = await service.from("team_invitations").select("id,team_id,role,expires_at")
        .eq("email", email).is("revoked_at", null).is("accepted_at", null).gt("expires_at", new Date().toISOString());
      if (result.error) return sendError(res, result.error, "Invitation lookup unavailable.");
      if (!Array.isArray(result.data)) return res.status(503).json({ error: "Invitation lookup unavailable." });
      const out = [];
      for (const row of result.data) {
        const member = await service.from("team_members").select("user_id", { count: "exact", head: true }).eq("team_id", row.team_id).eq("user_id", req.devutils.user.id);
        if (member.error) return sendError(res, member.error, "Invitation lookup unavailable.");
        if (typeof member.count !== "number") return res.status(503).json({ error: "Invitation lookup unavailable." });
        if (member.count > 0) continue;
        const team = await service.from("teams").select("name").eq("id", row.team_id).maybeSingle();
        if (team.error) return sendError(res, team.error, "Invitation lookup unavailable.");
        if (!team.data) continue;
        out.push({ id: row.id, teamId: row.team_id, teamName: team.data.name, role: row.role, expiresAt: row.expires_at });
      }
      return res.json({ invitations: out });
    } catch { return res.status(503).json({ error: "Invitation lookup unavailable." }); }
  };
}
