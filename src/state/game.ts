// Run-level operations: starting an expedition, moving, visiting points of interest,
// and joining the systems together (scene, world, refuge, combat, equipment).
import { createRng, type Rng } from '../core/rng.js';
import type { HexCoord } from '../core/hex.js';
import { addTrait, giveItem, type Work } from '../systems/scene/effects.js';
import { allHold, type EvalCtx } from '../systems/scene/conditions.js';
import { createEncounter } from '../systems/scene/scene.js';
import { createCharacter, characterTags } from '../systems/character/character.js';
import { addCondition } from '../systems/character/character.js';
import { addEntry } from '../systems/codex/codex.js';
import * as Inv from '../systems/inventory/inventory.js';
import type { EquipSlot } from '../systems/inventory/types.js';
import * as Refuge from '../systems/refuge/refuge.js';
import * as Research from '../systems/research/research.js';
import { CombatRegistry } from '../systems/combat/registry.js';
import type { CombatAction, CombatContext } from '../systems/combat/types.js';
import * as World from '../systems/world/world.js';
import type { PoiDef, RegionHexDef, RegionLink } from '../systems/world/types.js';
import { CURRENT_VERSION } from './migrations.js';
import type { Content, GameState, StepResult } from './types.js';

export const SAVE_VERSION = CURRENT_VERSION;

const fail = (state: GameState, error: string): StepResult => ({ ok: false, state, error });

/** `codex` carries discoveries over from earlier expeditions. */
export function newGame(seed: number, startingTrait: string, content: Content, codex: string[] = []): GameState {
  if (!content.startingTraits.includes(startingTrait)) throw new Error(`"${startingTrait}" is not a starting trait`);
  const state: GameState = {
    version: SAVE_VERSION,
    rngState: seed >>> 0,
    character: createCharacter('player', 'Tamsin Vale'),
    world: World.createWorldState(content.world),
    refuge: Refuge.createRefuge(content.refuge),
    combat: null,
    encounter: null,
    flags: {},
    codex: [...codex],
    note: '',
  };
  const w: Work = { state, content, enc: null };
  for (const s of content.startingItems) {
    giveItem(w, s.item, s.qty);
    if (s.equip) Inv.equip(state.character, s.item, content.items);
  }
  addTrait(w, startingTrait, 'selected');
  return state;
}

// ---- where the character is --------------------------------------------------------------------

export const position = (s: GameState) => s.world.position;
export const currentHex = (s: GameState, c: Content): RegionHexDef | undefined => World.hexAt(c.world, s.world.position.region, s.world.position.hex);
export const currentRegion = (s: GameState, c: Content) => World.regionOf(c.world, s.world.position.region);

const evalCtx = (state: GameState, content: Content): EvalCtx => ({ state, content, vars: {} });

// ---- points of interest ------------------------------------------------------------------------

export function encounterAvailable(state: GameState, encounterId: string, content: Content): boolean {
  const d = content.encounters[encounterId];
  if (!d || state.encounter) return false;
  if (d.replay === 'always') return true;
  if (d.replay === 'until_success') return !(state.flags[`done_${d.id}`] ?? 0);
  return !(state.flags[`visits_${d.id}`] ?? 0);
}

export function poiDone(state: GameState, poi: PoiDef, content: Content): boolean {
  if (poi.kind === 'refuge') return false;
  if (poi.kind === 'encounter') return !!poi.encounterId && !encounterAvailable({ ...state, encounter: null }, poi.encounterId, content);
  return World.poiProgress(state.world, poi.id).done;
}

export interface PoiView {
  poi: PoiDef;
  open: boolean;
}

/** Points of interest at the current location that the character knows about. */
export function poiList(state: GameState, content: Content): PoiView[] {
  const loc = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  if (!loc) return [];
  return loc.pois
    .filter((p) => !p.hidden || World.poiProgress(state.world, p.id).found)
    .map((poi) => ({ poi, open: !state.encounter && !poiDone(state, poi, content) && allHold(poi.requires, evalCtx(state, content)) }));
}

