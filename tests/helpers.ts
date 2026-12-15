import { loadContent } from '../src/content/index.js';
import { newGame } from '../src/state/game.js';
import { scriptedRng } from '../src/core/rng.js';
import { availableOptions, choose, createEncounter } from '../src/systems/scene/scene.js';
import * as Inv from '../src/systems/inventory/inventory.js';
import { countOf } from '../src/systems/inventory/inventory.js';

export { Inv };
import type { GameState } from '../src/state/types.js';

export const content = loadContent();

export function fresh(startTrait = 'soft_footed', seed = 1): GameState {
  return newGame(seed, startTrait, content);
}

/** Start an encounter directly, bypassing the map. */
export function begin(defId: string, startTrait = 'soft_footed', tweak?: (s: GameState) => void): GameState {
  const s = fresh(startTrait);
  tweak?.(s);
  return createEncounter(s, defId, content);
}

/** Take one option. Every dice roll is `roll` (0 = every chance succeeds, 0.99 = every chance fails). */
export function act(state: GameState, optionId: string, roll: number | number[] = 0): GameState {
  const rng = scriptedRng(Array.isArray(roll) ? roll : [roll]);
  const r = choose(state, optionId, content, rng);
  if (!r.ok) throw new Error(`"${optionId}" failed: ${r.error}. Offered: ${optionIds(state).join(', ')}`);
  return r.state;
}

export function run(state: GameState, ids: string[], roll: number | number[] = 0): GameState {
  return ids.reduce((s, id) => act(s, id, roll), state);
}

export const optionIds = (s: GameState) => availableOptions(s, content).map((o) => o.id);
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
export const lastLog = (s: GameState) => s.encounter!.log[s.encounter!.log.length - 1]!.text;
