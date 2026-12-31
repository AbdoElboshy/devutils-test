/** Membership checks precede account lookup. Capacity remains non-atomic. */
export function createTeamMemberAdd({ service, planOfUser, withinMemberLimit, audit, sendError }) {
  return async (req, res) => {
    const teamId = String(req.params.id).slice(0, 64);
    const email = String(req.body?.email ?? "").trim().slice(0, 254);
    let userId = String(req.body?.userId ?? "").trim();
    const role = ["admin", "member"].includes(req.body?.role) ? String(req.body.role) : "member";
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (!email && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return res.status(400).json({ error: "Provide the member's email address." });
    try {
      const me = await service.from("team_members").select("role").eq("team_id", teamId).eq("user_id", req.devutils.user.id).maybeSingle();
      if (me.error) return sendError(res, me.error, "Member add failed.");
      if (!me.data || !["owner", "admin"].includes(me.data.role)) return res.status(403).json({ error: "Only team owners and admins can add members." });
      if (role === "admin" && me.data.role !== "owner") return res.status(403).json({ error: "Only team owners can add admins." });
      const team = await service.from("teams").select("owner_user_id").eq("id", teamId).maybeSingle();
      if (team.error) return sendError(res, team.error, "Member add failed.");
      if (!team.data?.owner_user_id) return res.status(404).json({ error: "Unknown team." });
      const planId = await planOfUser(team.data.owner_user_id);
      const count = await service.from("team_members").select("team_id", { count: "exact", head: true }).eq("team_id", teamId);
      if (count.error) return sendError(res, count.error, "Member add failed.");
      if (!withinMemberLimit(planId, count.count ?? 0)) return res.status(429).json({ error: "This plan's team member limit has been reached." });
      if (email) {
        const found = await service.rpc("find_user_by_email", { p_email: email });
        if (found.error) return sendError(res, found.error, "Member lookup unavailable.");
        userId = String(found.data ?? "").trim();
        if (!userId) return res.status(404).json({ error: "No account with that email. Ask them to sign up first." });
      }
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return res.status(400).json({ error: "Provide the member's email address." });
      const target = await service.from("profiles").select("user_id").eq("user_id", userId).maybeSingle();
      if (target.error) return sendError(res, target.error, "Member lookup unavailable.");
      if (!target.data) return res.status(404).json({ error: "Unknown user." });
      const ins = await service.from("team_members").insert({ team_id: teamId, user_id: userId, role });
      if (ins.error?.code === "23505") return res.status(409).json({ error: "This user is already a member." });
      if (ins.error) return sendError(res, ins.error, "Could not confirm member addition. Check the team roster before retrying.");
      try { await audit(req.devutils.user.id, "team_member_added", { team_id: teamId }); } catch { /* membership succeeded; audit must not report a failed write */ }
      return res.json({ ok: true });
    } catch {
      return res.status(503).json({ error: "Could not confirm member addition. Check the team roster before retrying." });
    }
  };
}
