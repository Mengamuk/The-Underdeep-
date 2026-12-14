// Serialization. No storage access here: the caller decides where the string goes.
import { SAVE_VERSION } from './game.js';
import type { Content, GameState } from './types.js';

export class SaveError extends Error {}

export function serializeGame(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, state });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function deserializeGame(json: string, content: Content): GameState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new SaveError('Save data is not valid JSON.');
  }
  if (!isObj(parsed) || parsed.version !== SAVE_VERSION) throw new SaveError('Unsupported save version.');
  const s = parsed.state;
  if (!isObj(s) || typeof s.rngState !== 'number' || !isObj(s.character) || !isObj(s.position) || !isObj(s.flags) || !Array.isArray(s.codex)) {
    throw new SaveError('Save data is malformed.');
  }
  const state = s as unknown as GameState;
  for (const t of state.character.traits) if (!content.traits[t.id]) throw new SaveError(`Unknown trait "${t.id}".`);
  for (const i of state.character.inventory) if (!content.items[i.itemId] || !(i.quantity > 0)) throw new SaveError(`Invalid item "${i.itemId}".`);
  for (const c of state.codex) if (!content.codex[c]) throw new SaveError(`Unknown codex entry "${c}".`);
  if (!content.map.some((h) => h.coord.q === state.position.q && h.coord.r === state.position.r)) throw new SaveError('Position is outside the map.');
  const enc = state.encounter;
  if (enc) {
    const d = content.encounters[enc.defId];
    if (!d || !d.nodes[enc.nodeId]) throw new SaveError('Encounter references unknown content.');
  }
  return { ...state, version: SAVE_VERSION };
}
