import assert from "node:assert/strict";
import { createMySqlFavoritesRepository } from "../server/mysql/favorites.mjs";

// Contract tests with a fake pool. Not a MySQL or HTTP integration test.
const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
let calls = [], found = [], failure = null;
const connection = {
  async beginTransaction() { calls.push(["begin"]); },
  async execute(sql, params) { calls.push([sql, params]); if (failure && sql.startsWith(failure)) throw new Error("injected failure"); return [sql.startsWith("SELECT") ? found : {}]; },
  async commit() { calls.push(["commit"]); },
  async rollback() { calls.push(["rollback"]); },
  release() { calls.push(["release"]); },
};
const pool = {
  async execute(sql, params) { calls.push([sql, params]); return [[{ id: "one" }]]; },
  async getConnection() { calls.push(["getConnection"]); return connection; },
};
const repo = createMySqlFavoritesRepository(pool);
assert.deepEqual(await repo.list(userA), [{ id: "one" }]);
assert.match(calls[0][0], /WHERE user_id = \?/);
assert.deepEqual(calls[0][1], [userA]);
await repo.list(userB.toUpperCase());
assert.deepEqual(calls[1][1], [userB]);
calls = [];
await repo.toggle(userA, "tool", "json-formatter");
assert.deepEqual(calls.map((c) => c[0].split(" ")[0]), ["getConnection", "begin", "INSERT", "SELECT", "INSERT", "commit", "release"]);
assert.deepEqual(calls[3][1], [userA, "tool", "json-formatter"]);
assert.deepEqual(calls[4][1].slice(1), [userA, "tool", "json-formatter"]);
found = [{ id: "old" }]; calls = [];
await repo.toggle(userB, "workflow", "example");
assert.match(calls[4][0], /DELETE FROM favorites WHERE user_id = \?/);
assert.deepEqual(calls[4][1], [userB, "workflow", "example"]);
calls = []; failure = "DELETE";
await assert.rejects(() => repo.toggle(userA, "tool", "one"), /injected failure/);
assert.deepEqual(calls.slice(-2).map((c) => c[0]), ["rollback", "release"]);
assert.ok(!calls.some((c) => c[0] === "commit"));
calls = []; failure = null;
await assert.rejects(() => repo.toggle("not-a-user", "tool", "one"), TypeError);
await assert.rejects(() => repo.toggle(userA, "invalid", "one"), TypeError);
await assert.rejects(() => repo.toggle(userA, "tool", ""), TypeError);
await assert.rejects(() => repo.toggle(userA, "tool", "x".repeat(201)), TypeError);
assert.deepEqual(calls, []);
console.log("MySQL favorites repository contract checks passed (fake pool; no real database used).");
