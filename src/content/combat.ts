// Placeholder combat content. Every number here is internal and none of it is shown to the player.
// Enemies come in three tiers: vermin (never lethal), dangerous, and deadly.
import type { CombatDef, CombatRules, EnemyDef } from '../systems/combat/types.js';
import type { CodexDef } from '../systems/codex/types.js';

const HOUR = 60 * 60 * 1000;

export const COMBAT_RULES: CombatRules = {
  tagPower: {
    blade: { strike: 2 },
    force: { strike: 1 },
    cloth: { guard: 1 },
    tough: { guard: 2 },
    lamp: { cunning: 1 },
    quiet: { cunning: 1 },
    observant: { cunning: 1 },
    clumsy: { guard: -1 },
  },
  itemPower: {
    flare: { cunning: 3 },
    bell: { cunning: 2 },
  },
  abilities: {
    ambush: { id: 'ambush', name: 'Ambush', description: 'Wait in the dark and strike first.', requires: ['quiet'], edge: { strike: 2 } },
    dazzle: { id: 'dazzle', name: 'Dazzle', description: 'Swing the lamp into its eyes.', requires: ['lamp'], edge: { cunning: 1 } },
    brace: { id: 'brace', name: 'Brace', description: 'Plant your feet and take it on the shield arm.', requires: [], edge: { guard: 2 } },
  },
  environments: {
    dark: { unless: { tag: 'lamp', edge: { strike: -1, cunning: -1 } } },
    narrow: { maxEffective: 2 },
    night: { menace: 1 },
  },
  behaviours: {
    hunts_sound: [
      { whenAny: ['noisy'], each: true, menace: 1 },
      { whenAny: ['item:bell'], menace: -2 },
    ],
    light_averse: [{ whenAny: ['item:flare', 'lamp', 'ability:dazzle'], menace: -1.5 }],
  },
  crowding: [1, 0.7, 0.5, 0.4],
  swing: 1,
  routAt: 3,
  disasterRatio: 0.5,
  lethalHarm: [null, 3, 2],
  hurtHarm: 0.5,
  seriousHarm: 2,
  injury: 'old_wound',
  dayCycle: { lengthMs: 24 * HOUR, nightStartMs: 18 * HOUR, nightEndMs: 24 * HOUR },
  minWindowMs: 2 * HOUR,
  maxWindowMs: 24 * HOUR,
  nightTag: 'night',
};

export const ENEMIES: EnemyDef[] = [
  {
    id: 'gnawling',
    name: 'Gnawling',
    description: 'Knee-high, chisel-toothed, and more pest than peril.',
    tier: 0,
    tags: ['vermin'],
    behaviours: [],
    toughness: 3,
    menace: 2,
    weaknesses: { blade: 1 },
    loot: [{ item: 'nest_down', qty: 1, chance: 0.5 }],
    codex: 'gnawling',
  },
  {
    id: 'ridge_stalker',
    name: 'Ridge stalker',
    description: 'A long ceiling hunter that listens before it looks.',
    tier: 1,
    tags: ['hunter'],
    behaviours: ['hunts_sound', 'light_averse'],
    toughness: 6,
    menace: 5,
    weaknesses: { 'item:flare': 2, lamp: 1 },
    loot: [{ item: 'glimmer_tooth', qty: 1, chance: 0.6 }],
    codex: 'ridge_stalker',
  },
  {
    id: 'glimmerjaw',
    name: 'Glimmerjaw',
    description: 'Pale, long-limbed, hanging from the crystals.',
    tier: 1,
    tags: ['hunter'],
    behaviours: ['hunts_sound', 'light_averse'],
    toughness: 5,
    menace: 4,
    weaknesses: { 'item:flare': 2, lamp: 1 },
    loot: [{ item: 'glimmer_tooth', qty: 1, chance: 0.6 }, { item: 'glimmer_lens', qty: 1, chance: 0.2 }],
    codex: 'glimmerjaw',
  },
  {
    id: 'deep_stalker',
    name: 'Deep stalker',
    description: 'Older and larger than anything above it, and it does not let go.',
    tier: 2,
    tags: ['hunter'],
    behaviours: ['hunts_sound'],
    toughness: 9,
    menace: 8,
    weaknesses: { 'item:flare': 1 },
    loot: [{ item: 'shed_scale', qty: 1, chance: 0.7 }],
    codex: 'deep_stalker',
    escapable: false,
  },
];

export const COMBATS: CombatDef[] = [
  { id: 'gnawling_den', title: 'A gnawling den', enemies: [{ enemy: 'gnawling', count: 1 }], environment: ['dark'], maxParticipants: 2, respawnMs: 12 * HOUR },
  { id: 'stalker_ledge', title: 'The stalker’s ledge', enemies: [{ enemy: 'ridge_stalker', count: 1 }], environment: ['dark', 'narrow'], maxParticipants: 4, respawnMs: 24 * HOUR },
  { id: 'glimmerjaw_lair', title: 'The glimmerjaw’s hollow', enemies: [{ enemy: 'glimmerjaw', count: 1 }], environment: ['dark'], maxParticipants: 3, respawnMs: 24 * HOUR },
  { id: 'deep_lair', title: 'The deep lair', enemies: [{ enemy: 'deep_stalker', count: 1 }], environment: ['dark'], maxParticipants: 4 },
];

export const COMBAT_CODEX: CodexDef[] = [
  { id: 'gnawling', category: 'creature', title: 'Gnawling', note: 'Chews rope, boots and, given the chance, ankles. Loud, stupid, and hard to be properly afraid of.' },
  { id: 'ridge_stalker', category: 'creature', title: 'Ridge stalker', note: 'It hangs above the ledge and waits for something to make a noise. Bright light sends it off. I would not go up alone.' },
  { id: 'deep_stalker', category: 'creature', title: 'Deep stalker', note: 'Whatever tales say about it undersell it. It does not give up a trail, and it does not mind the dark at all.' },
];
