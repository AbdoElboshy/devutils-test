/** Create without destructive compensation when a multi-step outcome is uncertain.
 * This is not transactional and can leave a team without an owner membership. */
export function createTeam({ service, planOfUser, planAllowsTeams, audit, sendError }) {
  return async (req, res) => {
    const name = String(req.body?.name ?? "").trim().slice(0, 100);
    if (!name) return res.status(400).json({ error: "Team name must be 1-100 characters." });
    let attempted = false;
    let teamId = null;
    const uncertain = () => {
      const reference = teamId ? ` Team reference: ${teamId}.` : "";
      return res.status(503).json({ error: `Team creation could not be confirmed.${reference} Check your teams and contact support before retrying; an incomplete team may exist.` });
    };
    try {
      const plan = await planOfUser(req.devutils.user.id);
      if (!planAllowsTeams(plan)) return res.status(403).json({ error: "Team workspaces require the team or enterprise plan." });
      attempted = true;
      const team = await service.from("teams").insert({ name, owner_user_id: req.devutils.user.id }).select("id,name,created_at").single();
      if (team.error) return uncertain();
      teamId = team.data?.id;
      if (typeof teamId !== "string" || !teamId) { teamId = null; return uncertain(); }
      const member = await service.from("team_members").insert({ team_id: teamId, user_id: req.devutils.user.id, role: "owner" });
      if (member.error) return uncertain();
      try { await audit(req.devutils.user.id, "team_created", { team_id: teamId }); } catch { /* do not misreport a confirmed creation */ }
      return res.json({ team: { ...team.data, role: "owner", memberCount: 1 } });
    } catch (error) {
      if (attempted) return uncertain();
      return sendError(res, error, "Team creation unavailable.");
    }
  };
}
