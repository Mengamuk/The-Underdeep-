// The composition of every system's definitions (Content) and state (GameState).
// This is the only place that knows about all of them.
import type { CharacterDefs, Character, ConditionDef, TraitDef } from '../systems/character/types.js';
import type { CodexDef } from '../systems/codex/types.js';
import type { CombatDef, CombatRules, EncounterRecord, EnemyDef } from '../systems/combat/types.js';
import type { ItemDef } from '../systems/inventory/types.js';
import type { BattleRules, LiveEnemyDef, LiveFight } from '../systems/battle/types.js';
import type { InjuryDef } from '../systems/health/types.js';
import type { BotState } from '../systems/bots/types.js';
import type { RefugeDef, RefugeState } from '../systems/refuge/types.js';
import type { RecipeDef, ResearchDef } from '../systems/research/types.js';
import type { WorldDef, WorldState } from '../systems/world/types.js';

export interface Content extends CharacterDefs {
  items: Record<string, ItemDef>;
  traits: Record<string, TraitDef>;
  conditions: Record<string, ConditionDef>;
  injuries: Record<string, InjuryDef>;
  live: Record<string, LiveEnemyDef>;
  battle: BattleRules;
  codex: Record<string, CodexDef>;
  world: WorldDef;
  refuge: RefugeDef;
  research: Record<string, ResearchDef>;
  recipes: Record<string, RecipeDef>;
  enemies: Record<string, EnemyDef>;
  combats: Record<string, CombatDef>;
  combat: CombatRules;
  /** How many places the pack has. Each kind of item takes one place, however many you hold. */
  carrySlots: number;
  /** A multiplier on every ambush chance (default 1). A tuning knob: 0 makes the world quiet. */
  ambushRate?: number;
  /** The Codex entry a discovery unlocks, by discovery key (`item:glimmer_shard`). */
  discoveryCodex: Record<string, string>;
  startingTraits: string[];
  startingItems: { item: string; qty: number; equip?: boolean }[];
}

export interface GameState {
  version: number;
  rngState: number;
  character: Character;
  world: WorldState;
  refuge: RefugeState;
  /** Simulated explorers for beta testing. Empty unless the owner adds some. */
  bots: BotState;
  /** The asynchronous fight this character is committed to, if any. Locks travel and equipment. */
  engagement: string | null;
  /** Shared encounter records. Local for now; a server-backed store can replace this without changing the rules. */
  encounters: Record<string, EncounterRecord>;
  /** The fight whose aftermath has not been shown to the player yet. */
  pendingReport: string | null;
  /** A fight being played round by round, or null. */
  fight: LiveFight | null;
  /** Set when the character has died. */
  dead: { region: string; hex: { q: number; r: number }; at: number } | null;
  /** Run-level flags. */
  flags: Record<string, number>;
  /** Persistent across expeditions. */
  codex: string[];
  /** Things found out in the world that the Refuge has not yet been shown: `item:<id>`, `creature:<id>`. Lost if the explorer dies. */
  finds: string[];
}

export type StepResult = { ok: true; state: GameState } | { ok: false; state: GameState; error: string };