export function atRefuge(state: GameState, content: Content): boolean {
  const loc = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  return !!loc?.pois.some((p) => p.kind === 'refuge');
}

function useResource(next: GameState, poi: PoiDef, content: Content): void {
  const w: Work = { state: next, content, enc: null };
  const need = (poi.yields ?? []).filter((y) => !Inv.canCarry(next.character, y.item, content.carrySlots)).length;
  const free = content.carrySlots - Inv.slotsUsed(next.character);
  if (poi.kind === 'resource' && need > free) {
    next.note = 'Your pack is full. Leave something behind, or at the Refuge, and come back for this.';
    return; // nothing is taken, and the find stays available
  }
  for (const y of poi.yields ?? []) giveItem(w, y.item, y.qty);
  if (poi.codex) addEntry(next.codex, content.codex, poi.codex);
  next.note = poi.text ?? '';
  World.markPoi(next.world, poi.id, { found: true, done: true, visits: World.poiProgress(next.world, poi.id).visits + 1 });
}

function enterPoi(next: GameState, poi: PoiDef, content: Content): GameState {
  if (poi.kind === 'encounter' && poi.encounterId) {
    World.markPoi(next.world, poi.id, { found: true, visits: World.poiProgress(next.world, poi.id).visits + 1 });
    return createEncounter(next, poi.encounterId, content);
  }
  if (poi.kind === 'resource' || poi.kind === 'lore') useResource(next, poi, content);
  return next;
}

export function visitPoi(state: GameState, poiId: string, content: Content): StepResult {
  const view = poiList(state, content).find((v) => v.poi.id === poiId);
  if (!view) return fail(state, 'There is nothing like that here.');
  if (state.encounter) return fail(state, 'You are in the middle of something.');
  if (view.poi.kind === 'refuge') return { ok: true, state };
  if (!view.open) return fail(state, 'There is nothing more to do there.');
  const next = structuredClone(state);
  next.note = '';
  return { ok: true, state: enterPoi(next, view.poi, content) };
}

/** Whether there is a scene to (re)enter at the current location. */
export const sceneAvailable = (state: GameState, content: Content): boolean => poiList(state, content).some((v) => v.open && v.poi.kind === 'encounter');

// ---- moving ------------------------------------------------------------------------------------

export function moveTo(state: GameState, target: HexCoord, content: Content): StepResult {
  if (state.encounter) return fail(state, 'You cannot leave while the situation is unresolved.');
  if (state.combat) return fail(state, 'You cannot leave while a fight is under way.');
  const next = structuredClone(state);
  next.note = '';
  const r = World.travelTo(next.world, content.world, target);
  if (!r.ok) return fail(state, r.error);
  return { ok: true, state: arrive(next, r.hex, r.first, content) };
}

function arrive(next: GameState, hex: RegionHexDef, first: boolean, content: Content): GameState {
  const loc = hex.location;
  const auto = first && loc?.autoPoi ? loc.pois.find((p) => p.id === loc.autoPoi) : undefined;
  if (auto && !poiDone(next, auto, content)) return enterPoi(next, auto, content);
  return next;
}

export function availableLinks(state: GameState, content: Content): RegionLink[] {
  const { region, hex } = state.world.position;
  return World.linksFrom(content.world, region, hex).filter((l) => allHold(l.requires, evalCtx(state, content)));
}

export function useLink(state: GameState, linkId: string, content: Content): StepResult {
  if (state.encounter || state.combat) return fail(state, 'Not now.');
  const link = availableLinks(state, content).find((l) => l.id === linkId);
  if (!link) return fail(state, 'There is no way through.');
  const next = structuredClone(state);
  const r = World.travelLink(next.world, content.world, link);
  if (!r.ok) return fail(state, r.error);
  next.note = link.text;
  return { ok: true, state: arrive(next, r.hex, r.first, content) };
}

