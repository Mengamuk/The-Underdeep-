// The Refuge: the data model and its basic operations. This is deliberately not a simulation:
// it holds people, rooms, storage and queued work, and completes work when the clock advances.
// Functions mutate the RefugeState they are given; callers pass a copy.
import { addTo, canCarry, countIn, removeFrom, spend } from '../inventory/inventory.js';
import type { Loadout } from '../inventory/types.js';
import type { Assignment, FacilityDef, Inhabitant, Job, JobKind, RefugeDef, RefugeDefs, RefugeState, Room } from './types.js';

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };

export function createRefuge(def: RefugeDef): RefugeState {
  const r: RefugeState = {
    clock: 0,
    capacity: def.capacity,
    inhabitants: def.inhabitants.map((i) => ({ id: i.id, name: i.name, traits: [...i.traits], assignment: null })),
    rooms: def.rooms.map((x) => ({ id: x.id, name: x.name, description: x.description, cell: { ...x.cell }, state: x.state, facility: x.facility ?? null })),
    storage: [],
    jobs: [],
    research: { done: [] },
    discoveries: [],
    nextId: 1,
    lastSyncAt: null,
  };
  for (const c of def.startingStorage) {
    addTo(r.storage, c.item, c.qty);
    r.discoveries.push(`item:${c.item}`);
  }
  return r;
}

export const room = (r: RefugeState, id: string): Room | undefined => r.rooms.find((x) => x.id === id);
export const inhabitant = (r: RefugeState, id: string): Inhabitant | undefined => r.inhabitants.find((x) => x.id === id);
export const spaceLeft = (r: RefugeState): number => r.capacity - r.inhabitants.length;

/** Whether a facility of this id (or category) stands in a built room. */
export function hasFacility(r: RefugeState, def: RefugeDef, idOrCategory: string): boolean {
  return r.rooms.some((x) => {
    if (x.state !== 'built' || !x.facility) return false;
    return x.facility === idOrCategory || def.facilities[x.facility]?.category === idOrCategory;
  });
}

// ---- people ------------------------------------------------------------------------------------

export function addInhabitant(r: RefugeState, who: { id: string; name: string; traits?: string[] }): Result {
  if (spaceLeft(r) <= 0) return fail('The Refuge is full.');
  if (inhabitant(r, who.id)) return fail('They are already here.');
  r.inhabitants.push({ id: who.id, name: who.name, traits: [...(who.traits ?? [])], assignment: null });
  return OK;
}

export function assign(r: RefugeState, inhabitantId: string, a: Assignment | null): Result {
  const who = inhabitant(r, inhabitantId);
  if (!who) return fail('Nobody here by that name.');
  if (a?.kind === 'job') {
    const job = r.jobs.find((j) => j.id === a.jobId);
    if (!job) return fail('There is no such work.');
    if (!job.workers.includes(who.id)) job.workers.push(who.id);
  }
  if (a?.kind === 'post' && !room(r, a.roomId)) return fail('There is no such room.');
  // Leaving a job removes the worker from it.
  if (who.assignment?.kind === 'job') {
    const old = who.assignment;
    const j = r.jobs.find((x) => x.id === old.jobId);
    if (j && !(a?.kind === 'job' && a.jobId === j.id)) j.workers = j.workers.filter((w) => w !== who.id);
  }
  who.assignment = a;
  return OK;
}

// ---- storage ---------------------------------------------------------------------------------------

/** Move items from a character's pack into shared storage. Only the pack, never what is equipped. */
export function deposit(r: RefugeState, from: Loadout, itemId: string, qty = 1): Result {
  if (countIn(from.inventory, itemId) < qty) return fail('You are not carrying enough of that.');
  removeFrom(from.inventory, itemId, qty);
  addTo(r.storage, itemId, qty);
  return OK;
}

export function withdraw(r: RefugeState, to: Loadout, itemId: string, qty = 1, limit = Infinity): Result {
  if (countIn(r.storage, itemId) < qty) return fail('There is not enough of that in storage.');
  if (!canCarry(to, itemId, limit)) return fail('Your pack is full.');
  removeFrom(r.storage, itemId, qty);
  addTo(to.inventory, itemId, qty);
  return OK;
}

// ---- work ------------------------------------------------------------------------------------------

function queue(r: RefugeState, kind: JobKind, ref: string, duration: number, roomId?: string): Job {
  const job: Job = { id: `job${r.nextId++}`, kind, ref, workers: [], startedAt: r.clock, completesAt: r.clock + duration, ...(roomId ? { roomId } : {}) };
  r.jobs.push(job);
  return job;
}

export const busy = (r: RefugeState, roomId: string): boolean => r.jobs.some((j) => j.roomId === roomId);

export function startRepair(r: RefugeState, defs: RefugeDefs, roomId: string): Result {
  const x = room(r, roomId);
  if (!x) return fail('There is no such room.');
  if (x.state !== 'ruined') return fail('It does not need repairing.');
  if (busy(r, roomId)) return fail('Work is already under way there.');
  queue(r, 'repair', roomId, defs.refuge.repairTime, roomId);
  return OK;
}

export function startConstruction(r: RefugeState, defs: RefugeDefs, roomId: string, facilityId: string): Result {
  const x = room(r, roomId);
  const f: FacilityDef | undefined = defs.refuge.facilities[facilityId];
  if (!x || !f) return fail('There is no such room or facility.');
  if (x.state !== 'cleared') return fail(x.state === 'ruined' ? 'The room must be cleared first.' : 'The room is already in use.');
  if (busy(r, roomId)) return fail('Work is already under way there.');
  if (f.requiresResearch && !r.research.done.includes(f.requiresResearch)) return fail('Nobody here knows how to build that yet.');
  if (!spend(r.storage, f.cost)) return fail('The storerooms do not hold what that needs.');
  queue(r, 'construction', facilityId, f.buildTime, roomId);
  return OK;
}

/** Advance the clock and finish whatever work is due. Returns the jobs that finished. */
export function advance(r: RefugeState, defs: RefugeDefs, ticks: number): Job[] {
  r.clock += Math.max(0, ticks);
  const due = r.jobs.filter((j) => j.completesAt <= r.clock);
  for (const job of due) {
    complete(r, defs, job);
    r.jobs.splice(r.jobs.indexOf(job), 1);
    for (const w of job.workers) {
      const who = inhabitant(r, w);
      if (who?.assignment?.kind === 'job' && who.assignment.jobId === job.id) who.assignment = null;
    }
  }
  return due;
}

function complete(r: RefugeState, defs: RefugeDefs, job: Job): void {
  if (job.kind === 'repair') {
    const x = room(r, job.ref);
    if (x) x.state = 'cleared';
  } else if (job.kind === 'construction') {
    const x = job.roomId ? room(r, job.roomId) : undefined;
    if (x) {
      x.state = 'built';
      x.facility = job.ref;
    }
  } else if (job.kind === 'research') {
    if (!r.research.done.includes(job.ref)) r.research.done.push(job.ref);
  } else {
    for (const o of defs.recipes[job.ref]?.outputs ?? []) addTo(r.storage, o.item, o.qty);
  }
}

