import type { CollectionsRepository, FavoritesRepository, PinnedToolsRepository, PresetRepository, WorkflowRepository } from "./contracts";
import type { Favorite, SavedPreset, SavedWorkflow } from "./models";

type Reference = { kind: Favorite["kind"]; targetId: string };
type PortableCollection = { name: string; description: string; items: Reference[] };
export type AccountExport = { favorites: Reference[]; workflows: SavedWorkflow[]; presets: SavedPreset[]; pinned: { toolId: string }[]; collections: PortableCollection[] };
export type ImportCounts = { workflows: number; presets: number; favoritesProcessed: number; pinnedProcessed: number; collections: number; items: number; skippedCollections: number };
type Repositories = { favorites: FavoritesRepository; workflows: WorkflowRepository; presets: PresetRepository; pinned: PinnedToolsRepository; collections: CollectionsRepository };
const kinds = ["tool", "toolkit", "workflow", "integration"];
const sensitiveKey = /(?:password|passwd|secret|token|jwt|private.?key|api.?key|certificate|pem|env.?value|authorization|cookie)/i;
const fail = (message: string): never => { throw new Error(`Invalid export: ${message}`); };
const obj = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : fail("expected an object.");
const str = (value: unknown, field: string, max: number, optional = false): string => {
  if (typeof value !== "string" || value.length > max || (!optional && !value.trim())) return fail(`${field} must be ${optional ? "" : "nonempty and "}at most ${max} characters.`);
  return value;
};
const arr = (value: unknown, field: string, max = 1000): unknown[] => Array.isArray(value) && value.length <= max ? value : fail(`${field} must be an array with at most ${max} entries.`);
function config(value: unknown): Record<string, string | number | boolean> {
  const source = obj(value);
  const result: Record<string, string | number | boolean> = Object.create(null);
  for (const [key, entry] of Object.entries(source)) {
    if (!key || key.length > 100 || sensitiveKey.test(key) || ["__proto__", "constructor", "prototype"].includes(key) || !["string", "number", "boolean"].includes(typeof entry) || (typeof entry === "number" && !Number.isFinite(entry)) || String(entry).length > 2000) fail("configuration contains unsupported or sensitive values.");
    result[key] = entry as string | number | boolean;
  }
  return result;
}
function reference(value: unknown): Reference {
  const row = obj(value);
  const kind = str(row.kind, "kind", 30);
  if (!kinds.includes(kind)) fail("unknown item kind.");
  return { kind: kind as Favorite["kind"], targetId: str(row.targetId, "target ID", 200) };
}

/** Validate the entire file before issuing any write. */
export function parseAccountExport(text: string): AccountExport {
  const root = obj(JSON.parse(text));
  if (root.format !== "devutils-export" || root.version !== 1) fail("unsupported format or version.");
  const workflowIds = new Set<string>();
  const workflows = arr(root.workflows, "workflows").map((entry) => {
    const row = obj(entry); const id = str(row.id, "workflow ID", 200);
    if (workflowIds.has(id)) fail("duplicate workflow ID."); workflowIds.add(id);
    const steps = arr(row.steps, "workflow steps", 30).map((value) => {
      const step = obj(value);
      return { id: str(step.id, "step ID", 200), operationId: str(step.operationId, "operation ID", 200), label: str(step.label, "step label", 100), ...(step.config === undefined ? {} : { config: config(step.config) }) };
    });
    return { id, name: str(row.name, "workflow name", 100), description: str(row.description, "workflow description", 500, true), steps, source: row.source === "template" ? "template" as const : "custom" as const, createdAt: str(row.createdAt, "createdAt", 100), updatedAt: str(row.updatedAt, "updatedAt", 100), version: 1 as const };
  });
  const presets = arr(root.presets, "presets").map((entry) => {
    const row = obj(entry);
    return { id: str(row.id, "preset ID", 200), name: str(row.name, "preset name", 100), toolId: str(row.toolId, "tool ID", 200), config: config(row.config), createdAt: str(row.createdAt, "createdAt", 100), updatedAt: str(row.updatedAt, "updatedAt", 100), version: 1 as const };
  });
  const favorites = arr(root.favorites, "favorites").map(reference);
  const pinned = arr(root.pinned, "pinned").map((entry) => ({ toolId: str(obj(entry).toolId, "tool ID", 200) }));
  const collections = arr(root.collections, "collections").map((entry) => {
    const row = obj(entry);
    return { name: str(row.name, "collection name", 60).trim(), description: str(row.description, "collection description", 200, true), items: arr(row.items, "collection items", 100).map(reference) };
  });
  return { favorites, workflows, presets, pinned, collections };
}

