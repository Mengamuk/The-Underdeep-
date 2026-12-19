import type { BattleRules, LiveEnemyDef } from '../systems/battle/types.js';

export const BATTLE_RULES: BattleRules = {
  baseDamage: 2,
  tagDamage: { blade: 2 },
  tagGuard: { tough: 1 },
  openingBonus: 2,
  dazzleRounds: 3,
  escape: { base: 0.5, stunned: 0.25, hobbled: 0.25, committed: 0.15, min: 0.1, max: 0.9 },
  speed: { you: 1, hobbled: 0.7 },
};

/** Live behaviour, keyed by the enemy ids in `content/combat.ts`. */
export const LIVE_ENEMIES: Record<string, LiveEnemyDef> = {
  gnawling: {
    speed: 1.25,
    hp: 6,
    damage: 2,
    intents: [
      { intent: 'stalk', weight: 2 },
      { intent: 'lunge', weight: 3 },
    ],
    injuries: [{ id: 'bleeding', chance: 0.15 }],
    fleeAt: 0.25,
    reacts: { noise: true },
  },
  ridge_stalker: {
    speed: 0.8,
    hp: 14,
    damage: 4,
    intents: [
      { intent: 'stalk', weight: 3, when: 'fresh' },
      { intent: 'lunge', weight: 3 },
      { intent: 'charge', weight: 2, when: 'fresh' },
      { intent: 'frenzy', weight: 4, when: 'wounded' },
    ],
    injuries: [
      { id: 'wound', chance: 0.3 },
      { id: 'bleeding', chance: 0.25 },
      { id: 'fracture', chance: 0.08 },
    ],
    fleeAt: 0.2,
    reacts: { light: true, noise: true },
  },
  glimmerjaw: {
    speed: 1,
    hp: 10,
    damage: 3,
    intents: [
      { intent: 'stalk', weight: 2, when: 'fresh' },
      { intent: 'lunge', weight: 4 },
      { intent: 'frenzy', weight: 3, when: 'wounded' },
    ],
    injuries: [
      { id: 'wound', chance: 0.25 },
      { id: 'bleeding', chance: 0.2 },
    ],
    fleeAt: 0.2,
    reacts: { light: true, noise: true },
  },
  deep_stalker: {
    speed: 0.6,
    hp: 24,
    damage: 6,
    intents: [
      { intent: 'ambush', weight: 2, when: 'fresh' },
      { intent: 'charge', weight: 3 },
      { intent: 'guard', weight: 2, when: 'fresh' },
      { intent: 'frenzy', weight: 4, when: 'wounded' },
    ],
    injuries: [
      { id: 'fracture', chance: 0.2 },
      { id: 'bleeding', chance: 0.3 },
      { id: 'concussion', chance: 0.15 },
    ],
    reacts: { light: true, noise: true },
  },
};
