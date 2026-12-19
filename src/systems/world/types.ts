import type { Cond } from '../../core/cond.js';
import type { HexCoord } from '../../core/hex.js';
import type { ItemCost, ItemInstance } from '../inventory/types.js';
import type { SiteDef } from '../interact/types.js';

// ---- definitions (content) -------------------------------------------------------------------

export type PoiKind = 'resource' | 'lore' | 'refuge' | 'hostile' | 'site';

/** A point of interest: one thing to do at a location. */
export interface PoiDef {
  id: string;
  name: string;
  description: string;
  kind: PoiKind;
  yields?: ItemCost[]; // kind: resource (taken once)
  codex?: string; // kind: lore
  combatId?: string; // kind: hostile (a fight: prepared in the open, then played live or settled automatically)
  site?: SiteDef; // kind: site (an interactive location with actions, tools and stages)
  /**
   * Not listed until found. A hidden hostile site is a lurker: invisible, harmless, and cannot block searching,
   * until something disturbs it.
   */
  hidden?: boolean;
  requires?: Cond[];
}

export interface LocationDef {
  id: string;
  pois: PoiDef[];
}

/** Something found by searching an ordinary hex. */
export interface SalvageEntry {
  item: string;
  qty: number;
  /** 0..1 */
  chance: number;
}

/** A hint about a neighbouring hex, shown only to someone who could notice it. Deliberately vague. */
export interface ClueDef {
  id: string;
  /** The neighbour the clue is about. */
  about: HexCoord;
  text: string;
  /** Traits, gear or tags that let the character notice it. Everyone, when omitted. */
  when?: Cond[];
}

export interface RegionHexDef {
  coord: HexCoord;
  name: string;
  description: string;
  location?: LocationDef;
  /** What searching turns up. Absent: nothing to find. */
  salvage?: SalvageEntry[];
  /** How many times the hex can be searched before it is picked clean. Default 2. */
  searchLimit?: number;
  /** Hidden points of interest that a search reveals, in order: the nth search reveals the nth entry. */
  reveals?: string[];
  clues?: ClueDef[];
  /** A search here may disturb a hidden hostile site. Occasional. */
  ambush?: { poi: string; chance: number };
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

/** What a character who died was carrying, left where they fell for anyone to take. */
export interface Cache {
  id: string;
  region: string;
  hex: HexCoord;
  from: string;
  items: ItemInstance[];
}

export interface WorldState {
  position: WorldPosition;
  regions: Record<string, RegionKnowledge>;
  /** Keyed by `region:q,r`. */
  hexes: Record<string, HexKnowledge>;
  pois: Record<string, PoiProgress>;
  /**
   * Persistent changes to the world, by id. A value of 1 is permanent; any larger value is the real time
   * (ms) the change lasts until.
   */
  changes: Record<string, number>;
  caches: Cache[];
  /** Finite deposits: how much is left, by deposit id. A deposit that is absent has not been touched. */
  deposits: Record<string, number>;
  /** How many times each hex has been searched, keyed like `hexes`. */
  searched: Record<string, number>;
  /** When each hex was last searched (ms), so searches can come back slowly. */
  searchedAt?: Record<string, number>;
  /** How far a multi-stage location has progressed, by location id. */
  stages: Record<string, number>;
}
