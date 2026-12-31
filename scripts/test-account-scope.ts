import assert from "node:assert/strict";
import { HttpCollectionsRepository, HttpFavoritesRepository, HttpPinnedToolsRepository, HttpPresetRepository, HttpRecentToolsRepository, HttpWorkflowRepository } from "../src/platform/http-repositories";
import { AdaptiveWorkflowRepository } from "../src/platform/adaptive-repositories";

const originalFetch = globalThis.fetch;
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "Content-Type": "application/json" } });
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const wf = { id: "example", name: "Example", description: "", steps: [], source: "custom" as const, createdAt: "2026-01-01", updatedAt: "2026-01-01", version: 1 as const };
const preset = { id: "example", toolId: "json", name: "Example", config: {}, createdAt: "2026-01-01", updatedAt: "2026-01-01", version: 1 as const };
const tests = [
  { name: "favorites toggle", repo: new HttpFavoritesRepository(), mutate: (r: HttpFavoritesRepository) => r.toggle("tool", "json") },
  { name: "favorites ensure", repo: new HttpFavoritesRepository(), mutate: (r: HttpFavoritesRepository) => r.ensure("tool", "json") },
  { name: "recent", repo: new HttpRecentToolsRepository(), mutate: (r: HttpRecentToolsRepository) => r.record("json") },
  { name: "workflows", repo: new HttpWorkflowRepository(), mutate: (r: HttpWorkflowRepository) => r.save(wf) },
  { name: "presets", repo: new HttpPresetRepository(), mutate: (r: HttpPresetRepository) => r.save(preset) },
  { name: "pinned", repo: new HttpPinnedToolsRepository(), mutate: (r: HttpPinnedToolsRepository) => r.pin("json") },
  { name: "collections", repo: new HttpCollectionsRepository(), mutate: (r: HttpCollectionsRepository) => r.create({ name: "Example" }) },
];
try {
  // If an account changes while CSRF initialization is pending, no mutation
  // should be dispatched later under the next account's cookies.
  let releaseCsrf!: (response: Response) => void;
  let writesBeforeCsrf = 0;
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    if (String(url) === "/api/auth/csrf") return await new Promise<Response>(resolve => { releaseCsrf = resolve; });
    writesBeforeCsrf++; return json({});
  }) as typeof fetch;
  const beforeDispatch = new HttpFavoritesRepository();
  beforeDispatch.setUserScope("a");
  const pendingCsrf = beforeDispatch.toggle("tool", "json");
  await tick();
  beforeDispatch.setUserScope("b");
  releaseCsrf(json({ token: "test" }));
  await assert.rejects(pendingCsrf, /Account changed/);
  assert.equal(writesBeforeCsrf, 0, "scope must be rechecked before dispatch after CSRF initialization");

  for (const test of tests) {
    let resolveMutation!: (response: Response) => void;
    let writes = 0, reads = 0;
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) === "/api/auth/csrf") return json({ token: "test" });
      if (String(init?.method ?? "GET") === "GET") { reads++; return json([]); }
      writes++;
      return await new Promise<Response>(resolve => { resolveMutation = resolve; });
    }) as typeof fetch;
    const repo = test.repo as any;
    repo.setUserScope("a");
    const pending = (test.mutate as (r: any) => Promise<unknown>)(repo);
    await tick();
    assert.equal(writes, 1, `${test.name}: mutation began`);
    repo.setUserScope("b");
    resolveMutation(json({}));
    await assert.rejects(pending, /Account changed/, `${test.name}: stale completion must be rejected`);
    assert.equal(reads, 0, `${test.name}: no follow-up read under the new account`);
  }
  // A scope change during the post-mutation refresh must also suppress its result.
  for (const test of tests) {
    let resolveRead!: (response: Response) => void;
    let reads = 0;
    globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url) === "/api/auth/csrf") return json({ token: "test" });
      if (String(init?.method ?? "GET") !== "GET") return json({});
      reads++;
      return await new Promise<Response>(resolve => { resolveRead = resolve; });
    }) as typeof fetch;
    const repo = test.repo as any;
    repo.setUserScope("a");
    const emitted: unknown[] = [];
    const stop = repo.channel.subscribe((items: unknown) => emitted.push(items));
    const pending = (test.mutate as (r: any) => Promise<unknown>)(repo);
    await tick();
    assert.equal(reads, 1, `${test.name}: refresh started`);
    repo.setUserScope("b");
    resolveRead(json([]));
    await assert.rejects(pending, /Account changed/, `${test.name}: stale refresh must be rejected`);
    assert.deepEqual(emitted, [], `${test.name}: stale data not broadcast`);
    stop();
  }
  // Old requests started by subscriptions must not publish after account switch.
  for (const test of tests) {
    const pendingReads: ((response: Response) => void)[] = [];
    globalThis.fetch = (async () => await new Promise<Response>(resolve => pendingReads.push(resolve))) as typeof fetch;
    const repo = test.repo as any;
    repo.setUserScope("a");
    const seenA: unknown[] = [], seenB: unknown[] = [];
    const stopA = repo.subscribe((items: unknown) => seenA.push(items));
    await tick();
    repo.setUserScope("b");
    const stopB = repo.subscribe((items: unknown) => seenB.push(items));
    await tick();
    assert.equal(pendingReads.length, 2, `${test.name}: separate account reads`);
    pendingReads[1](json([])); await tick();
    pendingReads[0](json([])); await tick();
    assert.deepEqual(seenA, [], `${test.name}: old account response suppressed`);
    assert.deepEqual(seenB, [[]], `${test.name}: current account response delivered`);
    stopA(); stopB();
  }
  // Adaptive binding also discards emissions from an unsubscribed source, even
  // if a repository does not cancel its own in-flight callback.
  let authListener!: (user: { id: string } | null) => void;
  const auth = { subscribe(listener: typeof authListener) { authListener = listener; listener(null); return () => {}; } };
  const callbacks: Array<(items: unknown[]) => void> = [];
  const local = { subscribe(fn: (items: unknown[]) => void) { callbacks.push(fn); return () => {}; } };
  const cloud = { subscribe(fn: (items: unknown[]) => void) { callbacks.push(fn); return () => {}; }, setUserScope() {} };
  const adaptive = new AdaptiveWorkflowRepository(auth as any, local as any, cloud as any);
  const observed: unknown[] = [];
  adaptive.subscribe(items => observed.push(items));
  authListener({ id: "a" });
  const old = callbacks.at(-1)!;
  authListener({ id: "b" });
  const current = callbacks.at(-1)!;
  current([wf]); old([{ ...wf, id: "old-account" }]);
  assert.deepEqual(observed.at(-1), [wf], "superseded source callback must be ignored");
  console.log("Account scope checks passed for stale subscriptions, delayed mutations and adaptive source changes (mocked HTTP only).");
} finally {
  globalThis.fetch = originalFetch;
}
