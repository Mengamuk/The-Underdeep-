// Evaluating conditions and chances. Pure: reads state, never changes it.
import { characterTags, hasCondition, hasTrait } from '../character/character.js';
import { countOf } from '../inventory/inventory.js';
import { hasChange } from '../world/world.js';
import type { Content, GameState } from '../../state/types.js';
import type { Chance, Cond } from './types.js';

export interface EvalCtx {
  state: GameState;
  content: Content;
  vars: Record<string, number>;
}

export const itemCount = countOf;

const within = (value: number, min: number | undefined, max: number | undefined, defaultMin = 1) =>
  value >= (min ?? defaultMin) && value <= (max ?? Infinity);

export function check(cond: Cond, ctx: EvalCtx): boolean {
  const c = ctx.state.character;
  if ('tag' in cond) return characterTags(c, ctx.content).has(cond.tag);
  if ('trait' in cond) return hasTrait(c, cond.trait);
  if ('condition' in cond) return hasCondition(c, cond.condition);
  if ('item' in cond) return countOf(c, cond.item) > 0;
  if ('flag' in cond) return within(ctx.state.flags[cond.flag] ?? 0, cond.min, cond.max);
  if ('var' in cond) return within(ctx.vars[cond.var] ?? 0, cond.min, cond.max);
  if ('world' in cond) return hasChange(ctx.state.world, cond.world);
  if ('not' in cond) return !check(cond.not, ctx);
  return cond.any.some((x) => check(x, ctx));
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
