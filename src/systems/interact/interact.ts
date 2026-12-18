// Asking whether a character can do something. Reads state, never changes it.
import { allHold, check, type EvalCtx } from '../rules/conditions.js';
import { countOf } from '../inventory/inventory.js';
import type { ActionDef, Hazard, Requirement } from './types.js';
import type { Character } from '../character/types.js';

export interface Assessment {
  met: boolean;
  /** Words for what is missing, or '' when nothing is. */
  hint: string;
}

/** Required (`need`), Alternative (`any`) and Consumable (`consume`) parts of a requirement. */
export function assess(req: Requirement | undefined, ctx: EvalCtx, who: Character): Assessment {
  if (!req) return { met: true, hint: '' };
  if (!allHold(req.need, ctx)) return { met: false, hint: req.hint };
  if (req.any && req.any.length > 0 && !req.any.some((c) => check(c, ctx))) return { met: false, hint: req.hint };
  for (const c of req.consume ?? []) if (countOf(who, c.item) < c.qty) return { met: false, hint: req.hint };
  return { met: true, hint: '' };
}

/** Whether a hazard is avoided by what the character has. */
export const hazardAvoided = (h: Hazard | undefined, ctx: EvalCtx): boolean => !!h?.avoid && h.avoid.length > 0 && h.avoid.some((c) => check(c, ctx));

export type ActionStatus = 'ready' | 'locked' | 'staged' | 'done' | 'exhausted';

export interface ActionView {
  action: ActionDef;
  status: ActionStatus;
  hint: string;
}
