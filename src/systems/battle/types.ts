// A fight you actually play: a handful of choices, a visible enemy intention, real consequences.
// Separate from the asynchronous encounter record, which still carries help, deadlines and the shared state.
import type { HexCoord } from '../../core/hex.js';

export type Intent = 'charge' | 'lunge' | 'stalk' | 'guard' | 'ambush' | 'frenzy' | 'retreat';
export type Distance = 'close' | 'far';
export type FightResult = 'won' | 'fled' | 'enemy_fled' | 'lured' | 'lost';

export interface IntentWeight {
  intent: Intent;
  weight: number;
  /** Only while the enemy is above (fresh) or at/below (wounded) half strength. */
  when?: 'fresh' | 'wounded';
}

/** How an enemy behaves in a live fight. Numbers are internal; the player sees the tells and its condition in words. */
export interface LiveEnemyDef {
  hp: number;
  damage: number;
  intents: IntentWeight[];
  /** Chance, per hit taken, of each injury. */
  injuries: { id: string; chance: number }[];
  /** Fraction of its strength at which it breaks off. */
  fleeAt?: number;
  /** What it does when you use these. */
  reacts: { light?: boolean; noise?: boolean };
}

export interface BattleRules {
  baseDamage: number;
  /** Extra damage dealt by tags the character has (a blade, a weapon, ...). */
  tagDamage: Record<string, number>;
  /** Damage shaved off every hit by tags the character has (tough hide, armour). Never below 1 damage. */
  tagGuard: Record<string, number>;
  /** Extra damage against an enemy that is stunned or dazzled. */
  openingBonus: number;
  /** Rounds an enemy is dazzled by a flare. */
  dazzleRounds: number;
  /** Escape chance and its modifiers. */
  escape: { base: number; far: number; stunned: number; hobbled: number; committed: number; min: number; max: number };
  /** Chance that repositioning avoids a lunge outright. */
  dodgeLunge: number;
}

export interface LiveFight {
  /** The asynchronous encounter record this fight settles, if it came from one. */
  encounterId: string | null;
  poiId: string;
  enemyId: string;
  site: { region: string; hex: HexCoord };
  /** Where you came from, if you break away. */
  from: { region: string; hex: HexCoord };
  hp: number;
  maxHp: number;
  /** Real time (ms) the fight began, so an abandoned one can be settled. */
  startedAt: number;
  round: number;
  distance: Distance;
  /** What it will do when this round plays out. Shown to the player. */
  intent: Intent;
  dazzled: number;
  stunned: number;
  /** A bonus for the first blow, from the ability readied beforehand. */
  opener: number;
  /** Surprised: the fight began without any chance to prepare. */
  ambushed: boolean;
  /** What happened in the round just played, as events for the screen to show. Never prose. */
  events: BattleEvent[];
}

/** What the screen animates. Structured on purpose: the engine says what happened, the interface shows it. */
export type BattleEvent =
  | { t: 'strike'; weak: boolean }
  | { t: 'brace' }
  | { t: 'move'; to: Distance }
  | { t: 'flare'; worked: boolean }
  | { t: 'bell'; worked: boolean }
  | { t: 'bandage'; worked: boolean }
  | { t: 'break_away'; worked: boolean }
  | { t: 'hurt'; heavy: boolean; blocked: boolean }
  | { t: 'injury'; id: string }
  | { t: 'foe_misses'; why: 'dodged' | 'short' }
  | { t: 'foe_reels' }
  | { t: 'foe_blind' }
  | { t: 'foe_dazed' }
  | { t: 'foe_closes' }
  | { t: 'foe_waits' }
  | { t: 'foe_flees' }
  | { t: 'foe_down' }
  | { t: 'you_down' };

export type BattleAction =
  | { kind: 'attack' }
  | { kind: 'defend' }
  | { kind: 'reposition' }
  | { kind: 'item'; item: string }
  | { kind: 'escape' };
