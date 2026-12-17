// Destructive to the target's schema: CI-only, never point this at a real server.
// The MySQL service and its devutils_ci_favorites database must be disposable.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import mysql from "mysql2/promise";
import { createMySqlFavoritesRepository } from "../server/mysql/favorites.mjs";

if (process.env.DEVUTILS_DISPOSABLE_MYSQL !== "yes" || !["devutils_ci_favorites", "devutils_ci_node"].includes(process.env.MYSQL_DATABASE)) {
  throw new Error("Refusing to run: a dedicated disposable CI database is required.");
}
const pool = mysql.createPool({
  ...(process.env.MYSQL_SOCKET ? { socketPath: process.env.MYSQL_SOCKET } : { host: process.env.MYSQL_HOST ?? "127.0.0.1" }),
  port: Number(process.env.MYSQL_PORT ?? 3306),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
  timezone: "Z", connectionLimit: 8, multipleStatements: true,
});
try {
  const [tables] = await pool.query("SHOW TABLES");
  assert.equal(tables.length, 0, "Test database must be empty; refusing to change an existing schema");
  await pool.query(await readFile(new URL("../server/mysql/migrations/001_favorites.sql", import.meta.url), "utf8"));
  const repo = createMySqlFavoritesRepository(pool);
  const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await repo.toggle(a, "tool", "json");
  assert.equal((await repo.list(a)).length, 1);
  assert.equal((await repo.list(a.toUpperCase())).length, 1, "UUID case variants must address the same user");
  assert.equal((await repo.list(b)).length, 0);
  await repo.toggle(b, "tool", "json");
  await repo.toggle(a, "tool", "json");
  assert.equal((await repo.list(a)).length, 0);
  assert.equal((await repo.list(b)).length, 1);
  await Promise.all(Array.from({ length: 10 }, () => repo.toggle(a, "tool", "concurrent")));
  assert.equal((await repo.list(a)).length, 0, "even number of simultaneous toggles must cancel out");
  await Promise.all(Array.from({ length: 11 }, () => repo.toggle(a, "tool", "concurrent")));
  assert.deepEqual((await repo.list(a)).map((row) => row.target_id), ["concurrent"]);
  await repo.toggle(a, "tool", "Case");
  await repo.toggle(a, "tool", "case");
  assert.equal((await repo.list(a)).length, 3, "target IDs must preserve case distinctions");
  console.log("MySQL integration passed: schema, isolation, case distinctions and concurrent toggles.");
} finally {
  await pool.end();
}
