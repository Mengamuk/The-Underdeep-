// Run-level operations: starting an expedition, moving, visiting points of interest,
// and joining the systems together (scene, world, refuge, combat, equipment).
import { createRng } from '../core/rng.js';
import type { HexCoord } from '../core/hex.js';
import { addTrait, giveItem, noteFind, type Work } from '../systems/rules/effects.js';
import { allHold, type EvalCtx } from '../systems/rules/conditions.js';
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
import { emptyBots } from '../systems/bots/types.js';
import * as Bots from '../systems/bots/bots.js';
import { CURRENT_VERSION } from './migrations.js';
import type { Content, GameState, StepResult } from './types.js';
import { clone } from '../core/clone.js';

export const SAVE_VERSION = CURRENT_VERSION;

export const fail = (state: GameState, error: string): StepResult => ({ ok: false, state, error });
export const DEAD = 'Your story ends here.';
/** Dead, or committed to a fight: nothing else can be done meanwhile. */
const busy = (s: GameState): boolean => !!s.dead || !!s.engagement || !!s.fight;

/** `codex` carries discoveries over from earlier expeditions. */
export function newGame(seed: number, startingTrait: string, content: Content, codex: string[] = []): GameState {
  if (!content.startingTraits.includes(startingTrait)) throw new Error(`"${startingTrait}" is not a starting trait`);
  const state: GameState = {
    version: SAVE_VERSION,
    rngState: seed >>> 0,
    character: createCharacter('player', 'Tamsin Vale'),
    world: World.createWorldState(content.world),
    refuge: Refuge.createRefuge(content.refuge),
    bots: emptyBots(seed),
    engagement: null,
    encounters: {},
    pendingReport: null,
    fight: null,
    dead: null,
    flags: {},
    codex: [...codex],
    finds: [],
  };
  const w: Work = { state, content };
  for (const s of content.startingItems) {
    giveItem(w, s.item, s.qty);
    if (s.equip) Inv.equip(state.character, s.item, content.items);
  }
  addTrait(w, startingTrait, 'selected');
  // What you set out with is already known at home.
  for (const s of content.startingItems) if (!state.refuge.discoveries.includes(`item:${s.item}`)) state.refuge.discoveries.push(`item:${s.item}`);
  state.finds = [];
  return state;
}

// ---- where the character is --------------------------------------------------------------------

export const position = (s: GameState) => s.world.position;
export const currentHex = (s: GameState, c: Content): RegionHexDef | undefined => World.hexAt(c.world, s.world.position.region, s.world.position.hex);
export const currentRegion = (s: GameState, c: Content) => World.regionOf(c.world, s.world.position.region);

const evalCtx = (state: GameState, content: Content): EvalCtx => ({ state, content });

// ---- points of interest ------------------------------------------------------------------------

/** A hostile site is closed while its enemy is beaten. `nowMs` lets a timed clearing lapse; without it, any clearing counts. */
export function hostileCleared(state: GameState, poi: PoiDef, nowMs?: number): boolean {
  return nowMs === undefined ? (state.world.changes[`cleared:${poi.id}`] ?? 0) > 0 : World.changeActive(state.world, `cleared:${poi.id}`, nowMs);
}

