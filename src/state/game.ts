// Run-level operations: starting an expedition, moving, visiting points of interest,
// and joining the systems together (scene, world, refuge, combat, equipment).
import { createRng } from '../core/rng.js';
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
import { recover } from '../systems/health/health.js';
import * as Research from '../systems/research/research.js';
import * as Fight from '../systems/combat/encounter.js';
import { assess } from '../systems/combat/resolve.js';
import type { Danger, EncounterRecord, Readied, Stance } from '../systems/combat/types.js';
import * as World from '../systems/world/world.js';
import type { PoiDef, RegionHexDef, RegionLink } from '../systems/world/types.js';
import { CURRENT_VERSION } from './migrations.js';
import type { Content, GameState, StepResult } from './types.js';
import { clone } from '../core/clone.js';

export const SAVE_VERSION = CURRENT_VERSION;

export const fail = (state: GameState, error: string): StepResult => ({ ok: false, state, error });
export const DEAD = 'Your story ends here.';
/** Dead, mid-scene, or committed to a fight: nothing else can be done meanwhile. */
const busy = (s: GameState): boolean => !!s.dead || !!s.encounter || !!s.engagement || !!s.fight;

/** `codex` carries discoveries over from earlier expeditions. */
export function newGame(seed: number, startingTrait: string, content: Content, codex: string[] = []): GameState {
  if (!content.startingTraits.includes(startingTrait)) throw new Error(`"${startingTrait}" is not a starting trait`);
  const state: GameState = {
    version: SAVE_VERSION,
    rngState: seed >>> 0,
    character: createCharacter('player', 'Tamsin Vale'),
    world: World.createWorldState(content.world),
    refuge: Refuge.createRefuge(content.refuge),
    engagement: null,
    encounters: {},
    pendingReport: null,
    fight: null,
    dead: null,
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

/** A hostile site is closed while its enemy is beaten. `nowMs` lets a timed clearing lapse; without it, any clearing counts. */
export function hostileCleared(state: GameState, poi: PoiDef, nowMs?: number): boolean {
  return nowMs === undefined ? (state.world.changes[`cleared:${poi.id}`] ?? 0) > 0 : World.changeActive(state.world, `cleared:${poi.id}`, nowMs);
}

export function poiDone(state: GameState, poi: PoiDef, content: Content, nowMs?: number): boolean {
  if (poi.kind === 'refuge') return false;
  if (poi.kind === 'hostile') return hostileCleared(state, poi, nowMs);
  if (poi.kind === 'encounter') return !!poi.encounterId && !encounterAvailable({ ...state, encounter: null }, poi.encounterId, content);
  return World.poiProgress(state.world, poi.id).done;
}

export interface PoiView {
  poi: PoiDef;
  open: boolean;
}

/** Points of interest at the current location that the character knows about. */
export function poiList(state: GameState, content: Content, nowMs?: number): PoiView[] {
  const loc = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  if (!loc) return [];
  return loc.pois
    .filter((p) => !p.hidden || World.poiProgress(state.world, p.id).found)
    .map((poi) => ({ poi, open: !busy(state) && !poiDone(state, poi, content, nowMs) && allHold(poi.requires, evalCtx(state, content)) }));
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
  if (state.dead) return fail(state, DEAD);
  if (view.poi.kind === 'refuge') return { ok: true, state };
  if (view.poi.kind === 'hostile') return fail(state, 'That is not something to walk into. Prepare for it.');
  if (!view.open) return fail(state, 'There is nothing more to do there.');
  const next = clone(state);
  next.note = '';
  return { ok: true, state: enterPoi(next, view.poi, content) };
}

/** Whether there is a scene to (re)enter at the current location. */
export const sceneAvailable = (state: GameState, content: Content): boolean => poiList(state, content).some((v) => v.open && v.poi.kind === 'encounter');

// ---- moving ------------------------------------------------------------------------------------

export function moveTo(state: GameState, target: HexCoord, content: Content): StepResult {
  if (state.dead) return fail(state, DEAD);
  if (state.encounter) return fail(state, 'You cannot leave while the situation is unresolved.');
  if (state.engagement) return fail(state, 'You cannot leave while a fight is waiting on you.');
  const next = clone(state);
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
  if (busy(state)) return fail(state, 'Not now.');
  const link = availableLinks(state, content).find((l) => l.id === linkId);
  if (!link) return fail(state, 'There is no way through.');
  const next = clone(state);
  const r = World.travelLink(next.world, content.world, link);
  if (!r.ok) return fail(state, r.error);
  next.note = link.text;
  return { ok: true, state: arrive(next, r.hex, r.first, content) };
}

/** Where the character has been and what is left to do there. */
export function hexState(state: GameState, content: Content, region: string, coord: HexCoord, nowMs?: number): 'unknown' | 'glimpsed' | 'visited' | 'explored' {
  const k = state.world.hexes[World.hexRef(region, coord)];
  if (!k) return 'unknown';
  if (k === 'glimpsed') return 'glimpsed';
  const pois = World.hexAt(content.world, region, coord)?.location?.pois.filter((p) => !p.hidden && p.kind !== 'refuge') ?? [];
  return pois.length > 0 && pois.every((p) => poiDone(state, p, content, nowMs)) ? 'explored' : 'visited';
}

// ---- equipment ---------------------------------------------------------------------------------------

export function equipItem(state: GameState, itemId: string, content: Content): StepResult {
  if (busy(state)) return fail(state, 'Not now.');
  const next = clone(state);
  const err = Inv.equip(next.character, itemId, content.items);
  return err ? fail(state, err) : { ok: true, state: next };
}

export function unequipSlot(state: GameState, slot: EquipSlot, content: Content): StepResult {
  if (busy(state)) return fail(state, 'Not now.');
  const next = clone(state);
  const err = Inv.unequip(next.character, slot, content.carrySlots);
  return err ? fail(state, err) : { ok: true, state: next };
}

/** Leave something behind for good. */
export function discardItem(state: GameState, itemId: string): StepResult {
  if (busy(state)) return fail(state, 'Not now.');
  const next = clone(state);
  return Inv.removeFrom(next.character.inventory, itemId, 1) === 1 ? { ok: true, state: next } : fail(state, 'You are not carrying that.');
}

export function fitRelic(state: GameState, targetItemId: string, relicItemId: string, content: Content): StepResult {
  if (busy(state)) return fail(state, 'Not now.');
  const next = clone(state);
  const err = Inv.attachRelic(next.character, targetItemId, relicItemId, content.items);
  return err ? fail(state, err) : { ok: true, state: next };
}

// ---- the Refuge --------------------------------------------------------------------------------------

type RefugeOp = (s: GameState) => { ok: true } | { ok: false; error: string };

function refugeStep(state: GameState, content: Content, needsPresence: boolean, op: RefugeOp): StepResult {
  if (needsPresence && !atRefuge(state, content)) return fail(state, 'You have to be at the Refuge for that.');
  if (busy(state)) return fail(state, 'Not now.');
  const next = clone(state);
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
    const next = clone(state);
    next.refuge.lastSyncAt = nowMs;
    return { ok: true, state: next };
  }
  const ticks = Math.floor((nowMs - last) / content.refuge.tickMs);
  if (ticks <= 0) return { ok: true, state };
  const next = clone(state);
  Refuge.advance(next.refuge, content, ticks);
  if (atRefuge(next, content) && !next.dead) recover(next.character, content.injuries, ticks);
  next.refuge.lastSyncAt = last + ticks * content.refuge.tickMs;
  return { ok: true, state: next };
}

/** The Refuge keeps working while the character is away. Whatever drives the clock calls this. */
export function advanceRefuge(state: GameState, ticks: number, content: Content): StepResult {
  const next = clone(state);
  Refuge.advance(next.refuge, content, ticks);
  if (atRefuge(next, content) && !next.dead) recover(next.character, content.injuries, ticks);
  return { ok: true, state: next };
}

// ---- asynchronous combat -------------------------------------------------------------------------------
// A hostile site becomes a shared EncounterRecord. The character prepares, may call for help, and the fight is
// resolved by a pure function when the initiator starts it or at the deadline (nightfall). Settling is lazy and
// idempotent: whoever loads the game next applies whatever came due, with the same result.

const fightId = (poiId: string) => `fight:${poiId}`;

function hostileHere(state: GameState, poiId: string, content: Content, nowMs: number): { poi: PoiDef } | string {
  const view = poiList(state, content, nowMs).find((v) => v.poi.id === poiId && v.poi.kind === 'hostile');
  if (!view) return 'There is nothing like that here.';
  if (!view.open) return 'There is nothing more to do there.';
  if (!view.poi.combatId || !content.combats[view.poi.combatId]) return 'Nothing can be done about that.';
  return { poi: view.poi };
}

const asWho = (state: GameState, content: Content) => ({
  id: state.character.id,
  kind: 'explorer' as const,
  name: state.character.name,
  tags: [...characterTags(state.character, content)],
});

const nearby = (state: GameState): { region: string; hex: HexCoord } => ({ region: state.world.position.region, hex: state.world.position.hex });

/** Commit to a hostile site: starts a new encounter there, or joins one that is still being prepared. */
export function startEncounter(state: GameState, poiId: string, nowMs: number, content: Content, stance?: Stance): StepResult {
  if (busy(state)) return fail(state, state.dead ? DEAD : 'Not now.');
  const settled = settleEncounters(state, nowMs, content);
  const base = settled.state;
  const h = hostileHere(base, poiId, content, nowMs);
  if (typeof h === 'string') return fail(state, h);
  const def = content.combats[h.poi.combatId!]!;
  const next = clone(base);
  next.note = '';
  const id = fightId(poiId);
  const existing = next.encounters[id];
  if (existing && existing.status === 'preparing') {
    const r = Fight.join(existing, asWho(next, content), nearby(next), nowMs, content);
    if (!r.ok) return fail(state, r.error);
  } else {
    const rng = createRng(next.rngState);
    const seed = Math.floor(rng.next() * 4294967296);
    next.rngState = rng.getState();
    next.encounters[id] = Fight.createEncounter({ id, def, site: { ...nearby(next), poiId }, initiator: asWho(next, content), now: nowMs, seed, stance }, content);
  }
  next.engagement = id;
  return { ok: true, state: next };
}

function mine(state: GameState): EncounterRecord | null {
  return state.engagement ? state.encounters[state.engagement] ?? null : null;
}

type FightOp = (rec: EncounterRecord, me: string) => Fight.Result;

function fightStep(state: GameState, nowMs: number, content: Content, op: FightOp): StepResult {
  const settled = settleEncounters(state, nowMs, content);
  const next = clone(settled.state);
  const rec = mine(next);
  if (!rec) return { ok: false, state: settled.state, error: 'You are not in a fight.' };
  const r = op(rec, next.character.id);
  return r.ok ? { ok: true, state: next } : { ok: false, state: settled.state, error: r.error };
}

/** What you will bring: one ability and some items you actually carry. */
export function prepareEncounter(state: GameState, readied: Readied, nowMs: number, content: Content): StepResult {
  for (const it of readied.items) if (Inv.countOf(state.character, it.item) < it.qty) return fail(state, 'You are not carrying that.');
  return fightStep(state, nowMs, content, (rec, me) => Fight.ready(rec, me, readied, nowMs, content));
}

export const setStance = (state: GameState, stance: Stance, nowMs: number, content: Content): StepResult =>
  fightStep(state, nowMs, content, (rec, me) => Fight.setStance(rec, me, stance, nowMs));

export const callForHelp = (state: GameState, text: string, nowMs: number, content: Content): StepResult =>
  fightStep(state, nowMs, content, (rec, me) => Fight.requestHelp(rec, me, text, nowMs, content));

/** Start the fight now rather than waiting for help. The result is applied straight away. */
export function initiateEncounter(state: GameState, nowMs: number, content: Content): StepResult {
  const r = fightStep(state, nowMs, content, (rec, me) => Fight.initiate(rec, me, nowMs, content));
  return r.ok ? settleEncounters(r.state, nowMs, content) : r;
}

export function withdrawFromEncounter(state: GameState, nowMs: number, content: Content): StepResult {
  const r = fightStep(state, nowMs, content, (rec, me) => Fight.leave(rec, me, nowMs));
  if (!r.ok) return r;
  r.state.engagement = null;
  return r;
}

/** How the situation looks right now, in words. */
export function dangerOf(state: GameState, nowMs: number, content: Content): Danger | null {
  const rec = mine(state);
  return rec && rec.status === 'preparing' ? assess(rec, content, nowMs).danger : null;
}

/**
 * Resolve every encounter that has come due, then apply the result to this character once.
 * Death leaves everything carried in a cache where the character fell.
 */
export function settleEncounters(state: GameState, nowMs: number, content: Content): StepResult {
  const due = Object.values(state.encounters).some((r) => r.status === 'preparing' && nowMs >= r.resolveAt);
  const pending = (() => {
    const r = mine(state);
    return !!r && r.status !== 'preparing' && !r.outcome?.appliedTo.includes(state.character.id);
  })();
  const released = !!state.engagement && mine(state)?.status === 'withdrawn';
  if (!due && !pending && !released) return { ok: true, state };
  const next = clone(state);
  for (const rec of Object.values(next.encounters)) Fight.resolveIfDue(rec, nowMs, content);
  const rec = mine(next);
  if (rec && rec.status === 'withdrawn') next.engagement = null;
  if (rec && rec.status === 'resolved' && rec.outcome && !rec.outcome.appliedTo.includes(next.character.id)) applyOutcome(next, rec, content);
  return { ok: true, state: next };
}

export function applyOutcome(next: GameState, rec: EncounterRecord, content: Content): void {
  const out = rec.outcome!;
  const me = next.character.id;
  const res = out.results[me];
  const w: Work = { state: next, content, enc: null };
  const notes = [...out.story];
  World.applyWorldEffects(next.world, out.world);
  if (res) {
    for (const c of res.consumed) Inv.take(next.character, c.item, c.qty);
    if (res.fate === 'dead') {
      const items = [...next.character.inventory, ...Inv.equipped(next.character)].map((i) => clone(i));
      next.character.inventory = [];
      next.character.equipment = {};
      next.world.caches.push({ id: `cache:${out.resolvedAt}:${me}`, region: rec.site.region, hex: { ...rec.site.hex }, from: next.character.name, items });
      next.dead = { region: rec.site.region, hex: { ...rec.site.hex }, at: out.resolvedAt };
      notes.push('Everything you carried was left where you fell.');
    } else {
      for (const l of res.loot) {
        if (!giveItem(w, l.item, l.qty)) notes.push(`Your pack was full, so the ${content.items[l.item]?.name.toLowerCase() ?? l.item} stayed behind.`);
      }
      for (const i of res.injuries) addCondition(next.character, content, i.condition, i.severity);
    }
    for (const d of res.discoveries) addEntry(next.codex, content.codex, d);
  }
  out.appliedTo.push(me);
  next.engagement = null;
  next.pendingReport = rec.id;
  next.note = notes.join(' ');
}

/** The player has read the aftermath. */
export function dismissReport(state: GameState): StepResult {
  if (!state.pendingReport) return { ok: true, state };
  const next = clone(state);
  next.pendingReport = null;
  next.note = '';
  return { ok: true, state: next };
}

// ---- what a fallen character left behind --------------------------------------------------------------------

export const cachesHere = (state: GameState) => World.cachesAt(state.world, state.world.position.region, state.world.position.hex);

/** Take what you can carry from a cache. Whatever does not fit stays in it. */
export function lootCache(state: GameState, cacheId: string, content: Content): StepResult {
  if (busy(state)) return fail(state, state.dead ? DEAD : 'Not now.');
  const here = cachesHere(state).find((c) => c.id === cacheId);
  if (!here) return fail(state, 'There is nothing like that here.');
  const next = clone(state);
  const cache = next.world.caches.find((c) => c.id === cacheId)!;
  const left: typeof cache.items = [];
  for (const inst of cache.items) {
    if (Inv.canCarry(next.character, inst.itemId, content.carrySlots)) Inv.addInstance(next.character.inventory, inst);
    else left.push(inst);
  }
  cache.items = left;
  if (left.length === 0) next.world.caches = next.world.caches.filter((c) => c.id !== cacheId);
  next.note = left.length ? 'Your pack is full. The rest stays where it lies.' : '';
  return { ok: true, state: next };
}

