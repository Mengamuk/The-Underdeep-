// Being out in the world: searching, working a site, treating wounds, and dying of them.
import { createRng, chance, type Rng } from '../core/rng.js';
import { clone } from '../core/clone.js';
import { addEntry } from '../systems/codex/codex.js';
import { addInjury, damage, fieldTreat, refugeTreat, stepInjuries } from '../systems/health/health.js';
import { assess, hazardAvoided, type ActionStatus, type ActionView } from '../systems/interact/interact.js';
import type { ActionDef } from '../systems/interact/types.js';
import * as Inv from '../systems/inventory/inventory.js';
import * as Refuge from '../systems/refuge/refuge.js';
import * as World from '../systems/world/world.js';
import type { ClueDef, PoiDef } from '../systems/world/types.js';
import { allHold, type EvalCtx } from '../systems/rules/conditions.js';
import { addTrait, giveItem, type Work } from '../systems/rules/effects.js';
import { atRefuge, currentHex, hostileCleared } from './game.js';
import { ambushNow } from './live.js';
import type { Content, GameState, StepResult } from './types.js';

const fail = (state: GameState, error: string): StepResult => ({ ok: false, state, error });
const busy = (s: GameState): boolean => !!s.dead || !!s.engagement || !!s.fight;
const ctxOf = (state: GameState, content: Content): EvalCtx => ({ state, content });
const hexKey = (s: GameState): string => World.hexRef(s.world.position.region, s.world.position.hex);

/** Death: everything carried is left where the character fell. */
export function die(next: GameState, nowMs: number): void {
  const items = [...next.character.inventory, ...Inv.equipped(next.character)].map((i) => clone(i));
  next.character.inventory = [];
  next.character.equipment = {};
  const { region, hex } = next.world.position;
  next.world.caches.push({ id: `cache:${nowMs}:${next.character.id}`, region, hex: { ...hex }, from: next.character.name, items });
  next.dead = { region, hex: { ...hex }, at: nowMs };
  next.finds = [];
}

/** Time passes out here. Untreated injuries do their work, and may kill. */
function elapse(next: GameState, content: Content, nowMs: number): void {
  const r = stepInjuries(next.character, content.injuries);
  if (r.died || next.character.health.current <= 0) die(next, nowMs);
}

// ---- the hex you are standing in ------------------------------------------------------------------------

/** A hostile site that has not been dealt with. */
export function threatHere(state: GameState, content: Content, nowMs?: number): PoiDef | null {
  const loc = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  return loc?.pois.find((p) => p.kind === 'hostile' && (!p.hidden || World.poiProgress(state.world, p.id).found) && !hostileCleared(state, p, nowMs)) ?? null;
}

/** After a search, a hex has to settle for this long before it can be searched again. The first search there is instant. */
export const SEARCH_COOLDOWN_MS = 2 * 3600_000;
/** Searching a hex over and over finds less each time, and what it gave comes back slowly: one search's worth every this long. */
export const SEARCH_REGEN_MS = 12 * 3600_000;
/** Each search in a row finds less than the one before. */
export const SEARCH_DECAY = 0.6;

/** How many searches count against this hex right now, with the ones that have come back over time taken off. */
function usedSearches(state: GameState, key: string, nowMs?: number): number {
  const used = state.world.searched[key] ?? 0;
  const at = state.world.searchedAt?.[key];
  if (nowMs === undefined || at === undefined || used === 0) return used;
  return Math.max(0, used - Math.floor(Math.max(0, nowMs - at) / SEARCH_REGEN_MS));
}

/** Milliseconds until this hex can be searched again: 0 when it can be searched now, null when there is nothing to search. */
export function searchWait(state: GameState, content: Content, nowMs: number): number | null {
  const hex = currentHex(state, content);
  if (!hex?.salvage && !hex?.reveals) return null;
  const at = state.world.searchedAt?.[hexKey(state)];
  if (at === undefined) return 0;
  return Math.max(0, at + SEARCH_COOLDOWN_MS - nowMs);
}