export function poiDone(state: GameState, poi: PoiDef, content: Content, nowMs?: number): boolean {
  if (poi.kind === 'refuge') return false;
  if (poi.kind === 'hostile') return hostileCleared(state, poi, nowMs);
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

/** Pick up what lies in the open, or mark what can be read. Nothing is taken when the pack has no room. */
function useObject(next: GameState, poi: PoiDef, content: Content): StepResult | null {
  const w: Work = { state: next, content };
  const need = (poi.yields ?? []).filter((y) => !Inv.canCarry(next.character, y.item, content.carrySlots)).length;
  const free = content.carrySlots - Inv.slotsUsed(next.character);
  if (poi.kind === 'resource' && need > free) return fail(next, 'Pack full');
  for (const y of poi.yields ?? []) giveItem(w, y.item, y.qty);
  if (poi.codex) addEntry(next.codex, content.codex, poi.codex);
  World.markPoi(next.world, poi.id, { found: true, done: true, visits: World.poiProgress(next.world, poi.id).visits + 1 });
  return null;
}

/** Tap an object lying in the open: a find to pick up, or a mark to read. */
export function visitPoi(state: GameState, poiId: string, content: Content): StepResult {
  const view = poiList(state, content).find((v) => v.poi.id === poiId);
  if (!view) return fail(state, 'Nothing here');
  if (state.dead) return fail(state, DEAD);
  if (view.poi.kind === 'refuge') return { ok: true, state };
  if (view.poi.kind !== 'resource' && view.poi.kind !== 'lore') return fail(state, 'Not that way');
  if (!view.open) return fail(state, 'Nothing more');
  // A guard on the hex has to be dealt with first; only a lurker that has not woken stays out of the way.
  const here = World.locationAt(content.world, state.world.position.region, state.world.position.hex);
  if (here?.pois.some((p) => p.kind === 'hostile' && (!p.hidden || World.poiProgress(state.world, p.id).found) && !hostileCleared(state, p))) return fail(state, 'Something is watching');
  const next = clone(state);
  const blocked = useObject(next, view.poi, content);
  bringHome(next, content);
  return blocked ? { ...blocked, state } : { ok: true, state: next };
}

// ---- moving ------------------------------------------------------------------------------------

export function moveTo(state: GameState, target: HexCoord, content: Content): StepResult {
  if (state.dead) return fail(state, DEAD);
  if (state.engagement || state.fight) return fail(state, 'A fight is waiting');
  const next = clone(state);
  const r = World.travelTo(next.world, content.world, target);
  if (!r.ok) return fail(state, r.error);
  return { ok: true, state: arrive(next, content) };
}

/**
 * Bringing a find home is what makes it knowledge: the Refuge records it, and the Codex entry it unlocks is written.
 * Nothing is recorded out in the field, and an explorer who dies loses what they had not yet brought back.
 */
export function bringHome(next: GameState, content: Content): void {
  if (next.dead || next.finds.length === 0 || !atRefuge(next, content)) return;
  for (const key of next.finds) {
    if (!next.refuge.discoveries.includes(key)) next.refuge.discoveries.push(key);
    const entry = content.discoveryCodex[key];
    if (entry) addEntry(next.codex, content.codex, entry);
  }
  next.finds = [];
}

function arrive(next: GameState, content: Content): GameState {
  bringHome(next, content);
  // Setting out takes you off any post and out of your bed.
  if (!atRefuge(next, content)) {
    Refuge.ungarrison(next.refuge, next.character.id);
    Refuge.discharge(next.refuge, next.character.id);
  }
  return next;
}

/** Time passing at the Refuge: you mend, twice as fast in an infirmary bed, and leave the bed once you are well. */
export function restAtRefuge(next: GameState, content: Content, ticks: number): void {
  if (!atRefuge(next, content) || next.dead) return;
  const inBed = next.refuge.beds.includes(next.character.id);
  recover(next.character, content.injuries, ticks, inBed);
  const c = next.character;
  if (inBed && c.injuries.length === 0 && c.health.current >= c.health.max) Refuge.discharge(next.refuge, c.id);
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
  return { ok: true, state: arrive(next, content) };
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
  bringHome(next, content);
  const r = op(next);
  return r.ok ? { ok: true, state: next } : fail(state, r.error);
}

export const refugeDeposit = (s: GameState, itemId: string, qty: number, c: Content) => refugeStep(s, c, true, (n) => Refuge.deposit(n.refuge, n.character, itemId, qty));
export const refugeWithdraw = (s: GameState, itemId: string, qty: number, c: Content) => refugeStep(s, c, true, (n) => Refuge.withdraw(n.refuge, n.character, itemId, qty, c.carrySlots));
export const refugeBuild = (s: GameState, buildingId: string, c: Content) => refugeStep(s, c, false, (n) => Refuge.startConstruction(n.refuge, c.refuge, buildingId));
/** Station yourself at a building: to hurry its construction along, or to work it. Only possible while you are at the Refuge. */
export const refugeGarrison = (s: GameState, buildingId: string, c: Content) => refugeStep(s, c, true, (n) => Refuge.garrison(n.refuge, c.refuge, n.character.id, buildingId));
export const refugeUngarrison = (s: GameState, c: Content) => refugeStep(s, c, true, (n) => (Refuge.ungarrison(n.refuge, n.character.id), { ok: true }));
/** Take a bed in the infirmary. Recovery there goes twice as fast. */
export const refugeAdmit = (s: GameState, c: Content) => refugeStep(s, c, true, (n) => Refuge.admit(n.refuge, c.refuge, n.character.id));
export const refugeDischarge = (s: GameState, c: Content) => refugeStep(s, c, true, (n) => (Refuge.discharge(n.refuge, n.character.id), { ok: true }));
export const refugeStudy = (s: GameState, researchId: string, c: Content) => refugeStep(s, c, false, (n) => Research.startResearch(n.refuge, c, researchId));
export const refugeMake = (s: GameState, recipeId: string, c: Content) => refugeStep(s, c, false, (n) => Research.startProduction(n.refuge, c, recipeId));
export const refugeAssign = (s: GameState, who: string, a: Parameters<typeof Refuge.assign>[3], c: Content) => refugeStep(s, c, false, (n) => Refuge.assign(n.refuge, c.refuge, who, a));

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
  runTime(next, content, last, ticks);
  next.refuge.lastSyncAt = last + ticks * content.refuge.tickMs;
  return { ok: true, state: next };
}

