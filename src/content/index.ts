import type { Content } from '../state/types.js';
import type { CodexDef } from '../systems/codex/types.js';
import { CODEX } from './codex.js';
import { COMBATS, COMBAT_CODEX, COMBAT_RULES, ENEMIES } from './combat.js';
import { SITE_CODEX } from './sites.js';
import { INJURIES } from './injuries.js';
import { BATTLE_RULES, LIVE_ENEMIES } from './live.js';
import { ITEMS } from './items.js';
import { CONDITIONS } from './conditions.js';
import { RECIPES, RESEARCH } from './research.js';
import { REFUGE } from './refuge.js';
import { WORLD } from './world.js';
import { TRAITS } from './traits.js';
import { validateContent } from './validate.js';
import { validateSurvival } from './validate-survival.js';

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid game content:\n- ${problems.join('\n- ')}`);
  }
}

/** Every trait and condition gets a codex entry, written from its own field note. */
function selfEntries(): CodexDef[] {
  return [
    ...TRAITS.map((t): CodexDef => ({ id: `trait_${t.id}`, category: 'trait', title: t.name, note: t.note })),
    ...CONDITIONS.map((c): CodexDef => ({ id: `condition_${c.id}`, category: 'condition', title: c.name, note: c.note })),
    ...SITE_CODEX,
    ...INJURIES.map((i): CodexDef => ({ id: `injury_${i.id}`, category: 'condition', title: i.name, note: i.note })),
  ];
}

export function buildContent(): Content {
  return {
    items: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
    traits: Object.fromEntries(TRAITS.map((t) => [t.id, t])),
    codex: Object.fromEntries([...CODEX, ...COMBAT_CODEX, ...selfEntries()].map((c) => [c.id, c])),
    conditions: Object.fromEntries(CONDITIONS.map((c) => [c.id, c])),
    injuries: Object.fromEntries(INJURIES.map((i) => [i.id, i])),
    live: LIVE_ENEMIES,
    battle: BATTLE_RULES,
    world: WORLD,
    refuge: REFUGE,
    research: Object.fromEntries(RESEARCH.map((r) => [r.id, r])),
    recipes: Object.fromEntries(RECIPES.map((r) => [r.id, r])),
    enemies: Object.fromEntries(ENEMIES.map((e) => [e.id, e])),
    combats: Object.fromEntries(COMBATS.map((d) => [d.id, d])),
    combat: COMBAT_RULES,
    carrySlots: 6,
    discoveryCodex: {
      'item:glimmer_shard': 'find_glimmer_shard',
      'item:brass_cog': 'find_brass_cog',
      'item:nest_down': 'find_nest_down',
      'item:spore_pod': 'find_spore_pod',
      'item:sweet_leaf': 'find_sweet_leaf',
      'creature:glimmerjaw': 'glimmerjaw',
      'creature:gnawling': 'gnawling',
      'creature:ridge_stalker': 'ridge_stalker',
      'creature:deep_stalker': 'deep_stalker',
    },
    startingTraits: ['soft_footed', 'tinkerer', 'keen_eyed'],
    startingItems: [
      { item: 'hatchet', qty: 1, equip: true },
      { item: 'crowbar', qty: 1 },
      { item: 'rope', qty: 1 },
      { item: 'scarf', qty: 1, equip: true },
      { item: 'lamp', qty: 1, equip: true },
      { item: 'bell', qty: 2 },
      { item: 'flare', qty: 1 },
    ],
  };
}

export function loadContent(): Content {
  const content = buildContent();
  const problems = [...validateContent(content), ...validateSurvival(content)];
  if (problems.length) throw new ContentError(problems);
  return content;
}
