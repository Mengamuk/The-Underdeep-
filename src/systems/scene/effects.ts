// Applying effects. These mutate the working copy of the state that the caller owns.
// Each effect delegates to the system that owns the thing being changed.
import * as Char from '../character/character.js';
import { addEntry } from '../codex/codex.js';
import * as Inv from '../inventory/inventory.js';
import * as World from '../world/world.js';
import type { Content, GameState } from '../../state/types.js';
import { allHold, type EvalCtx } from './conditions.js';
import type { Origin, Severity } from '../character/types.js';
import type { Effect, EncounterState } from './types.js';

export interface Work {
  state: GameState;
  content: Content;
  enc: EncounterState | null;
}

export function evalCtx(w: Work): EvalCtx {
  return { state: w.state, content: w.content, vars: w.enc?.vars ?? {} };
}

const clamp0 = (n: number) => Math.max(0, n);

/** Returns false, and leaves the item behind, when the pack has no room. */
export function giveItem(w: Work, itemId: string, qty = 1): boolean {
  if (!Inv.tryGive(w.state.character, itemId, w.content.carrySlots, qty)) {
    const name = w.content.items[itemId]?.name.toLowerCase() ?? itemId;
    if (w.enc) {
      (w.enc.report.left ??= []).push(itemId);
      w.enc.log.push({ kind: 'result', text: `Your pack is full. The ${name} stays where it is.` });
    }
    return false;
  }
  if (w.enc && !w.enc.report.items.includes(itemId)) w.enc.report.items.push(itemId);
  return true;
}

export function takeItem(w: Work, itemId: string, qty = 1): void {
  Inv.take(w.state.character, itemId, qty);
}

export function addCodex(w: Work, id: string): void {
  if (addEntry(w.state.codex, w.content.codex, id)) w.enc?.report.codex.push(id);
}

function noteTrait(w: Work, id: string): void {
  addCodex(w, `trait_${id}`);
  if (w.enc && !w.enc.report.traits.includes(id)) w.enc.report.traits.push(id);
}

function noteCondition(w: Work, id: string): void {
  addCodex(w, `condition_${id}`);
  if (w.enc && !w.enc.report.conditions.includes(id)) w.enc.report.conditions.push(id);
}

export function addTrait(w: Work, id: string, origin: Origin): void {
  const r = Char.addTrait(w.state.character, w.content, id, origin);
  if (r.result !== 'added') return;
  if (r.revealed) noteTrait(w, id);
  evolveTraits(w);
}

export function revealTrait(w: Work, id: string): void {
  if (Char.revealTrait(w.state.character, id)) noteTrait(w, id);
}

export function removeTrait(w: Work, id: string): void {
  Char.removeTrait(w.state.character, id);
}

export function addCondition(w: Work, id: string, severity: Severity = 'minor'): void {
  const r = Char.addCondition(w.state.character, w.content, id, severity);
  if ((r.result === 'added' && r.revealed) || r.result === 'worsened') noteCondition(w, id);
}

/** Two traits that interact turn into a third. */
export function evolveTraits(w: Work): void {
  const e = Char.findEvolution(w.state.character, w.content);
  if (!e) return;
  Char.removeTrait(w.state.character, e.a);
  Char.removeTrait(w.state.character, e.b);
  addTrait(w, e.into, 'acquired');
  w.enc?.log.push({ kind: 'result', text: e.text });
}

/** Hidden traits and conditions come to light when their discovery conditions hold. */
export function checkReveals(w: Work): void {
  const ctx = evalCtx(w);
  for (const t of w.state.character.traits) {
    if (t.revealed) continue;
    const def = w.content.traits[t.id];
    if (def?.revealWhen && allHold(def.revealWhen, ctx)) revealTrait(w, t.id);
  }
  for (const k of w.state.character.conditions) {
    if (k.revealed) continue;
    const def = w.content.conditions[k.id];
    if (def?.revealWhen && allHold(def.revealWhen, ctx) && Char.revealCondition(w.state.character, k.id)) noteCondition(w, k.id);
  }
}

export function applyEffects(w: Work, effects: Effect[] | undefined): void {
  for (const e of effects ?? []) {
    switch (e.op) {
      case 'var': {
        if (!w.enc) break;
        let v = w.enc.vars[e.name] ?? 0;
        if (e.set !== undefined) v = e.set;
        if (e.add !== undefined) v += e.add;
        if (e.mod !== undefined) v = v % e.mod;
        w.enc.vars[e.name] = clamp0(v);
        break;
      }
      case 'flag': {
        let v = w.state.flags[e.name] ?? 0;
        if (e.set !== undefined) v = e.set;
        if (e.add !== undefined) v += e.add;
        w.state.flags[e.name] = clamp0(v);
        break;
      }
      case 'give': giveItem(w, e.item, e.qty); break;
      case 'take': takeItem(w, e.item, e.qty); break;
      case 'swap': Inv.swap(w.state.character, e.from, e.to, w.content.items); break;
      case 'trait': addTrait(w, e.id, e.origin); break;
      case 'dropTrait': removeTrait(w, e.id); break;
      case 'reveal': revealTrait(w, e.id); break;
      case 'condition': addCondition(w, e.id, e.severity); break;
      case 'cure': Char.removeCondition(w.state.character, e.id); break;
      case 'codex': addCodex(w, e.id); break;
      case 'world': World.recordChange(w.state.world, e.change); break;
      case 'revealMap': World.revealRegionMap(w.state.world, w.content.world); break;
    }
  }
}
