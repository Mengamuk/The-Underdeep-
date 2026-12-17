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
import { allHold, type EvalCtx } from '../systems/scene/conditions.js';
import { giveItem, type Work } from '../systems/scene/effects.js';
import { atRefuge, currentHex, hostileCleared } from './game.js';
import type { Content, GameState, StepResult } from './types.js';

const fail = (state: GameState, error: string): StepResult => ({ ok: false, state, error });
const busy = (s: GameState): boolean => !!s.dead || !!s.encounter || !!s.engagement || !!s.fight;
const ctxOf = (state: GameState, content: Content): EvalCtx => ({ state, content, vars: {} });
const hexKey = (s: GameState): string => World.hexRef(s.world.position.region, s.world.position.hex);

/** Death: everything carried is left where the character fell. */
export function die(next: GameState, nowMs: number): void {
  const items = [...next.character.inventory, ...Inv.equipped(next.character)].map((i) => clone(i));
  next.character.inventory = [];
  next.character.equipment = {};
  const { region, hex } = next.world.position;
  next.world.caches.push({ id: `cache:${nowMs}:${next.character.id}`, region, hex: { ...hex }, from: next.character.name, items });
  next.dead = { region, hex: { ...hex }, at: nowMs };
}

/** Time passes out here. Untreated injuries do their work. Returns the lines to tell, and dies if it must. */
function elapse(next: GameState, content: Content, nowMs: number): string[] {
  const r = stepInjuries(next.character, content.injuries);
  if (r.died || next.character.health.current <= 0) {
    die(next, nowMs);
    return [...r.notes, 'Everything you carried was left where you fell.'];
  }
  return r.notes;
}

const note = (next: GameState, lines: string[]): void => {
  next.note = lines.filter(Boolean).join(' ');
};

// ---- the hex you are standing in ------------------------------------------------------------------------

/** A hostile site that has not been dealt with. */
export function threatHere(state: GameState, content: Content, nowMs?: number): PoiDef | null {
  const loc = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  return loc?.pois.find((p) => p.kind === 'hostile' && !hostileCleared(state, p, nowMs)) ?? null;
}

export function searchesLeft(state: GameState, content: Content): number {
  const hex = currentHex(state, content);
  if (!hex?.salvage && !hex?.reveals) return 0;
  return Math.max(0, (hex.searchLimit ?? 2) - (state.world.searched[hexKey(state)] ?? 0));
}

