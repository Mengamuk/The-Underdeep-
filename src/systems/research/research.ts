// Research projects and production recipes. They queue work in the Refuge; the Refuge completes it.
import { canAfford, spend } from '../inventory/inventory.js';
import { hasFacility, type Result } from '../refuge/refuge.js';
import type { Job, RefugeDefs, RefugeState } from '../refuge/types.js';

const fail = (error: string): Result => ({ ok: false, error });

export function researchBlocker(r: RefugeState, defs: RefugeDefs, id: string): string | null {
  const d = defs.research[id];
  if (!d) return 'There is no such study.';
  if (r.research.done.includes(id)) return 'That is already understood.';
  if (r.jobs.some((j) => j.kind === 'research' && j.ref === id)) return 'It is already being studied.';
  if (!d.requires.every((x) => r.research.done.includes(x))) return 'It builds on something not yet understood.';
  if (d.facility && !hasFacility(r, defs.refuge, d.facility)) return 'There is nowhere suitable to study it.';
  if (!canAfford(r.storage, d.cost)) return 'The storerooms do not hold what that needs.';
  return null;
}

export function startResearch(r: RefugeState, defs: RefugeDefs, id: string): Result {
  const why = researchBlocker(r, defs, id);
  if (why) return fail(why);
  const d = defs.research[id]!;
  spend(r.storage, d.cost);
  const job: Job = { id: `job${r.nextId++}`, kind: 'research', ref: id, workers: [], startedAt: r.clock, completesAt: r.clock + d.duration };
  r.jobs.push(job);
  return { ok: true };
}

export function recipeBlocker(r: RefugeState, defs: RefugeDefs, id: string): string | null {
  const d = defs.recipes[id];
  if (!d) return 'There is no such recipe.';
  if (d.requiresResearch && !r.research.done.includes(d.requiresResearch)) return 'Nobody here knows how to make that yet.';
  if (d.facility && !hasFacility(r, defs.refuge, d.facility)) return 'There is nowhere to make it.';
  if (!canAfford(r.storage, d.inputs)) return 'The storerooms do not hold what that needs.';
  return null;
}

export const canCraft = (r: RefugeState, defs: RefugeDefs, id: string): boolean => recipeBlocker(r, defs, id) === null;

export function startProduction(r: RefugeState, defs: RefugeDefs, id: string): Result {
  const why = recipeBlocker(r, defs, id);
  if (why) return fail(why);
  const d = defs.recipes[id]!;
  spend(r.storage, d.inputs);
  r.jobs.push({ id: `job${r.nextId++}`, kind: 'production', ref: id, workers: [], startedAt: r.clock, completesAt: r.clock + d.duration });
  return { ok: true };
}
