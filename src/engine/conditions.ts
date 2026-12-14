// Evaluating conditions and chances. Pure: reads state, never changes it.
import type { Chance, Character, Cond, Content, GameState } from './types.js';

export interface EvalCtx {
  state: GameState;
  content: Content;
  vars: Record<string, number>;
}

export function itemCount(character: Character, itemId: string): number {
  return character.inventory.find((s) => s.itemId === itemId)?.quantity ?? 0;
}

/** Hidden capabilities: the union of tags from every trait held and every item carried. */
export function characterTags(character: Character, content: Content): Set<string> {
  const tags = new Set<string>();
  for (const t of character.traits) for (const tag of content.traits[t.id]?.tags ?? []) tags.add(tag);
  for (const s of character.inventory) for (const tag of content.items[s.itemId]?.tags ?? []) tags.add(tag);
  return tags;
}

const within = (value: number, min: number | undefined, max: number | undefined, defaultMin = 1) =>
  value >= (min ?? defaultMin) && value <= (max ?? Infinity);

export function check(cond: Cond, ctx: EvalCtx): boolean {
  if ('tag' in cond) return characterTags(ctx.state.character, ctx.content).has(cond.tag);
  if ('trait' in cond) return ctx.state.character.traits.some((t) => t.id === cond.trait);
  if ('item' in cond) return itemCount(ctx.state.character, cond.item) > 0;
  if ('flag' in cond) return within(ctx.state.flags[cond.flag] ?? 0, cond.min, cond.max);
  if ('var' in cond) return within(ctx.vars[cond.var] ?? 0, cond.min, cond.max);
  if ('not' in cond) return !check(cond.not, ctx);
  return cond.any.some((c) => check(c, ctx));
}

export function allHold(conds: Cond[] | undefined, ctx: EvalCtx): boolean {
  return (conds ?? []).every((c) => check(c, ctx));
}

/** Probability in [0.05, 0.95]; nothing is ever certain or impossible. */
export function probability(chance: Chance, ctx: EvalCtx): number {
  let p = chance.base;
  for (const m of chance.mods ?? []) if (check(m.when, ctx)) p += m.add;
  return Math.min(0.95, Math.max(0.05, p));
}
