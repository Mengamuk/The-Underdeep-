// Asynchronous, automated combat. There are no turns, no rounds and no grid. A hostile site becomes a
// persistent EncounterRecord; people prepare and may join over real time; at a deadline (or when the
// initiator chooses) the record is resolved by a pure function into an outcome with consequences.
import type { HexCoord } from '../../core/hex.js';
import type { DayCycle } from '../../core/time.js';
import type { Severity } from '../character/types.js';
import type { ItemCost } from '../inventory/types.js';

// ---- definitions (content) -------------------------------------------------------------------

/** 0: vermin, never lethal. 1: dangerous, lethal only in a disaster. 2: deadly, lethal sooner. */
export type Tier = 0 | 1 | 2;

export interface LootEntry {
  item: string;
  qty: number;
  /** 0..1 */
  chance: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  description: string;
  tier: Tier;
  /** Hidden tags, in the same vocabulary as characters. */
  tags: string[];
  /** Ids of behaviours in `CombatRules.behaviours`. */
  behaviours: string[];
  /** Strike needed to put it down. Internal; never shown. */
  toughness: number;
  /** Guard needed to stand against it. Internal; never shown. */
  menace: number;
  /** Keys are participant tags, `item:<id>` or `ability:<id>`; values are extra strike when brought. */
  weaknesses: Record<string, number>;
  loot: LootEntry[];
  codex?: string;
  /** Whether a group that is outmatched can slip away. Default: true, except for tier 2. */
  escapable?: boolean;
}

export interface CombatDef {
  id: string;
  title: string;
  enemies: { enemy: string; count: number }[];
  /** Tags describing the place: dark, narrow ... Resolved through `CombatRules.environments`. */
  environment: string[];
  maxParticipants: number;
  /** How long a cleared site stays clear, in real milliseconds. */
  respawnMs?: number;
}

export interface Power {
  strike?: number;
  guard?: number;
  cunning?: number;
}

export interface AbilityDef {
  id: string;
  name: string;
  description: string;
  /** Tags a participant must have to ready it. */
  requires: string[];
  edge: Power;
}

/** A tag's, or an environment's, effect. All numbers are internal. */
export interface EnvEffect {
  /** At most this many participants count fully. */
  maxEffective?: number;
  /** Added to the enemy's menace (night, for example). */
  menace?: number;
  /** Participants without `tag` get `edge` added (usually negative). */
  unless?: { tag: string; edge: Power };
}

export interface Modifier {
  /** Matches participant tags, `item:<id>` or `ability:<id>`. */
  whenAny: string[];
  /** Count once per matching participant, instead of once for the group. */
  each?: boolean;
  menace?: number;
  toughness?: number;
  group?: Power;
}

export interface CombatRules {
  tagPower: Record<string, Power>;
  /** Power of a readied item, by item id. */
  itemPower: Record<string, Power>;
  abilities: Record<string, AbilityDef>;
  environments: Record<string, EnvEffect>;
  behaviours: Record<string, Modifier[]>;
  /** Contribution of the 1st, 2nd, 3rd... participant. The last value repeats. */
  crowding: number[];
  /** How far a draw may move a margin either way. */
  swing: number;
  /** Margin by which a win counts as a rout. */
  routAt: number;
  /** Fraction of the enemy's menace that, if unmet, turns a failure into a disaster. */
  disasterRatio: number;
  /** Harm a participant must take to die in a disaster, by enemy tier. `null` means never. */
  lethalHarm: [null, number, number];
  /** Harm that makes an injury minor, and serious. */
  hurtHarm: number;
  seriousHarm: number;
  /** The condition injuries use. */
  injury: string;
  dayCycle: DayCycle;
  /** Shortest time help is given, even when night is close. */
  minWindowMs: number;
  /** Longest an encounter may wait. */
  maxWindowMs: number;
  /** Environment tag added when an encounter resolves at night. */
  nightTag: string;
}

// ---- state: a persistent, shared record --------------------------------------------------------

export type Stance = 'fight' | 'withdraw_if_outmatched';
export type EncounterStatus = 'preparing' | 'resolved' | 'withdrawn';
export type Band = 'rout' | 'victory' | 'costly_victory' | 'stalemate' | 'retreat' | 'disaster' | 'withdrawn';
export type Fate = 'unharmed' | 'hurt' | 'badly_hurt' | 'dead';

export interface Readied {
  ability: string | null;
  items: ItemCost[];
}

export interface Participant {
  id: string;
  /** A player's character, or a simulated helper from the Refuge. */
  kind: 'explorer' | 'local';
  name: string;
  joinedAt: number;
  /** Hidden tags as they were when this participant joined. */
  tags: string[];
  readied: Readied;
  status: 'ready' | 'withdrawn';
}

export interface ParticipantResult {
  fate: Fate;
  injuries: { condition: string; severity: Severity }[];
  loot: ItemCost[];
  consumed: ItemCost[];
  discoveries: string[];
}

export interface WorldEffect {
  change: string;
  /** Real time (ms) the change lasts until, if it fades. */
  until?: number;
}

export interface EncounterOutcome {
  band: Band;
  resolvedAt: number;
  atNight: boolean;
  story: string[];
  results: Record<string, ParticipantResult>;
  world: WorldEffect[];
  /** Participants whose result has already been applied to their own save. */
  appliedTo: string[];
}

export interface EncounterRecord {
  id: string;
  defId: string;
  site: { region: string; hex: HexCoord; poiId: string };
  status: EncounterStatus;
  createdAt: number;
  resolveAt: number;
  initiatorId: string;
  stance: Stance;
  /** Fixed at creation. All variance in the outcome comes from this. */
  seed: number;
  call: { raisedAt: number; text: string } | null;
  /** In join order, which matters for determinism. */
  participants: Participant[];
  outcome: EncounterOutcome | null;
}

/** How the situation looks to the person standing in it. Words, never numbers. */
export type Danger = 'manageable' | 'risky' | 'deadly';

/** The definitions resolution needs. `Content` satisfies this. */
export interface CombatDefs {
  enemies: Record<string, EnemyDef>;
  combats: Record<string, CombatDef>;
  combat: CombatRules;
  items: Record<string, { name: string }>;
}
