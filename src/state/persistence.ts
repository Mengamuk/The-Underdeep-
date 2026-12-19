// Serialization. No storage access here: the caller decides where the string goes.
// Loading is tolerant: saves are migrated, and anything the current content no longer knows about is
// dropped and reported rather than refusing the whole save.
import type { Content, GameState } from './types.js';
import { CURRENT_VERSION, LEGACY_CODEX_IDS, MigrationError, SAVE_FORMAT, migrateState } from './migrations.js';
import { emptyBots } from '../systems/bots/types.js';
import { createRefuge } from '../systems/refuge/refuge.js';
import { EQUIP_SLOTS } from '../systems/inventory/types.js';
import { createWorldState, hexAt } from '../systems/world/world.js';

export class SaveError extends Error {}

export interface LoadReport {
  migratedFrom: number | null;
  /** Things in the save that the current content does not know, and were left out. */
  dropped: string[];
  /** Things that were put right. */
  repaired: string[];
}

export function serializeGame(state: GameState): string {
  return JSON.stringify({ format: SAVE_FORMAT, version: CURRENT_VERSION, state });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Codex ids kept outside the save (between expeditions): old ids are renamed, unknown ones dropped. */
export function normalizeCodex(ids: unknown, content: Content): string[] {
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== 'string') continue;
    const id = LEGACY_CODEX_IDS[raw] ?? raw;
    if (content.codex[id] && !out.includes(id)) out.push(id);
  }
  return out;
}

export function loadGame(json: string, content: Content): { state: GameState; report: LoadReport } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new SaveError('Save data is not valid JSON.');
  }
  if (!isObj(parsed) || typeof parsed.version !== 'number' || !Number.isInteger(parsed.version) || parsed.version < 1) throw new SaveError('Unsupported save version.');
  // v2 saves carried no format marker; every later one does.
  if (parsed.version >= 3 && parsed.format !== SAVE_FORMAT) throw new SaveError('This is not an Underdeep save.');
  if (!isObj(parsed.state)) throw new SaveError('Save data is malformed.');

  const report: LoadReport = { migratedFrom: null, dropped: [], repaired: [] };
  let raw: unknown;
  try {
    raw = migrateState(parsed.version, parsed.state);
  } catch (e) {
    if (e instanceof MigrationError) throw new SaveError(e.message);
    throw e;
  }
  if (parsed.version < CURRENT_VERSION) report.migratedFrom = parsed.version;

  const s = raw as Record<string, unknown>;
  if (typeof s.rngState !== 'number' || !isObj(s.character) || !isObj(s.world) || !isObj(s.flags) || !Array.isArray(s.codex)) throw new SaveError('Save data is malformed.');
  const state = s as unknown as GameState;
  state.version = CURRENT_VERSION;
  state.engagement ??= null;
  state.encounters ??= {};
  state.dead ??= null;
  state.pendingReport ??= null;
  state.world.caches ??= [];
  state.world.deposits ??= {};
  state.world.searched ??= {};
  state.world.searchedAt ??= {};
  state.world.stages ??= {};
  state.fight ??= null;

  // Content that no longer exists is dropped, not fatal.
  const c = state.character;
  c.conditions ??= [];
  c.health ??= { current: 20, max: 20 };
  c.injuries ??= [];
  c.inventory ??= [];
  c.equipment ??= {};
  c.traits = c.traits.filter((t) => content.traits[t.id] || (report.dropped.push(`trait ${t.id}`), false));
  c.conditions = c.conditions.filter((k) => content.conditions[k.id] || (report.dropped.push(`condition ${k.id}`), false));
  c.inventory = c.inventory.filter((i) => (content.items[i.itemId] && i.quantity > 0) || (report.dropped.push(`item ${i.itemId}`), false));
  for (const slot of EQUIP_SLOTS) {
    const e = c.equipment[slot];
    if (!e) continue;
    if (!content.items[e.itemId] || content.items[e.itemId]!.slot !== slot) {
      report.dropped.push(`equipment ${e.itemId}`);
      delete c.equipment[slot];
    }
  }
  const codex = normalizeCodex(state.codex, content);
  for (const id of state.codex) if (!content.codex[LEGACY_CODEX_IDS[id] ?? id]) report.dropped.push(`codex ${id}`);
  state.codex = codex;

  // World: put the character somewhere real.
  state.world.regions ??= {};
  state.world.hexes ??= {};
  state.world.pois ??= {};
  state.world.changes ??= {};
  const pos = state.world.position;
  if (!pos || !hexAt(content.world, pos.region, pos.hex)) {
    const fresh = createWorldState(content.world);
    state.world.position = fresh.position;
    report.repaired.push('position');
  }

  if (isObj(state.refuge)) {
    state.refuge.lastSyncAt ??= null; // added after v3 shipped: older v3 saves lack it
    if (!Array.isArray(state.refuge.discoveries)) state.refuge.discoveries = [];
  }
  if (!Array.isArray(state.finds)) state.finds = [];
  if (!isObj(state.bots) || !Array.isArray(state.bots.list)) state.bots = emptyBots(state.rngState ?? 1);
  if (isObj(state.refuge) && (!Array.isArray(state.refuge.buildings) || !Array.isArray(state.refuge.beds))) (state as { refuge?: unknown }).refuge = undefined; // a half-converted Refuge is rebuilt
  if (!isObj(state.refuge)) {
    state.refuge = createRefuge(content.refuge);
    report.repaired.push('refuge');
  }

  for (const [id, rec] of Object.entries(state.encounters)) {
    if (!content.combats[rec.defId]) {
      delete state.encounters[id];
      report.dropped.push(`fight ${rec.defId}`);
    }
  }
  if (state.engagement && !state.encounters[state.engagement]) state.engagement = null;
  if (state.pendingReport && !state.encounters[state.pendingReport]) state.pendingReport = null;
  return { state, report };
}

export function deserializeGame(json: string, content: Content): GameState {
  return loadGame(json, content).state;
}
