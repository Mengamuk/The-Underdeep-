// Applying effects. These mutate the working copy of the state that the caller owns.
import { itemCount, allHold, type EvalCtx } from './conditions.js';
import type { Content, Effect, EncounterState, GameState, Origin } from './types.js';

export interface Work {
  state: GameState;
  content: Content;
  enc: EncounterState | null;
}

export function evalCtx(w: Work): EvalCtx {
  return { state: w.state, content: w.content, vars: w.enc?.vars ?? {} };
}

const clamp0 = (n: number) => Math.max(0, n);

export function giveItem(w: Work, itemId: string, qty = 1): void {
  const stack = w.state.character.inventory.find((s) => s.itemId === itemId);
  if (stack) stack.quantity += qty;
  else w.state.character.inventory.push({ itemId, quantity: qty });
  if (w.enc && !w.enc.report.items.includes(itemId)) w.enc.report.items.push(itemId);
}

export function takeItem(w: Work, itemId: string, qty = 1): void {
  const inv = w.state.character.inventory;
  const stack = inv.find((s) => s.itemId === itemId);
  if (!stack) return;
  stack.quantity -= qty;
  if (stack.quantity <= 0) inv.splice(inv.indexOf(stack), 1);
}

export function addCodex(w: Work, id: string): void {
  if (!w.content.codex[id] || w.state.codex.includes(id)) return;
  w.state.codex.push(id);
  w.enc?.report.codex.push(id);
}

function noteTrait(w: Work, id: string): void {
  addCodex(w, `trait_${id}`);
  if (w.enc && !w.enc.report.traits.includes(id)) w.enc.report.traits.push(id);
}

export function addTrait(w: Work, id: string, origin: Origin): void {
  const def = w.content.traits[id];
  if (!def || w.state.character.traits.some((t) => t.id === id)) return;
  const revealed = !(def.revealWhen && def.revealWhen.length > 0);
  w.state.character.traits.push({ id, origin, revealed, age: 0 });
  if (revealed) noteTrait(w, id);
  evolveTraits(w);
}

export function revealTrait(w: Work, id: string): void {
  const t = w.state.character.traits.find((x) => x.id === id);
  if (!t || t.revealed) return;
  t.revealed = true;
  noteTrait(w, id);
}

export function removeTrait(w: Work, id: string): void {
  w.state.character.traits = w.state.character.traits.filter((t) => t.id !== id);
}

/** Two traits that interact turn into a third. */
export function evolveTraits(w: Work): void {
  for (const t of [...w.state.character.traits]) {
    for (const e of w.content.traits[t.id]?.evolves ?? []) {
      if (!w.state.character.traits.some((x) => x.id === e.with) || !w.state.character.traits.some((x) => x.id === t.id)) continue;
      removeTrait(w, t.id);
      removeTrait(w, e.with);
      addTrait(w, e.into, 'acquired');
      w.enc?.log.push({ kind: 'result', text: e.text });
      return;
    }
  }
}

/** Hidden traits come to light when their discovery conditions hold. */
export function checkReveals(w: Work): void {
  for (const t of w.state.character.traits) {
    if (t.revealed) continue;
    const def = w.content.traits[t.id];
    if (def?.revealWhen && allHold(def.revealWhen, evalCtx(w))) revealTrait(w, t.id);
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
      case 'swap':
        if (itemCount(w.state.character, e.from) > 0) {
          takeItem(w, e.from);
          giveItem(w, e.to);
        }
        break;
      case 'trait': addTrait(w, e.id, e.origin); break;
      case 'dropTrait': removeTrait(w, e.id); break;
      case 'reveal': revealTrait(w, e.id); break;
      case 'codex': addCodex(w, e.id); break;
      case 'revealMap': w.state.mapRevealed = true; break;
    }
  }
}
