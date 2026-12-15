// Combat contracts. Tactical combat is an independent system with its own state and its own engine;
// the scene engine never runs it. Only the contracts exist in this milestone, so that equipment,
// relics, traits, items and encounters can be written against them now.
import type { HexCoord } from '../../core/hex.js';
import type { Rng } from '../../core/rng.js';
import type { Severity, Character } from '../character/types.js';
import type { ItemCost } from '../inventory/types.js';

// ---- definitions (content) -------------------------------------------------------------------

export interface EnemyDef {
  id: string;
  name: string;
  description: string;
  /** Hidden capabilities and weaknesses, in the same vocabulary as characters. */
  tags: string[];
  /** Ids of behaviour rule sets the engine understands (hunts by sound, flees when hurt, ...). */
  behaviours: string[];
  codex?: string;
}

export interface CombatDef {
  id: string;
  title: string;
  /** Which registered engine runs it. */
  engine: string;
  enemies: { enemy: string; count: number }[];
  /** Tags describing the place: dark, narrow, crystal, unstable ... Engines and equipment can react to them. */
  environment: string[];
}

// ---- state ---------------------------------------------------------------------------------------

export type Side = 'player' | 'ally' | 'enemy';

export interface Combatant {
  id: string;
  side: Side;
  /** Enemy definition id; null for the player and allies. */
  defId: string | null;
  tags: string[];
  status: string[];
  cell: HexCoord | null;
}

export type CombatOutcome = 'victory' | 'defeat' | 'fled' | 'withdrawn' | 'avoided';

export interface CombatState {
  defId: string;
  engineId: string;
  round: number;
  /** Index into `combatants` of whoever acts next. */
  turn: number;
  combatants: Combatant[];
  environment: string[];
  log: string[];
  outcome: CombatOutcome | null;
  /** Engine-private bookkeeping. */
  data: Record<string, number>;
}

export type CombatActionKind = 'attack' | 'defend' | 'use_item' | 'ability' | 'move' | 'interact' | 'retreat' | 'wait';

export interface CombatAction {
  kind: CombatActionKind;
  actorId: string;
  targetId?: string;
  itemId?: string;
  abilityId?: string;
  to?: HexCoord;
  /** An environmental feature to use: a ledge, a lamp, a loose crystal. */
  interact?: string;
}

/** What combat hands back to the rest of the game. Applied by state/, never by the engine itself. */
export interface CombatResult {
  outcome: CombatOutcome;
  injuries: { condition: string; severity: Severity }[];
  loot: ItemCost[];
  consumed: ItemCost[];
  discoveries: string[];
  notes: string[];
}

export interface CombatContext {
  character: Character;
  /** The character's current hidden tags, already including equipment, relics and conditions. */
  tags: Set<string>;
  enemies: Record<string, EnemyDef>;
}

export interface CombatEngine {
  id: string;
  start(def: CombatDef, ctx: CombatContext, rng: Rng): CombatState;
  legalActions(state: CombatState, ctx: CombatContext): CombatAction[];
  act(state: CombatState, action: CombatAction, ctx: CombatContext, rng: Rng): CombatState;
  /** Non-null once the fight is over. */
  result(state: CombatState): CombatResult | null;
}
