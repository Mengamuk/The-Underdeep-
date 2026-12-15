import type { Cond } from '../../core/cond.js';
import type { HexCoord } from '../../core/hex.js';
import type { ItemCost } from '../inventory/types.js';

// ---- definitions (content) -------------------------------------------------------------------

export type PoiKind = 'encounter' | 'resource' | 'lore' | 'refuge';

/** A point of interest: one thing to do at a location. */
export interface PoiDef {
  id: string;
  name: string;
  description: string;
  kind: PoiKind;
  encounterId?: string; // kind: encounter
  yields?: ItemCost[]; // kind: resource (taken once)
  codex?: string; // kind: lore
  text?: string; // what happens when it is used (resource, lore)
  /** Not listed until found. */
  hidden?: boolean;
  requires?: Cond[];
}

export interface LocationDef {
  id: string;
  pois: PoiDef[];
  /** Entered automatically the first time the hex is reached. */
  autoPoi?: string;
}

export interface RegionHexDef {
  coord: HexCoord;
  name: string;
  description: string;
  location?: LocationDef;
}

/** A region has its own hex map, and a position on the world map. */
export interface RegionDef {
  id: string;
  name: string;
  description: string;
  worldCoord: HexCoord;
  entry: HexCoord;
  hexes: RegionHexDef[];
}

/** A passage between regions, such as a lift or a stair. */
export interface RegionLink {
  id: string;
  from: { region: string; hex: HexCoord };
  to: { region: string; hex: HexCoord };
  label: string;
  text: string;
  requires?: Cond[];
}

export interface WorldDef {
  start: { region: string; hex: HexCoord };
  regions: RegionDef[];
  links: RegionLink[];
}

// ---- state -------------------------------------------------------------------------------------

export type RegionKnowledge = 'glimpsed' | 'entered';
export type HexKnowledge = 'glimpsed' | 'visited';
/** A hex with every point of interest used up is "explored"; that is derived, not stored. */
export type HexState = 'unknown' | HexKnowledge | 'explored';

export interface PoiProgress {
  found: boolean;
  visits: number;
  done: boolean;
}

export interface WorldPosition {
  region: string;
  hex: HexCoord;
}

export interface WorldState {
  position: WorldPosition;
  regions: Record<string, RegionKnowledge>;
  /** Keyed by `region:q,r`. */
  hexes: Record<string, HexKnowledge>;
  pois: Record<string, PoiProgress>;
  /** Persistent changes to the world, by id. */
  changes: Record<string, number>;
}
