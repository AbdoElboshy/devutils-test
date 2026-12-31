import type { AuthProvider, FavoritesRepository, PresetRepository, RecentToolsRepository, WorkflowRepository } from "./contracts";

export type LocalMergePreview = {
  favorites: number;
  recentTools: number;
  workflows: number;
  presets: number;
};

export class PartialLocalMergeError extends Error {
  constructor(readonly processed: LocalMergePreview, cause: unknown) {
    super(`Merge stopped after ${processed.favorites} favorites, ${processed.recentTools} recent tools, ${processed.workflows} workflows and ${processed.presets} presets were processed. The last request may have succeeded; inspect the original account before retrying. ${cause instanceof Error ? cause.message : "The request failed."}`);
  }
}

export class AccountMergeService {
  private userId: string | null = null;
  private generation = 0;
  constructor(
    auth: AuthProvider,
    private localFavorites: FavoritesRepository,
    private localRecent: RecentToolsRepository,
    private localWorkflows: WorkflowRepository,
    private localPresets: PresetRepository,
    private cloudFavorites: FavoritesRepository,
    private cloudRecent: RecentToolsRepository,
    private cloudWorkflows: WorkflowRepository,
    private cloudPresets: PresetRepository,
    private readonly newId: () => string = () => {
      if (typeof crypto.randomUUID !== "function") throw new Error("Secure ID generation is unavailable. Merge was not started.");
      return `local-${crypto.randomUUID()}`;
    },
  ) {
    auth.subscribe((user) => {
      const id = user?.id ?? null;
      if (id !== this.userId) { this.userId = id; this.generation++; }
    });
  }

  async preview(): Promise<LocalMergePreview> {
    const [favorites, recent, workflows, presets] = await Promise.all([this.localFavorites.list(), this.localRecent.list(), this.localWorkflows.list(), this.localPresets.list()]);
    return { favorites: favorites.length, recentTools: recent.length, workflows: workflows.length, presets: presets.length };
  }

  // Workflows and presets are copied with new IDs. A merge is not atomic:
  // already-dispatched requests can complete even after a session change.
  async merge(expectedUserId: string): Promise<LocalMergePreview> {
    const processed: LocalMergePreview = { favorites: 0, recentTools: 0, workflows: 0, presets: 0 };
    const generation = this.generation;
    const check = () => {
      if (!expectedUserId || this.userId !== expectedUserId || generation !== this.generation) throw new Error("Account changed or its session could not be confirmed.");
    };
    const checked = async <T>(request: () => Promise<T>): Promise<T> => { check(); const result = await request(); check(); return result; };
    try {
      const [localFavorites, localRecent, localWorkflows, localPresets, cloudWorkflows, cloudPresets] = await checked(() => Promise.all([
        this.localFavorites.list(), this.localRecent.list(), this.localWorkflows.list(), this.localPresets.list(), this.cloudWorkflows.list(), this.cloudPresets.list(),
      ]));
      const usedIds = new Set([...cloudWorkflows.map((item) => item.id), ...cloudPresets.map((item) => item.id)]);
      const uniqueId = () => {
        for (let attempt = 0; attempt < 10; attempt++) {
          const id = this.newId();
          if (id && id.length <= 200 && !usedIds.has(id)) { usedIds.add(id); return id; }
        }
        throw new Error("Could not allocate a new merge ID.");
      };
      const workflowCopies = localWorkflows.map((workflow) => ({ workflow, id: uniqueId() }));
      const presetCopies = localPresets.map((preset) => ({ preset, id: uniqueId() }));
      if (new Set(localWorkflows.map((workflow) => workflow.id)).size !== localWorkflows.length) throw new Error("Local workflows contain duplicate IDs; merge was not started.");
      const workflowIds = new Map(workflowCopies.map(({ workflow, id }) => [workflow.id, id]));
      for (const { workflow, id } of workflowCopies) {
        await checked(() => this.cloudWorkflows.save({ ...workflow, id })); processed.workflows++;
      }
      for (const { preset, id } of presetCopies) {
        await checked(() => this.cloudPresets.save({ ...preset, id })); processed.presets++;
      }
      const favoritesSeen = new Set<string>();
      for (const favorite of localFavorites) {
        const id = favorite.kind === "workflow" ? workflowIds.get(favorite.targetId) ?? favorite.targetId : favorite.targetId;
        const key = `${favorite.kind}\0${id}`;
        if (favoritesSeen.has(key)) continue;
        favoritesSeen.add(key);
        await checked(() => this.cloudFavorites.ensure(favorite.kind, id)); processed.favorites++;
      }
      const recentSeen = new Set<string>();
      for (const recent of localRecent) {
        if (recentSeen.has(recent.toolId)) continue;
        recentSeen.add(recent.toolId);
        await checked(() => this.cloudRecent.record(recent.toolId)); processed.recentTools++;
      }
      return processed;
    } catch (cause) { throw new PartialLocalMergeError(processed, cause); }
  }
}
