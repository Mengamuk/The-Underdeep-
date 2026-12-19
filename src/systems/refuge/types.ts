import type { ItemCost, ItemInstance } from '../inventory/types.js';
import type { RecipeDef, ResearchDef } from '../research/types.js';

// ---- definitions (content) -------------------------------------------------------------------

export type BuildingCategory = 'storage' | 'dwelling' | 'infirmary' | 'production';

/** A kind of building. There is one of each; all of them can be built from the first day. */
export interface BuildingDef {
  id: string;
  name: string;
  description: string;
  category: BuildingCategory;
  /** Where it stands in the settlement picture. */
  cell: { x: number; y: number };
  /** Worker-ticks of labour to build it. Costs time only. */
  buildTime: number;
  /** How many people can be garrisoned here, to build it or to work it. */
  slots: number;
  /** Whether it already stands when the game begins. */
  startsBuilt: boolean;
  /** Dwelling: how many people can sleep here. */
  housing?: number;
  /** Infirmary: how many patients can rest here. */
  beds?: number;
  /** Production: one batch of this for every `every` worker-ticks of garrisoned labour. */
  produces?: { item: string; qty: number; every: number };
}

export interface InhabitantDef {
  id: string;
  name: string;
  traits: string[];
  /** The healer runs the infirmary and cannot be sent elsewhere. */
  healer?: boolean;
}

export interface RefugeDef {
  grid: { w: number; h: number };
  buildings: Record<string, BuildingDef>;
  inhabitants: InhabitantDef[];
  /** Real time per clock tick, in milliseconds. A placeholder pace until the design sets one. */
  tickMs: number;
}

// ---- state -------------------------------------------------------------------------------------

export type JobKind = 'production' | 'research';

export interface Job {
  id: string;
  kind: JobKind;
  /** Recipe id (production) or research id (research). */
  ref: string;
  workers: string[];
  startedAt: number;
  completesAt: number;
}

export type Assignment = { kind: 'job'; jobId: string } | { kind: 'garrison'; buildingId: string } | { kind: 'rest' };

/** Inhabitants are lighter than player characters: traits and an assignment. */
export interface Inhabitant {
  id: string;
  name: string;
  traits: string[];
  assignment: Assignment | null;
}

export type BuildingState = 'planned' | 'building' | 'built';

export interface Building {
  id: string;
  state: BuildingState;
  /** Worker-ticks of building done, or of production banked towards the next batch. */
  progress: number;
  /** Who is garrisoned here: inhabitants, the player (`player`) and bots. */
  garrison: string[];
}

export interface RefugeState {
  /** Abstract time. Whatever drives it (turns, expeditions, real time) is decided elsewhere. */
  clock: number;
  inhabitants: Inhabitant[];
  buildings: Building[];
  /** Who is resting in an infirmary bed. */
  beds: string[];
  storage: ItemInstance[];
  jobs: Job[];
  research: { done: string[] };
  /** What the settlement has been shown and understands: `item:<id>` and `creature:<id>`. Recorded when a find is brought home. */
  discoveries: string[];
  nextId: number;
  /** Wall-clock time (ms) the clock was last brought up to date; null until first synced. */
  lastSyncAt?: number | null;
}

/** The definitions the Refuge needs to complete work. */
export interface RefugeDefs {
  refuge: RefugeDef;
  research: Record<string, ResearchDef>;
  recipes: Record<string, RecipeDef>;
}