/** Where the character has been and what is left to do there. */
export function hexState(state: GameState, content: Content, region: string, coord: HexCoord): 'unknown' | 'glimpsed' | 'visited' | 'explored' {
  const k = state.world.hexes[World.hexRef(region, coord)];
  if (!k) return 'unknown';
  if (k === 'glimpsed') return 'glimpsed';
  const pois = World.hexAt(content.world, region, coord)?.location?.pois.filter((p) => !p.hidden && p.kind !== 'refuge') ?? [];
  return pois.length > 0 && pois.every((p) => poiDone(state, p, content)) ? 'explored' : 'visited';
}

// ---- equipment ---------------------------------------------------------------------------------------

export function equipItem(state: GameState, itemId: string, content: Content): StepResult {
  if (state.encounter || state.combat) return fail(state, 'Not now.');
  const next = structuredClone(state);
  const err = Inv.equip(next.character, itemId, content.items);
  return err ? fail(state, err) : { ok: true, state: next };
}

export function unequipSlot(state: GameState, slot: EquipSlot, content: Content): StepResult {
  if (state.encounter || state.combat) return fail(state, 'Not now.');
  const next = structuredClone(state);
  const err = Inv.unequip(next.character, slot, content.carrySlots);
  return err ? fail(state, err) : { ok: true, state: next };
}

/** Leave something behind for good. */
export function discardItem(state: GameState, itemId: string): StepResult {
  if (state.encounter || state.combat) return fail(state, 'Not now.');
  const next = structuredClone(state);
  return Inv.removeFrom(next.character.inventory, itemId, 1) === 1 ? { ok: true, state: next } : fail(state, 'You are not carrying that.');
}

export function fitRelic(state: GameState, targetItemId: string, relicItemId: string, content: Content): StepResult {
  if (state.encounter || state.combat) return fail(state, 'Not now.');
  const next = structuredClone(state);
  const err = Inv.attachRelic(next.character, targetItemId, relicItemId, content.items);
  return err ? fail(state, err) : { ok: true, state: next };
}

// ---- the Refuge --------------------------------------------------------------------------------------

type RefugeOp = (s: GameState) => { ok: true } | { ok: false; error: string };

function refugeStep(state: GameState, content: Content, needsPresence: boolean, op: RefugeOp): StepResult {
  if (needsPresence && !atRefuge(state, content)) return fail(state, 'You have to be at the Refuge for that.');
  if (state.encounter || state.combat) return fail(state, 'Not now.');
  const next = structuredClone(state);
  const r = op(next);
  return r.ok ? { ok: true, state: next } : fail(state, r.error);
}

export const refugeDeposit = (s: GameState, itemId: string, qty: number, c: Content) => refugeStep(s, c, true, (n) => Refuge.deposit(n.refuge, n.character, itemId, qty));
export const refugeWithdraw = (s: GameState, itemId: string, qty: number, c: Content) => refugeStep(s, c, true, (n) => Refuge.withdraw(n.refuge, n.character, itemId, qty, c.carrySlots));
export const refugeRepair = (s: GameState, roomId: string, c: Content) => refugeStep(s, c, false, (n) => Refuge.startRepair(n.refuge, c, roomId));
export const refugeBuild = (s: GameState, roomId: string, facilityId: string, c: Content) => refugeStep(s, c, false, (n) => Refuge.startConstruction(n.refuge, c, roomId, facilityId));
export const refugeStudy = (s: GameState, researchId: string, c: Content) => refugeStep(s, c, false, (n) => Research.startResearch(n.refuge, c, researchId));
export const refugeMake = (s: GameState, recipeId: string, c: Content) => refugeStep(s, c, false, (n) => Research.startProduction(n.refuge, c, recipeId));
export const refugeAssign = (s: GameState, who: string, a: Parameters<typeof Refuge.assign>[2], c: Content) => refugeStep(s, c, false, (n) => Refuge.assign(n.refuge, who, a));