export class PartialAccountImportError extends Error {
  constructor(readonly counts: ImportCounts, cause: unknown) {
    super(`Import stopped after ${counts.workflows} workflows, ${counts.presets} presets, ${counts.favoritesProcessed} favorites, ${counts.pinnedProcessed} pins, ${counts.collections} collections and ${counts.items} collection items were processed. The last request may have succeeded; inspect your account before retrying. ${cause instanceof Error ? cause.message : "The request failed."}`);
  }
}

/** Import as new workflow/preset copies; existing collections are never modified. */
export async function importAccountExport(data: AccountExport, repos: Repositories, assertScope: () => void, newId: () => string): Promise<ImportCounts> {
  const counts: ImportCounts = { workflows: 0, presets: 0, favoritesProcessed: 0, pinnedProcessed: 0, collections: 0, items: 0, skippedCollections: 0 };
  const workflowIds = new Map<string, string>();
  const checked = async <T>(action: () => Promise<T>): Promise<T> => { assertScope(); const result = await action(); assertScope(); return result; };
  try {
    // Fail before writing if the current collection names cannot be read.
    const [existing, savedWorkflows, savedPresets] = await checked(() => Promise.all([repos.collections.list(), repos.workflows.list(), repos.presets.list()]));
    const names = new Set(existing.map(item => item.name));
    const usedIds = new Set([...savedWorkflows.map(item => item.id), ...savedPresets.map(item => item.id)]);
    const uniqueId = () => {
      for (let i = 0; i < 10; i++) {
        const id = newId();
        if (id && id.length <= 200 && !usedIds.has(id)) { usedIds.add(id); return id; }
      }
      throw new Error("Could not allocate a new import ID.");
    };
    for (const workflow of data.workflows) {
      const id = uniqueId();
      await checked(() => repos.workflows.save({ ...workflow, id }));
      workflowIds.set(workflow.id, id); counts.workflows++;
    }
    for (const preset of data.presets) { await checked(() => repos.presets.save({ ...preset, id: uniqueId() })); counts.presets++; }
    const mapReference = (item: Reference): Reference => ({ ...item, targetId: item.kind === "workflow" ? workflowIds.get(item.targetId) ?? item.targetId : item.targetId });
    const favoritesSeen = new Set<string>();
    for (const item of data.favorites.map(mapReference)) {
      const key = `${item.kind}\0${item.targetId}`; if (favoritesSeen.has(key)) continue; favoritesSeen.add(key);
      await checked(() => repos.favorites.ensure(item.kind, item.targetId)); counts.favoritesProcessed++;
    }
    const pinnedSeen = new Set<string>();
    for (const item of data.pinned) { if (pinnedSeen.has(item.toolId)) continue; pinnedSeen.add(item.toolId); await checked(() => repos.pinned.pin(item.toolId)); counts.pinnedProcessed++; }
    for (const collection of data.collections) {
      if (names.has(collection.name)) { counts.skippedCollections++; continue; }
      const created = await checked(() => repos.collections.create({ name: collection.name, description: collection.description }));
      names.add(collection.name); counts.collections++;
      const seenItems = new Set<string>();
      for (const item of collection.items.map(mapReference)) {
        // The database uniqueness constraint is collection_id + target_id.
        if (seenItems.has(item.targetId)) continue; seenItems.add(item.targetId);
        await checked(() => repos.collections.addItem(created.id, item.kind, item.targetId)); counts.items++;
      }
    }
    return counts;
  } catch (cause) { throw new PartialAccountImportError(counts, cause); }
}
