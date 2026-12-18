// Asking whether a condition holds. Pure: reads state, never changes it.
import type { Cond } from '../../core/cond.js';
import { characterTags, hasCondition, hasTrait } from '../character/character.js';
import { countOf } from '../inventory/inventory.js';
import { hasChange } from '../world/world.js';
import type { Content, GameState } from '../../state/types.js';

export interface EvalCtx {
  state: GameState;
  content: Content;
}

export function check(cond: Cond, ctx: EvalCtx): boolean {
  const c = ctx.state.character;
  if ('tag' in cond) return characterTags(c, ctx.content).has(cond.tag);
  if ('trait' in cond) return hasTrait(c, cond.trait);
  if ('condition' in cond) return hasCondition(c, cond.condition);
  if ('item' in cond) return countOf(c, cond.item) > 0;
  if ('flag' in cond) {
    const v = ctx.state.flags[cond.flag] ?? 0;
    return v >= (cond.min ?? 1) && v <= (cond.max ?? Infinity);
  }
  if ('world' in cond) return hasChange(ctx.state.world, cond.world);
  if ('not' in cond) return !check(cond.not, ctx);
  return cond.any.some((x) => check(x, ctx));
}

export function allHold(conds: Cond[] | undefined, ctx: EvalCtx): boolean {
  return (conds ?? []).every((c) => check(c, ctx));
}
