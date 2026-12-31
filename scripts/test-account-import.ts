import assert from "node:assert/strict";
import { importAccountExport, parseAccountExport, PartialAccountImportError } from "../src/platform/account-portability";

const workflow = { id: "existing-workflow", name: "My workflow", description: "", steps: [{ id: "step-1", operationId: "json.validate", label: "Validate" }], source: "custom", createdAt: "2026-01-01", updatedAt: "2026-01-01", version: 1 };
const preset = { id: "existing-preset", name: "My preset", toolId: "json", config: {}, createdAt: "2026-01-01", updatedAt: "2026-01-01", version: 1 };
const raw = { format: "devutils-export", version: 1, favorites: [{ kind: "workflow", targetId: "existing-workflow" }, { kind: "tool", targetId: "json" }, { kind: "tool", targetId: "json" }], workflows: [workflow], presets: [preset], pinned: [{ toolId: "json" }, { toolId: "json" }], collections: [{ name: "Existing collection", description: "", items: [] }, { name: "New collection", description: "desc", items: [{ kind: "workflow", targetId: "existing-workflow" }] }] };
const data = parseAccountExport(JSON.stringify(raw));
assert.throws(() => parseAccountExport(JSON.stringify({ ...raw, version: 2 })), /unsupported/);
assert.throws(() => parseAccountExport(JSON.stringify({ ...raw, favorites: [null] })), /Invalid export/);
assert.throws(() => parseAccountExport(JSON.stringify({ ...raw, workflows: [workflow, workflow] })), /duplicate/);
assert.throws(() => parseAccountExport(JSON.stringify({ ...raw, presets: [{ ...preset, config: { token: "never-persist" } }] })), /sensitive/);
let savedWorkflows: any[] = [], savedPresets: any[] = [], addedFavorites: any[] = [], pinned: string[] = [], collections: any[] = [], items: any[] = [];
let failItem = false, account = "a", ids = ["existing-workflow", "import-workflow", "existing-preset", "import-preset"];
const repo = {
  workflows: { list: async () => [workflow], save: async (value: unknown) => { savedWorkflows.push(value); return value; } },
  presets: { list: async () => [preset], save: async (value: unknown) => { savedPresets.push(value); return value; } },
  favorites: { ensure: async (kind: string, id: string) => { addedFavorites.push([kind, id]); return []; }, toggle: () => { throw new Error("Toggle must not be used"); } },
  pinned: { pin: async (id: string) => { pinned.push(id); return []; } },
  collections: { list: async () => [{ name: "Existing collection" }], create: async (entry: unknown) => { collections.push(entry); return { id: "new-collection" }; }, addItem: async (...args: unknown[]) => { if (failItem) throw new Error("network unavailable"); items.push(args); return []; } },
} as any;
const guard = () => { if (account !== "a") throw new Error("Account changed"); };
const nextId = () => ids.shift()!;
const counts = await importAccountExport(data, repo, guard, nextId);
assert.deepEqual(savedWorkflows.map(x => x.id), ["import-workflow"]);
assert.deepEqual(savedPresets.map(x => x.id), ["import-preset"]);
assert.deepEqual(addedFavorites, [["workflow", "import-workflow"], ["tool", "json"]]);
assert.deepEqual(pinned, ["json"]);
assert.deepEqual(collections, [{ name: "New collection", description: "desc" }]);
assert.deepEqual(items, [["new-collection", "workflow", "import-workflow"]]);
assert.deepEqual(counts, { workflows: 1, presets: 1, favoritesProcessed: 2, pinnedProcessed: 1, collections: 1, items: 1, skippedCollections: 1 });
ids = ["w2", "p2"]; failItem = true;
await assert.rejects(importAccountExport(data, repo, guard, nextId), (cause: unknown) => {
  assert.ok(cause instanceof PartialAccountImportError);
  assert.equal(cause.counts.collections, 1);
  assert.equal(cause.counts.items, 0);
  assert.match(cause.message, /last request may have succeeded/);
  return true;
});
account = "b";
await assert.rejects(importAccountExport(data, repo, guard, () => "unused"), /Account changed/);
console.log("Account import checks passed for validation, copied IDs, references, duplicates, partial failures and account changes (mocked repositories).");