export function searchHere(state: GameState, content: Content, nowMs: number, inject?: Rng): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  if (busy(state)) return fail(state, 'Not now.');
  const hex = currentHex(state, content);
  if (!hex) return fail(state, 'There is nothing here.');
  if (threatHere(state, content, nowMs)) return fail(state, 'You cannot search while something is watching you. Deal with it, or leave.');
  if (searchesLeft(state, content) <= 0) return fail(state, 'You have been over every inch of this place.');
  const next = clone(state);
  const key = hexKey(next);
  const n = (next.world.searched[key] ?? 0) + 1;
  next.world.searched[key] = n;
  const rng = inject ?? createRng(next.rngState);
  const w: Work = { state: next, content, enc: null };
  const found: string[] = [];
  const left: string[] = [];
  for (const s of hex.salvage ?? []) {
    if (!chance(rng, s.chance)) continue;
    if (giveItem(w, s.item, s.qty)) found.push(`${s.qty > 1 ? `${s.qty} ` : 'a '}${content.items[s.item]?.name.toLowerCase() ?? s.item}`);
    else left.push(content.items[s.item]?.name.toLowerCase() ?? s.item);
  }
  next.rngState = rng.getState();
  const lines: string[] = [found.length ? `You turn up ${found.join(' and ')}.` : 'You turn up nothing but dust and old marks.'];
  if (left.length) lines.push(`Your pack is full, so the ${left.join(' and ')} stayed behind.`);
  const reveal = hex.reveals?.[n - 1];
  if (reveal) {
    const hit = World.findPoi(content.world, reveal);
    if (hit) {
      World.markPoi(next.world, reveal, { found: true });
      lines.push(hit.poi.site?.discovery ?? hit.poi.description);
      const id = `site_${reveal}`;
      if (content.codex[id]) addEntry(next.codex, content.codex, id);
    }
  }
  lines.push(...elapse(next, content, nowMs));
  note(next, lines);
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
  if (busy(state)) return fail(state, 'Not now.');
  const hit = World.findPoi(content.world, poiId);
  const here = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  if (!hit || hit.poi.kind !== 'site' || !here?.pois.some((p) => p.id === poiId) || (hit.poi.hidden && !World.poiProgress(state.world, poiId).found)) return fail(state, 'There is nothing like that here.');
  if (threatHere(state, content, nowMs)) return fail(state, 'You cannot work while something is watching you.');
  const view = siteActions(state, content, hit.poi).find((v) => v.action.id === actionId);
  if (!view) return fail(state, 'There is no way to do that.');
  if (view.status === 'done') return fail(state, 'That is already done.');
  if (view.status === 'exhausted') return fail(state, 'There is nothing left to take.');
  if (view.status === 'staged') return fail(state, view.hint);
  if (view.status === 'locked') return fail(state, view.hint);

  const a = view.action;
  const next = clone(state);
  const w: Work = { state: next, content, enc: null };
  // Room first: a find you cannot carry is not taken, and nothing is used up.
  const free = content.carrySlots - Inv.slotsUsed(next.character);
  const need = (a.yields ?? []).filter((y) => !Inv.canCarry(next.character, y.item, content.carrySlots)).length;
  if (!a.fails && need > free) return fail(state, 'Your pack is full. Leave something behind, or at the Refuge, and come back for this.');

  const rng = inject ?? createRng(next.rngState);
  const lines: string[] = [];
  let broken = false;
  const ctx = ctxOf(next, content);
  if (a.hazard) {
    if (hazardAvoided(a.hazard, ctx)) {
      if (a.hazard.safeText) lines.push(a.hazard.safeText);
    } else if (chance(rng, a.hazard.chance)) {
      lines.push(a.hazard.text);
      damage(next.character, a.hazard.damage);
      if (a.hazard.injury && addInjury(next.character, content.injuries, a.hazard.injury) === 'added') lines.push(`${content.injuries[a.hazard.injury]?.name ?? 'An injury'}.`);
      if (a.hazard.interrupts) broken = true;
    }
  }
  next.rngState = rng.getState();
  for (const c of a.req?.consume ?? []) Inv.take(next.character, c.item, c.qty);

  if (!broken && !a.fails) {
    if (a.deposit) next.world.deposits[a.deposit.id] = (depositLeft(next, a) ?? 0) - 1;
    for (const y of a.yields ?? []) giveItem(w, y.item, y.qty);
    if (a.setsStage) next.world.stages[a.setsStage.id] = Math.max(next.world.stages[a.setsStage.id] ?? 0, a.setsStage.to);
    if (a.change) World.recordChange(next.world, a.change);
    if (a.once) World.recordChange(next.world, doneKey(poiId, a.id));
    if (a.codex) addEntry(next.codex, content.codex, a.codex);
    if (a.reveals) World.revealRegionMap(next.world, content.world);
    lines.unshift(a.text);
  } else if (broken) lines.push('You have to break off.');
  else lines.unshift(a.text);

  if (next.character.health.current <= 0) {
    die(next, nowMs);
    lines.push('Everything you carried was left where you fell.');
  } else lines.push(...elapse(next, content, nowMs));
  note(next, lines);
  return { ok: true, state: next };
}

// ---- treatment ----------------------------------------------------------------------------------------------------

/** Stop an injury getting worse with what is in the pack. Takes no time. */
export function fieldTreatInjury(state: GameState, injuryId: string, content: Content): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  const next = clone(state);
  const r = fieldTreat(next.character, content.injuries, content.items, injuryId);
  if (!r.ok) return fail(state, r.error);
  next.note = r.text;
  return { ok: true, state: next };
}

/** Proper care at the Refuge: supplies from the shared stores, then time. An infirmary halves the time. */
export function refugeTreatInjury(state: GameState, injuryId: string, content: Content): StepResult {
  if (state.dead) return fail(state, 'Your story ends here.');
  if (!atRefuge(state, content)) return fail(state, 'You have to be at the Refuge for that.');
  if (busy(state)) return fail(state, 'Not now.');
  const next = clone(state);
  const faster = Refuge.hasFacility(next.refuge, content.refuge, 'infirmary');
  const r = refugeTreat(next.character, next.refuge.storage, content.injuries, injuryId, (cost) => {
    for (const c of cost) if ((next.refuge.storage.find((s) => s.itemId === c.item)?.quantity ?? 0) < c.qty) return false;
    for (const c of cost) Inv.removeFrom(next.refuge.storage, c.item, c.qty);
    return true;
  }, faster);
  if (!r.ok) return fail(state, r.error);
  next.note = r.text;
  return { ok: true, state: next };
}