/**
 * The Refuge runs on real time. `nowMs` is injected (never read from a clock here), so this stays pure.
 * The first call only starts the clock; later calls advance it by the whole ticks that have passed.
 */
export function syncRefuge(state: GameState, nowMs: number, content: Content): StepResult {
  const last = state.refuge.lastSyncAt;
  if (last === null || last === undefined) {
    const next = structuredClone(state);
    next.refuge.lastSyncAt = nowMs;
    return { ok: true, state: next };
  }
  const ticks = Math.floor((nowMs - last) / content.refuge.tickMs);
  if (ticks <= 0) return { ok: true, state };
  const next = structuredClone(state);
  Refuge.advance(next.refuge, content, ticks);
  next.refuge.lastSyncAt = last + ticks * content.refuge.tickMs;
  return { ok: true, state: next };
}

/** The Refuge keeps working while the character is away. Whatever drives the clock calls this. */
export function advanceRefuge(state: GameState, ticks: number, content: Content): StepResult {
  const next = structuredClone(state);
  Refuge.advance(next.refuge, content, ticks);
  return { ok: true, state: next };
}

// ---- combat (contracts only; engines are registered by whoever provides them) ---------------------------

function combatContext(state: GameState, content: Content): CombatContext {
  return { character: state.character, tags: characterTags(state.character, content), enemies: content.enemies };
}

export function startCombat(state: GameState, combatId: string, content: Content, registry: CombatRegistry, rngOverride?: Rng): StepResult {
  if (state.encounter || state.combat) return fail(state, 'Something is already under way.');
  const def = content.combats[combatId];
  if (!def) return fail(state, 'There is no such fight.');
  const engine = registry.get(def.engine);
  if (!engine) return fail(state, 'Nobody here knows how to run that kind of fight.');
  const next = structuredClone(state);
  const rng = rngOverride ?? createRng(next.rngState);
  next.combat = engine.start(def, combatContext(next, content), rng);
  next.rngState = rng.getState();
  return { ok: true, state: next };
}

export function combatAct(state: GameState, action: CombatAction, content: Content, registry: CombatRegistry, rngOverride?: Rng): StepResult {
  const cs = state.combat;
  const engine = cs && registry.get(cs.engineId);
  if (!cs || !engine) return fail(state, 'There is no fight to act in.');
  const ctx = combatContext(state, content);
  if (!engine.legalActions(cs, ctx).some((a) => a.kind === action.kind && a.actorId === action.actorId && (a.targetId ?? null) === (action.targetId ?? null) && (a.itemId ?? null) === (action.itemId ?? null))) {
    return fail(state, 'That is not possible right now.');
  }
  const next = structuredClone(state);
  const rng = rngOverride ?? createRng(next.rngState);
  next.combat = engine.act(structuredClone(cs), action, ctx, rng);
  next.rngState = rng.getState();
  return { ok: true, state: next };
}

/** Applies a finished fight to the rest of the game: injuries, loot, spent items, discoveries. */
export function finishCombat(state: GameState, content: Content, registry: CombatRegistry): StepResult {
  const cs = state.combat;
  const engine = cs && registry.get(cs.engineId);
  const result = cs ? engine?.result(cs) : null;
  if (!cs || !engine || !result) return fail(state, 'The fight is not over.');
  const next = structuredClone(state);
  const w: Work = { state: next, content, enc: null };
  for (const c of result.consumed) Inv.take(next.character, c.item, c.qty);
  for (const l of result.loot) giveItem(w, l.item, l.qty);
  for (const i of result.injuries) addCondition(next.character, content, i.condition, i.severity);
  for (const d of result.discoveries) addEntry(next.codex, content.codex, d);
  if (result.outcome === 'defeat') World.returnToStart(next.world, content.world);
  next.combat = null;
  return { ok: true, state: next };
}
