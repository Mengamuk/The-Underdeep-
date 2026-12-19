import { loadContent } from '../src/content/index.js';
import { newGame } from '../src/state/game.js';
import * as Inv from '../src/systems/inventory/inventory.js';
import { countOf } from '../src/systems/inventory/inventory.js';

export { Inv };
import type { GameState } from '../src/state/types.js';
import { giveItem, type Work } from '../src/systems/rules/effects.js';

export const content = loadContent();

/** A brand-new game exactly as a player gets it: nothing carried, nothing on the shelves. */
export function bare(startTrait = 'soft_footed', seed = 1): GameState {
  return newGame(seed, startTrait, content);
}

/**
 * What the tests treat as an ordinary explorer: a kit in the pack and a few things on the Refuge shelves.
 * Players do not start with any of it (see `bare`); the survival rules just need something to work with.
 */
export function kitted(s: GameState): GameState {
  const w: Work = { state: s, content };
  for (const k of [
    { item: 'hatchet', qty: 1, equip: true }, { item: 'crowbar', qty: 1 }, { item: 'rope', qty: 1 }, { item: 'scarf', qty: 1, equip: true },
    { item: 'lamp', qty: 1, equip: true }, { item: 'bell', qty: 2 }, { item: 'flare', qty: 1 },
  ]) {
    giveItem(w, k.item, k.qty);
    if (k.equip) Inv.equip(s.character, k.item, content.items);
  }
  for (const [item, qty] of [['salvaged_timber', 3], ['scrap_iron', 3], ['bandage', 3], ['pickaxe', 1]] as [string, number][]) Inv.addTo(s.refuge.storage, item, qty);
  for (const key of ['hatchet', 'crowbar', 'rope', 'scarf', 'lamp', 'bell', 'flare', 'salvaged_timber', 'scrap_iron', 'bandage', 'pickaxe']) s.refuge.discoveries.push(`item:${key}`);
  s.finds = [];
  return s;
}

export function fresh(startTrait = 'soft_footed', seed = 1): GameState {
  return kitted(newGame(seed, startTrait, content));
}

export const hasTrait = (s: GameState, id: string) => s.character.traits.some((t) => t.id === id);
export const hasCondition = (s: GameState, id: string) => s.character.conditions.some((k) => k.id === id);
export const carries = (s: GameState, id: string) => countOf(s.character, id) > 0;
export const at = (s: GameState) => s.world.position.hex;
export const withCondition = (id: string) => (s: GameState) => {
  s.character.conditions.push({ id, severity: 'minor', revealed: true, age: 0 });
};
export const withTrait = (id: string, origin: 'acquired' | 'imposed' | 'selected' = 'acquired') => (s: GameState) => {
  s.character.traits.push({ id, origin, revealed: true, age: 0 });
};
export const withFlags = (flags: Record<string, number>) => (s: GameState) => {
  Object.assign(s.flags, flags);
};
