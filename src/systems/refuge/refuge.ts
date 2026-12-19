// The Refuge: the data model and its basic operations. This is deliberately not a simulation:
// it holds people, buildings, storage and queued work, and completes work when the clock advances.
// Functions mutate the RefugeState they are given; callers pass a copy.
import { addTo, canCarry, countIn, removeFrom } from '../inventory/inventory.js';
import type { Loadout } from '../inventory/types.js';
import type { Assignment, Building, Inhabitant, Job, JobKind, RefugeDef, RefugeDefs, RefugeState } from './types.js';

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };

export function createRefuge(def: RefugeDef): RefugeState {
  const buildings: Building[] = Object.values(def.buildings).map((b) => ({ id: b.id, state: b.startsBuilt ? 'built' : 'planned', progress: 0, garrison: [] }));
  const r: RefugeState = {
    clock: 0,
    inhabitants: def.inhabitants.map((i) => ({ id: i.id, name: i.name, traits: [...i.traits], assignment: null })),
    buildings,
    beds: [],
    storage: [],
    jobs: [],
    research: { done: [] },
    discoveries: [],
    nextId: 1,
    lastSyncAt: null,
  };
  return r;
}

export const building = (r: RefugeState, id: string): Building | undefined => r.buildings.find((x) => x.id === id);
export const inhabitant = (r: RefugeState, id: string): Inhabitant | undefined => r.inhabitants.find((x) => x.id === id);

/** Whether a building of this id (or category) stands. */
export function hasFacility(r: RefugeState, def: RefugeDef, idOrCategory: string): boolean {
  return r.buildings.some((x) => x.state === 'built' && (x.id === idOrCategory || def.buildings[x.id]?.category === idOrCategory));
}

/** How many people the Refuge can house: the sleeping places in the bunks, if they stand. */
export function capacity(r: RefugeState, def: RefugeDef): number {
  return r.buildings.reduce((n, b) => n + (b.state === 'built' ? (def.buildings[b.id]?.housing ?? 0) : 0), 0);
}
export const spaceLeft = (r: RefugeState, def: RefugeDef): number => capacity(r, def) - r.inhabitants.length;

/** The healer is on duty when the infirmary stands and somebody who can heal lives here. */
export const healerOnDuty = (r: RefugeState, def: RefugeDef): boolean =>
  hasFacility(r, def, 'infirmary') && def.inhabitants.some((d) => d.healer && inhabitant(r, d.id));

export const bedCount = (def: RefugeDef): number => Object.values(def.buildings).reduce((n, b) => n + (b.beds ?? 0), 0);

// ---- people ------------------------------------------------------------------------------------

export function addInhabitant(r: RefugeState, def: RefugeDef, who: { id: string; name: string; traits?: string[] }): Result {
  if (spaceLeft(r, def) <= 0) return fail('The bunks are full.');
  if (inhabitant(r, who.id)) return fail('They are already here.');
  r.inhabitants.push({ id: who.id, name: who.name, traits: [...(who.traits ?? [])], assignment: null });
  return OK;
}

/** Takes a person out of every garrison. Used when they set out, or are reassigned. */
export function leaveGarrisons(r: RefugeState, who: string): void {
  for (const b of r.buildings) b.garrison = b.garrison.filter((g) => g !== who);
}

/** Garrison somebody at a building, to build it or to work it. They can only be in one place. */
export function garrison(r: RefugeState, def: RefugeDef, who: string, buildingId: string): Result {
  const b = building(r, buildingId);
  const d = def.buildings[buildingId];
  if (!b || !d) return fail('There is no such building.');
  if (b.state === 'planned') return fail('Nothing is being built there yet.');
  if (b.garrison.includes(who)) return OK;
  if (d.slots <= 0) return fail('Nobody can be stationed there.');
  if (b.garrison.length >= d.slots) return fail('Every post there is taken.');
  const person = inhabitant(r, who);
  if (person && def.inhabitants.find((x) => x.id === who)?.healer) return fail('They are needed in the infirmary.');
  leaveGarrisons(r, who);
  b.garrison.push(who);
  if (person) person.assignment = { kind: 'garrison', buildingId };
  return OK;
}

export function ungarrison(r: RefugeState, who: string): void {
  leaveGarrisons(r, who);
  const person = inhabitant(r, who);
  if (person?.assignment?.kind === 'garrison') person.assignment = null;
}

