import { randomUUID } from "node:crypto";

// Internal adapter only: the caller MUST derive userId from a verified session,
// never from the request body or another untrusted source. Not wired to routes.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds = new Set(["tool", "toolkit", "workflow", "integration"]);
function validateUser(userId) {
  if (typeof userId !== "string" || !uuid.test(userId)) throw new TypeError("Invalid authenticated user ID.");
  return userId.toLowerCase();
}
function validateFavorite(kind, targetId) {
  if (!kinds.has(kind) || typeof targetId !== "string" || Array.from(targetId).length < 1 || Array.from(targetId).length > 200) throw new TypeError("Invalid favorite.");
}

/** pool must expose the mysql2 promise-pool interface. */
export function createMySqlFavoritesRepository(pool) {
  return {
    async list(userId) {
      userId = validateUser(userId);
      const [rows] = await pool.execute(
        "SELECT id, kind, target_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC, id DESC",
        [userId],
      );
      return rows;
    },
    async toggle(userId, kind, targetId) {
      userId = validateUser(userId);
      validateFavorite(kind, targetId);
      const connection = await pool.getConnection();
      let inTransaction = false;
      try {
        await connection.beginTransaction();
        inTransaction = true;
        // Serialize changes for this user even when a favorite doesn't exist.
        await connection.execute("INSERT INTO favorite_user_locks (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = user_id", [userId]);
        const [rows] = await connection.execute("SELECT id FROM favorites WHERE user_id = ? AND kind = ? AND target_id = ? FOR UPDATE", [userId, kind, targetId]);
        if (rows.length) {
          await connection.execute("DELETE FROM favorites WHERE user_id = ? AND kind = ? AND target_id = ?", [userId, kind, targetId]);
        } else {
          await connection.execute("INSERT INTO favorites (id, user_id, kind, target_id) VALUES (?, ?, ?, ?)", [randomUUID(), userId, kind, targetId]);
        }
        await connection.commit();
        inTransaction = false;
      } catch (error) {
        if (inTransaction) {
          try { await connection.rollback(); } catch { /* preserve the original error */ }
        }
        throw error;
      } finally {
        connection.release();
      }
    },
  };
}