/** The Refuge keeps working while the character is away. Whatever drives the clock calls this. */
export function advanceRefuge(state: GameState, ticks: number, content: Content): StepResult {
  const next = clone(state);
  Refuge.advance(next.refuge, content, ticks);
  restAtRefuge(next, content, ticks);
  return { ok: true, state: next };
}

/**
 * Whole ticks of Refuge time starting at wall-clock `from`, with the bots acting at their own times in between,
 * so a long absence still plays out in order: who was posted where, and when, decides what got built or made.
 */
function runTime(next: GameState, content: Content, from: number, ticks: number): void {
  const step = content.refuge.tickMs;
  const end = from + ticks * step;
  let cur = from;
  const defs = { refuge: content.refuge, world: content.world };
  for (let guard = 0; guard < 5000; guard++) {
    const bot = next.bots.list.length ? Bots.nextDue(next.bots, end) : null;
    if (!bot) break;
    const k = Math.floor((bot.nextAt - cur) / step);
    if (k > 0) {
      Refuge.advance(next.refuge, content, k);
      restAtRefuge(next, content, k);
      cur += k * step;
    }
    Bots.act(next.bots, bot, next, defs);
  }
  const left = Math.round((end - cur) / step);
  if (left > 0) {
    Refuge.advance(next.refuge, content, left);
    restAtRefuge(next, content, left);
  }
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

/** Creates the shared record for a hostile site, or joins one still being prepared. Works on the caller's copy. */
export function openEncounter(next: GameState, poi: PoiDef, nowMs: number, content: Content, stance?: Stance): string | null {
  const def = content.combats[poi.combatId!]!;
  const id = fightId(poi.id);
  const existing = next.encounters[id];
  if (existing && existing.status === 'preparing') {
    const r = Fight.join(existing, asWho(next, content), nearby(next), nowMs, content);
    if (!r.ok) return r.error;
  } else {
    const rng = createRng(next.rngState);
    const seed = Math.floor(rng.next() * 4294967296);
    next.rngState = rng.getState();
    next.encounters[id] = Fight.createEncounter({ id, def, site: { ...nearby(next), poiId: poi.id }, initiator: asWho(next, content), now: nowMs, seed, stance }, content);
  }
  next.engagement = id;
  for (const e of def.enemies) noteFind(next, `creature:${e.enemy}`);
  return null;
}

/** Commit to a hostile site: starts a new encounter there, or joins one that is still being prepared. */
export function startEncounter(state: GameState, poiId: string, nowMs: number, content: Content, stance?: Stance): StepResult {
  if (busy(state)) return fail(state, state.dead ? DEAD : 'Not now');
  const settled = settleEncounters(state, nowMs, content);
  const base = settled.state;
  const h = hostileHere(base, poiId, content, nowMs);
  if (typeof h === 'string') return fail(state, h);
  const next = clone(base);
  const err = openEncounter(next, h.poi, nowMs, content, stance);
  return err ? fail(state, err) : { ok: true, state: next };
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
  const w: Work = { state: next, content };
  World.applyWorldEffects(next.world, out.world);
  if (res) {
    for (const c of res.consumed) Inv.take(next.character, c.item, c.qty);
    if (res.fate === 'dead') {
      const items = [...next.character.inventory, ...Inv.equipped(next.character)].map((i) => clone(i));
      next.character.inventory = [];
      next.character.equipment = {};
      next.world.caches.push({ id: `cache:${out.resolvedAt}:${me}`, region: rec.site.region, hex: { ...rec.site.hex }, from: next.character.name, items });
      next.dead = { region: rec.site.region, hex: { ...rec.site.hex }, at: out.resolvedAt };
    } else {
      for (const l of res.loot) giveItem(w, l.item, l.qty);
      for (const i of res.injuries) addCondition(next.character, content, i.condition, i.severity);
    }
    for (const d of res.discoveries) addEntry(next.codex, content.codex, d);
  }
  out.appliedTo.push(me);
  next.engagement = null;
  next.pendingReport = rec.id;
}

/** The player has read the aftermath. */
export function dismissReport(state: GameState): StepResult {
  if (!state.pendingReport) return { ok: true, state };
  const next = clone(state);
  next.pendingReport = null;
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
  return { ok: true, state: next };
}

