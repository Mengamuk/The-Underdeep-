import type { ItemCost, ItemInstance } from '../inventory/types.js';
import type { RecipeDef, ResearchDef } from '../research/types.js';

// ---- definitions (content) -------------------------------------------------------------------

export type FacilityCategory = 'hearth' | 'dwelling' | 'storage' | 'workshop' | 'laboratory' | 'infirmary' | 'kitchen';

export interface FacilityDef {
  id: string;
  name: string;
  description: string;
  category: FacilityCategory;
  cost: ItemCost[];
  /** Clock ticks to build. */
  buildTime: number;
  requiresResearch?: string;
}

export type RoomCondition = 'ruined' | 'cleared' | 'built';

export interface RoomDef {
  id: string;
  name: string;
  description: string;
  cell: { x: number; y: number };
  state: RoomCondition;
  facility?: string;
}

export interface InhabitantDef {
  id: string;
  name: string;
  traits: string[];
}

export interface RefugeDef {
  /** How many people the Refuge can hold to begin with. */
  capacity: number;
  grid: { w: number; h: number };
  rooms: RoomDef[];
  inhabitants: InhabitantDef[];
  facilities: Record<string, FacilityDef>;
  startingStorage: ItemCost[];
  /** Real time per clock tick, in milliseconds. A placeholder pace until the design sets one. */
  tickMs: number;
  /** Ticks needed to clear a ruined room. */
  repairTime: number;
}

// ---- state -------------------------------------------------------------------------------------

export type JobKind = 'production' | 'research' | 'construction' | 'repair';

export interface Job {
  id: string;
  kind: JobKind;
  /** Facility id (construction), recipe id (production), research id (research), room id (repair). */
  ref: string;
  roomId?: string;
  workers: string[];
  startedAt: number;
  completesAt: number;
}

export type Assignment = { kind: 'job'; jobId: string } | { kind: 'post'; roomId: string } | { kind: 'rest' };

/** Inhabitants are lighter than player characters: traits and an assignment. */
export interface Inhabitant {
  id: string;
  name: string;
  traits: string[];
  assignment: Assignment | null;
}

export interface Room {
  id: string;
  name: string;
  description: string;
  cell: { x: number; y: number };
  state: RoomCondition;
  facility: string | null;
}

export interface RefugeState {
  /** Abstract time. Whatever drives it (turns, expeditions, real time) is decided elsewhere. */
  clock: number;
  capacity: number;
  inhabitants: Inhabitant[];
  rooms: Room[];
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