export function searchHere(state: GameState, content: Content, nowMs: number, inject?: Rng): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  if (busy(state)) return fail(state, 'Not now');
  const hex = currentHex(state, content);
  if (!hex) return fail(state, 'Nothing here');
  if (threatHere(state, content, nowMs)) return fail(state, 'Something is watching');
  const wait = searchWait(state, content, nowMs);
  if (wait === null) return fail(state, 'Nothing to search here');
  if (wait > 0) return fail(state, `Searched a moment ago. Try again in ${Math.ceil(wait / 60_000)} minutes`);
  const next = clone(state);
  const key = hexKey(next);
  const n = usedSearches(next, key, nowMs) + 1;
  next.world.searched[key] = n;
  (next.world.searchedAt ??= {})[key] = nowMs;
  const rng = inject ?? createRng(next.rngState);
  const w: Work = { state: next, content };
  const decay = SEARCH_DECAY ** (n - 1); // diminishing returns on a hex you keep picking over
  for (const s of hex.salvage ?? []) if (chance(rng, s.chance * decay)) giveItem(w, s.item, s.qty);
  const reveal = hex.reveals?.[n - 1];
  if (reveal) {
    const hit = World.findPoi(content.world, reveal);
    if (hit) {
      World.markPoi(next.world, reveal, { found: true });
      const id = `site_${reveal}`;
      if (content.codex[id]) addEntry(next.codex, content.codex, id);
    }
  }
  // Occasionally the noise brings something out. Never every time.
  const lurker = hex.ambush ? World.findPoi(content.world, hex.ambush.poi)?.poi : undefined;
  const woken = !!lurker && (content.ambushRate ?? 1) > 0 && chance(rng, hex.ambush!.chance * (content.ambushRate ?? 1)) && ambushNow(next, lurker, nowMs, content, rng);
  next.rngState = rng.getState();
  if (!woken) elapse(next, content, nowMs);
  return { ok: true, state: next };
}

/** Signs of what lies next door, for those who can read them. Vague on purpose. */
export function cluesHere(state: GameState, content: Content): ClueDef[] {
  const hex = currentHex(state, content);
  return (hex?.clues ?? []).filter((c) => allHold(c.when, ctxOf(state, content)));
}

// ---- working a site ---------------------------------------------------------------------------------------

const doneKey = (poiId: string, actionId: string) => `done:${poiId}:${actionId}`;
export const depositLeft = (state: GameState, a: ActionDef): number | null => (a.deposit ? state.world.deposits[a.deposit.id] ?? a.deposit.total : null);

export function siteActions(state: GameState, content: Content, poi: PoiDef): ActionView[] {
  const ctx = ctxOf(state, content);
  return (poi.site?.actions ?? []).map((action): ActionView => {
    let status: ActionStatus = 'ready';
    let hint = '';
    if (action.once && World.hasChange(state.world, doneKey(poi.id, action.id))) status = 'done';
    else if (action.deposit && (depositLeft(state, action) ?? 0) <= 0) status = 'exhausted';
    else if (action.needsStage && (state.world.stages[action.needsStage.id] ?? 0) < action.needsStage.atLeast) {
      status = 'staged';
      hint = 'Something else has to happen first.';
    } else {
      const a = assess(action.req, ctx, state.character);
      if (!a.met) {
        status = 'locked';
        hint = a.hint;
      }
    }
    return { action, status, hint };
  });
}

