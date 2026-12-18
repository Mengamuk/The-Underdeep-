// The few ways the world hands the character something: an item, a trait, a page of the journal.
// Each delegates to the system that owns the thing being changed. These mutate the working copy the caller owns.
import * as Char from '../character/character.js';
import { addEntry } from '../codex/codex.js';
import * as Inv from '../inventory/inventory.js';
import type { Origin } from '../character/types.js';
import type { Content, GameState } from '../../state/types.js';

export interface Work {
  state: GameState;
  content: Content;
}

/** Returns false, and leaves the item behind, when the pack has no room. */
export function giveItem(w: Work, itemId: string, qty = 1): boolean {
  const ok = Inv.tryGive(w.state.character, itemId, w.content.carrySlots, qty);
  if (ok) noteFind(w.state, `item:${itemId}`);
  return ok;
}

/** Something found out in the world. It only becomes knowledge when it is brought back to the Refuge. */
export function noteFind(state: { finds: string[]; refuge: { discoveries: string[] } }, key: string): void {
  if (!state.finds.includes(key) && !state.refuge.discoveries.includes(key)) state.finds.push(key);
}

export function addCodex(w: Work, id: string): void {
  addEntry(w.state.codex, w.content.codex, id);
}

/** Two traits that interact turn into a third. */
function evolveTraits(w: Work): void {
  const e = Char.findEvolution(w.state.character, w.content);
  if (!e) return;
  Char.removeTrait(w.state.character, e.a);
  Char.removeTrait(w.state.character, e.b);
  addTrait(w, e.into, 'acquired');
}

export function addTrait(w: Work, id: string, origin: Origin): void {
  const r = Char.addTrait(w.state.character, w.content, id, origin);
  if (r.result !== 'added') return;
  if (r.revealed) addCodex(w, `trait_${id}`);
  evolveTraits(w);
}