export function assign(r: RefugeState, def: RefugeDef, inhabitantId: string, a: Assignment | null): Result {
  const who = inhabitant(r, inhabitantId);
  if (!who) return fail('Nobody here by that name.');
  if (def.inhabitants.find((x) => x.id === inhabitantId)?.healer && a) return fail('They are needed in the infirmary.');
  if (a?.kind === 'garrison') return garrison(r, def, inhabitantId, a.buildingId);
  if (a?.kind === 'job') {
    const job = r.jobs.find((j) => j.id === a.jobId);
    if (!job) return fail('There is no such work.');
    if (!job.workers.includes(who.id)) job.workers.push(who.id);
  }
  if (who.assignment?.kind === 'garrison') leaveGarrisons(r, who.id);
  // Leaving a job removes the worker from it.
  if (who.assignment?.kind === 'job') {
    const old = who.assignment;
    const j = r.jobs.find((x) => x.id === old.jobId);
    if (j && !(a?.kind === 'job' && a.jobId === j.id)) j.workers = j.workers.filter((w) => w !== who.id);
  }
  who.assignment = a;
  return OK;
}

// ---- beds ------------------------------------------------------------------------------------------

export function admit(r: RefugeState, def: RefugeDef, who: string): Result {
  if (!hasFacility(r, def, 'infirmary')) return fail('There is no infirmary yet.');
  if (r.beds.includes(who)) return OK;
  if (r.beds.length >= bedCount(def)) return fail('Every bed is taken.');
  r.beds.push(who);
  return OK;
}
export const discharge = (r: RefugeState, who: string): void => {
  r.beds = r.beds.filter((b) => b !== who);
};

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

// ---- construction ------------------------------------------------------------------------------------

/** Begin building. Costs time only: it goes at one worker-tick a tick, and every garrisoned pair of hands adds one more. */
export function startConstruction(r: RefugeState, def: RefugeDef, buildingId: string): Result {
  const b = building(r, buildingId);
  const d = def.buildings[buildingId];
  if (!b || !d) return fail('There is no such building.');
  if (b.state === 'built') return fail('It already stands.');
  if (b.state === 'building') return fail('Work has already begun there.');
  b.state = 'building';
  b.progress = 0;
  return OK;
}

/** Progress per tick for a building under construction. */
export const buildRate = (b: Building): number => 1 + b.garrison.length;

/** Advance a single building by whole or partial ticks. Returns the ids of buildings finished. */
function advanceBuilding(r: RefugeState, def: RefugeDef, b: Building, ticksIn: number): boolean {
  const d = def.buildings[b.id];
  if (!d) return false;
  let ticks = ticksIn;
  let finished = false;
  if (b.state === 'building') {
    const rate = buildRate(b);
    const need = (d.buildTime - b.progress) / rate;
    if (ticks < need) {
      b.progress += ticks * rate;
      return false;
    }
    ticks -= need;
    b.state = 'built';
    b.progress = 0;
    finished = true;
  }
  if (b.state === 'built' && d.produces && b.garrison.length > 0 && ticks > 0) {
    b.progress += ticks * b.garrison.length;
    const batches = Math.floor(b.progress / d.produces.every);
    if (batches > 0) {
      addTo(r.storage, d.produces.item, batches * d.produces.qty);
      b.progress -= batches * d.produces.every;
    }
  }
  return finished;
}

// ---- work ------------------------------------------------------------------------------------------

export function queue(r: RefugeState, kind: JobKind, ref: string, duration: number): Job {
  const job: Job = { id: `job${r.nextId++}`, kind, ref, workers: [], startedAt: r.clock, completesAt: r.clock + duration };
  r.jobs.push(job);
  return job;
}

export interface Advanced {
  jobs: Job[];
  built: string[];
}

/** Advance the clock and finish whatever work is due. Returns the jobs and buildings that finished. */
export function advance(r: RefugeState, defs: RefugeDefs, ticks: number): Advanced {
  const t = Math.max(0, ticks);
  r.clock += t;
  const built: string[] = [];
  for (const b of r.buildings) if (advanceBuilding(r, defs.refuge, b, t)) built.push(b.id);
  const due = r.jobs.filter((j) => j.completesAt <= r.clock);
  for (const job of due) {
    complete(r, defs, job);
    r.jobs.splice(r.jobs.indexOf(job), 1);
    for (const w of job.workers) {
      const who = inhabitant(r, w);
      if (who?.assignment?.kind === 'job' && who.assignment.jobId === job.id) who.assignment = null;
    }
  }
  return { jobs: due, built };
}

function complete(r: RefugeState, defs: RefugeDefs, job: Job): void {
  if (job.kind === 'research') {
    if (!r.research.done.includes(job.ref)) r.research.done.push(job.ref);
  } else {
    for (const o of defs.recipes[job.ref]?.outputs ?? []) addTo(r.storage, o.item, o.qty);
  }
}