export function useSiteAction(state: GameState, poiId: string, actionId: string, content: Content, nowMs: number, inject?: Rng): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  if (busy(state)) return fail(state, 'Not now');
  const hit = World.findPoi(content.world, poiId);
  const here = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  if (!hit || hit.poi.kind !== 'site' || !here?.pois.some((p) => p.id === poiId) || (hit.poi.hidden && !World.poiProgress(state.world, poiId).found)) return fail(state, 'Nothing here');
  if (threatHere(state, content, nowMs)) return fail(state, 'Something is watching');
  const view = siteActions(state, content, hit.poi).find((v) => v.action.id === actionId);
  if (!view) return fail(state, 'No way');
  if (view.status !== 'ready') {
    const why = { locked: view.hint, staged: 'Do the earlier step first', done: 'Already done', exhausted: 'Nothing left' } as const;
    return fail(state, why[view.status] || 'Not now');
  }

  const a = view.action;
  const next = clone(state);
  const w: Work = { state: next, content };
  // Room first: a find you cannot carry is not taken, and nothing is used up.
  const free = content.carrySlots - Inv.slotsUsed(next.character);
  const need = (a.yields ?? []).filter((y) => !Inv.canCarry(next.character, y.item, content.carrySlots)).length;
  if (!a.fails && need > free) return fail(state, 'Pack full');

  const rng = inject ?? createRng(next.rngState);
  let broken = false;
  const ctx = ctxOf(next, content);
  if (a.hazard && !hazardAvoided(a.hazard, ctx) && chance(rng, a.hazard.chance)) {
    damage(next.character, a.hazard.damage);
    if (a.hazard.injury) addInjury(next.character, content.injuries, a.hazard.injury);
    if (a.hazard.interrupts) broken = true;
  }
  for (const c of a.req?.consume ?? []) Inv.take(next.character, c.item, c.qty);

  if (!broken && !a.fails) {
    if (a.deposit) next.world.deposits[a.deposit.id] = (depositLeft(next, a) ?? 0) - 1;
    for (const y of a.yields ?? []) giveItem(w, y.item, y.qty);
    if (a.setsStage) next.world.stages[a.setsStage.id] = Math.max(next.world.stages[a.setsStage.id] ?? 0, a.setsStage.to);
    if (a.change) World.recordChange(next.world, a.change);
    if (a.once) World.recordChange(next.world, doneKey(poiId, a.id));
    if (a.codex) addEntry(next.codex, content.codex, a.codex);
    if (a.reveals) World.revealRegionMap(next.world, content.world);
    if (a.grants) addTrait(w, a.grants, 'acquired');
  }

  if (next.character.health.current <= 0) die(next, nowMs);
  else {
    const lurker = !broken && !a.fails && a.triggers ? World.findPoi(content.world, a.triggers.poi)?.poi : undefined;
    const woken = !!lurker && (content.ambushRate ?? 1) > 0 && chance(rng, a.triggers!.chance * (content.ambushRate ?? 1)) && ambushNow(next, lurker, nowMs, content, rng);
    if (!woken) elapse(next, content, nowMs);
  }
  next.rngState = rng.getState();
  return { ok: true, state: next };
}

// ---- treatment ----------------------------------------------------------------------------------------------------

/** Stop an injury getting worse with what is in the pack. Takes no time. */
export function fieldTreatInjury(state: GameState, injuryId: string, content: Content): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  const next = clone(state);
  const r = fieldTreat(next.character, content.injuries, content.items, injuryId);
  if (!r.ok) return fail(state, r.error);
  return { ok: true, state: next };
}

/** Care from the healer at the infirmary. The basics cost time only; a grave injury also takes supplies from the stores. */
export function refugeTreatInjury(state: GameState, injuryId: string, content: Content): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  if (!atRefuge(state, content)) return fail(state, 'Not at the Refuge');
  if (busy(state)) return fail(state, 'Not now');
  const next = clone(state);
  if (!Refuge.healerOnDuty(next.refuge, content.refuge)) return fail(state, 'There is no healer on duty. The infirmary must stand.');
  const r = refugeTreat(next.character, next.refuge.storage, content.injuries, injuryId, (cost) => {
    for (const c of cost) if ((next.refuge.storage.find((s) => s.itemId === c.item)?.quantity ?? 0) < c.qty) return false;
    for (const c of cost) Inv.removeFrom(next.refuge.storage, c.item, c.qty);
    return true;
  });
  if (!r.ok) return fail(state, r.error);
  return { ok: true, state: next };
}
