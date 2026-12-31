// These operations require atomic, independently reviewed server-side changes.
// A 503 does not mutate data or imply that an invitation/transfer succeeded.
export function teamInvitationUnavailable(_req, res) {
  res.set("Cache-Control", "no-store").status(503).json({ error: "Team invitations are temporarily unavailable." });
}

export function teamOwnershipUnavailable(_req, res) {
  res.set("Cache-Control", "no-store").status(503).json({ error: "Team ownership transfers are temporarily unavailable." });
}
