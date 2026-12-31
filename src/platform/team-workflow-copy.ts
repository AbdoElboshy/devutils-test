import type { WorkflowRepository } from "./contracts";
import type { SavedWorkflow } from "./models";

type SharedWorkflow = { name: string; description: string; steps: Array<{ id: string; operationId: string; label?: string; config?: Record<string, boolean | number | string> }> };
/** Copy to a fresh ID, never intentionally upsert the shared workflow's ID. */
export async function copyTeamWorkflow(workflow: SharedWorkflow, repository: WorkflowRepository, checkScope: () => void, generateId: () => string = () => `team-copy-${crypto.randomUUID()}`): Promise<SavedWorkflow> {
  checkScope();
  const existing = await repository.list();
  checkScope();
  const ids = new Set(existing.map((item) => item.id));
  let id = "";
  for (let i = 0; i < 10; i++) {
    const candidate = generateId();
    if (candidate && candidate.length <= 200 && !ids.has(candidate)) { id = candidate; break; }
  }
  if (!id) throw new Error("Could not allocate a new workflow ID.");
  const now = new Date().toISOString();
  const value: SavedWorkflow = { id, name: `${workflow.name} (team copy)`.slice(0, 100), description: workflow.description, steps: workflow.steps.map(step => ({ ...step, label: step.label || step.operationId })), source: "custom", createdAt: now, updatedAt: now, version: 1 };
  checkScope();
  try { const saved = await repository.save(value); checkScope(); return saved; }
  catch { throw new Error("Could not confirm the workflow copy. Inspect your saved workflows before retrying."); }
}
