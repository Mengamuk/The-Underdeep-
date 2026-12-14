// Run-level operations: starting an expedition, moving, entering scenes.
import { createEncounter, HOME } from './scene.js';
import { addTrait, giveItem, type Work } from './effects.js';
import { hexKey, isAdjacent, type HexCoord } from './hex.js';
import type { Content, GameState, HexDef, StepResult } from './types.js';

export const SAVE_VERSION = 2;

export function hexAt(content: Content, c: HexCoord): HexDef | undefined {
  return content.map.find((h) => h.coord.q === c.q && h.coord.r === c.r);
}

/** `codex` carries discoveries over from earlier expeditions. */
export function newGame(seed: number, startingTrait: string, content: Content, codex: string[] = []): GameState {
  if (!content.startingTraits.includes(startingTrait)) throw new Error(`"${startingTrait}" is not a starting trait`);
  const state: GameState = {
    version: SAVE_VERSION,
    rngState: seed >>> 0,
    character: { name: 'Tamsin Vale', traits: [], inventory: [] },
    position: { ...HOME },
    visited: [hexKey(HOME)],
    mapRevealed: false,
    flags: {},
    encounter: null,
    codex: [...codex],
    note: '',
  };
  const w: Work = { state, content, enc: null };
  for (const s of content.startingItems) giveItem(w, s.item, s.qty);
  addTrait(w, startingTrait, 'selected');
  return state;
}

/** Whether the scene at the current hex can be (re)entered. */
export function sceneAvailable(state: GameState, content: Content): boolean {
  const hex = hexAt(content, state.position);
  const d = hex?.encounterId ? content.encounters[hex.encounterId] : undefined;
  if (!d || state.encounter) return false;
  if (d.replay === 'always') return true;
  if (d.replay === 'until_success') return !(state.flags[`done_${d.id}`] ?? 0);
  return !(state.flags[`visits_${d.id}`] ?? 0);
}

export function beginScene(state: GameState, content: Content): StepResult {
  const hex = hexAt(content, state.position);
  if (!hex?.encounterId || !sceneAvailable(state, content)) return { ok: false, state, error: 'There is nothing more to do here.' };
  return { ok: true, state: createEncounter({ ...state, note: '' }, hex.encounterId, content) };
}

export function moveTo(state: GameState, target: HexCoord, content: Content): StepResult {
  if (state.encounter) return { ok: false, state, error: 'You cannot leave while the situation is unresolved.' };
  const hex = hexAt(content, target);
  if (!hex) return { ok: false, state, error: 'There is nothing in that direction but solid rock.' };
  if (!isAdjacent(state.position, target)) return { ok: false, state, error: 'That is too far to walk in one go.' };

  const next = structuredClone(state);
  next.position = { ...target };
  next.note = '';
  const key = hexKey(target);
  const first = !next.visited.includes(key);
  if (first) next.visited.push(key);

  if (hex.encounterId) {
    if (first && sceneAvailable(next, content)) return { ok: true, state: createEncounter(next, hex.encounterId, content) };
    return { ok: true, state: next };
  }
  if (first && hex.find) {
    giveItem({ state: next, content, enc: null }, hex.find.item);
    next.note = hex.find.text;
  }
  return { ok: true, state: next };
}
