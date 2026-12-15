// The life of an EncounterRecord: creating it, preparing, getting help, and resolving it when it is due.
// Functions mutate the record they are given; callers pass a copy. Nothing here reads a clock.
import { createRng } from '../../core/rng.js';
import type { HexCoord } from '../../core/hex.js';
import { nextNightfall } from '../../core/time.js';
import { resolveEncounter } from './resolve.js';
import type { CombatDef, CombatDefs, EncounterRecord, Participant, Readied, Stance } from './types.js';

export type Result = { ok: true } | { ok: false; error: string };
const fail = (error: string): Result => ({ ok: false, error });
const OK: Result = { ok: true };

export interface WhoInput {
  id: string;
  kind: 'explorer' | 'local';
  name: string;
  tags: string[];
}

const empty = (): Readied => ({ ability: null, items: [] });

function participant(who: WhoInput, now: number): Participant {
  return { id: who.id, kind: who.kind, name: who.name, joinedAt: now, tags: [...who.tags].sort(), readied: empty(), status: 'ready' };
}

/** Until the next nightfall, but never less than the shortest wait and never more than the longest. */
export function deadlineFor(now: number, defs: CombatDefs): number {
  const r = defs.combat;
  return Math.min(now + r.maxWindowMs, Math.max(now + r.minWindowMs, nextNightfall(now, r.dayCycle)));
}

export function createEncounter(args: { id: string; def: CombatDef; site: { region: string; hex: HexCoord; poiId: string }; initiator: WhoInput; now: number; seed: number; stance?: Stance }, defs: CombatDefs): EncounterRecord {
  return {
    id: args.id,
    defId: args.def.id,
    site: { region: args.site.region, hex: { ...args.site.hex }, poiId: args.site.poiId },
    status: 'preparing',
    createdAt: args.now,
    resolveAt: deadlineFor(args.now, defs),
    initiatorId: args.initiator.id,
    stance: args.stance ?? 'withdraw_if_outmatched',
    seed: args.seed >>> 0,
    call: null,
    participants: [participant(args.initiator, args.now)],
    outcome: null,
  };
}

const find = (rec: EncounterRecord, id: string) => rec.participants.find((p) => p.id === id);
const open = (rec: EncounterRecord, now: number): Result => (rec.status !== 'preparing' || now >= rec.resolveAt ? fail('It is too late for that.') : OK);

export const readyCount = (rec: EncounterRecord): number => rec.participants.filter((p) => p.status === 'ready').length;

/** `at` is where the joiner is standing: helping means going there. */
export function join(rec: EncounterRecord, who: WhoInput, at: { region: string; hex: HexCoord }, now: number, defs: CombatDefs): Result {
  const o = open(rec, now);
  if (!o.ok) return o;
  if (at.region !== rec.site.region || at.hex.q !== rec.site.hex.q || at.hex.r !== rec.site.hex.r) return fail('You have to be there to help.');
  const existing = find(rec, who.id);
  if (existing) return fail(existing.status === 'ready' ? 'You are already in it.' : 'You have already left this.');
  if (readyCount(rec) >= (defs.combats[rec.defId]?.maxParticipants ?? 1)) return fail('There is no room for more.');
  rec.participants.push(participant(who, now));
  return OK;
}

export function ready(rec: EncounterRecord, id: string, readied: Readied, now: number, defs: CombatDefs): Result {
  const o = open(rec, now);
  if (!o.ok) return o;
  const p = find(rec, id);
  if (!p || p.status !== 'ready') return fail('You are not in this.');
  if (readied.ability) {
    const ab = defs.combat.abilities[readied.ability];
    if (!ab) return fail('There is no such thing to try.');
    if (!ab.requires.every((t) => p.tags.includes(t))) return fail('You cannot do that.');
  }
  for (const it of readied.items) if (!defs.items[it.item] || !(it.qty > 0)) return fail('That is not something you can use.');
  p.readied = { ability: readied.ability, items: readied.items.map((i) => ({ ...i })) };
  return OK;
}

/** The most dangerous enemy in the fight. */
export const tierOf = (rec: EncounterRecord, defs: CombatDefs): number => Math.max(0, ...(defs.combats[rec.defId]?.enemies ?? []).map((e) => defs.enemies[e.enemy]?.tier ?? 0));

/** Only dangerous enemies are worth other people's trouble, and a call can be made once. */
export const canCallForHelp = (rec: EncounterRecord, defs: CombatDefs): boolean => rec.status === 'preparing' && rec.call === null && tierOf(rec, defs) >= 1;

export function requestHelp(rec: EncounterRecord, id: string, text: string, now: number, defs: CombatDefs): Result {
  const o = open(rec, now);
  if (!o.ok) return o;
  if (!find(rec, id) || find(rec, id)!.status !== 'ready') return fail('You are not in this.');
  if (rec.call) return fail('You have already called for help.');
  if (tierOf(rec, defs) < 1) return fail('This is nothing you need anyone else for.');
  rec.call = { raisedAt: now, text };
  return OK;
}

/** What the initiator will do if the deadline passes with the fight still lost. */
export function setStance(rec: EncounterRecord, id: string, stance: Stance, now: number): Result {
  const o = open(rec, now);
  if (!o.ok) return o;
  if (id !== rec.initiatorId) return fail('Only the one who found it can decide that.');
  rec.stance = stance;
  return OK;
}

/** Leave before it resolves. If nobody is left, the encounter is closed without a fight. */
export function leave(rec: EncounterRecord, id: string, now: number): Result {
  const o = open(rec, now);
  if (!o.ok) return o;
  const p = find(rec, id);
  if (!p || p.status !== 'ready') return fail('You are not in this.');
  p.status = 'withdrawn';
  p.readied = empty();
  if (readyCount(rec) === 0) rec.status = 'withdrawn';
  return OK;
}

function resolveNow(rec: EncounterRecord, defs: CombatDefs, at: number): void {
  rec.outcome = resolveEncounter(rec, defs, at, createRng(rec.seed));
  rec.status = 'resolved';
}

/** The initiator chooses not to wait. */
export function initiate(rec: EncounterRecord, id: string, now: number, defs: CombatDefs): Result {
  const o = open(rec, now);
  if (!o.ok) return o;
  if (id !== rec.initiatorId) return fail('Only the one who found it can start it.');
  rec.resolveAt = now;
  resolveNow(rec, defs, now);
  return OK;
}

/** Resolve if the deadline has passed. Safe to call from anywhere, any number of times. */
export function resolveIfDue(rec: EncounterRecord, now: number, defs: CombatDefs): boolean {
  if (rec.status !== 'preparing' || now < rec.resolveAt) return false;
  resolveNow(rec, defs, rec.resolveAt);
  return true;
}
