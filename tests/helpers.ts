import { loadContent } from '../src/content/index.js';
import { newGame } from '../src/state/game.js';
import * as Inv from '../src/systems/inventory/inventory.js';
import { countOf } from '../src/systems/inventory/inventory.js';

export { Inv };
import type { GameState } from '../src/state/types.js';

export const content = loadContent();

export function fresh(startTrait = 'soft_footed', seed = 1): GameState {
  return newGame(seed, startTrait, content);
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
