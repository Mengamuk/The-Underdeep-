// A reusable description of what an interaction needs, so every place in the world asks the same way.
import type { Cond } from '../../core/cond.js';
import type { ItemCost } from '../inventory/types.js';

/**
 * Required: every `need` must hold.            Alternative: at least one `any` must hold (when `any` is given).
 * Bonus: optional gear that changes how it goes.   Consumable: `consume` is used up.
 * Reusable: tools appear only in `need`/`any` as tags, so they are never used up.
 */
export interface Requirement {
  need?: Cond[];
  any?: Cond[];
  /** Shown, in words, when the requirement is not met. Never a number. */
  hint: string;
  /** Spent by doing it. The character must be carrying them. */
  consume?: ItemCost[];
}

/** Something that can go wrong while doing it. Chances and damage are internal. */
export interface Hazard {
  chance: number;
  damage: number;
  injury?: string;
  /** Any of these removes the hazard. */
  avoid?: Cond[];
  /** When it goes wrong the attempt is broken off: nothing is gained and no deposit is used. */
  interrupts?: boolean;
}

export interface ActionDef {
  id: string;
  label: string;
  /** One short line, shown on a long press. */
  tip: string;
  req?: Requirement;
  /** Needs the location to have reached this stage. */
  needsStage?: { id: string; atLeast: number };
  /** Moves the location on to this stage when it works. */
  setsStage?: { id: string; to: number };
  /** Only one use in the whole world. */
  once?: boolean;
  /** Finite material shared by every action that names the same deposit. Each use takes one unit. */
  deposit?: { id: string; total: number };
  yields?: ItemCost[];
  hazard?: Hazard;
  /** A persistent change to the world. */
  change?: string;
  codex?: string;
  /** If set, the action does not work (nothing is gained) but is still tried: it still costs a step. */
  fails?: boolean;
  /** Reveals the map of the region. */
  reveals?: boolean;
  /** A trait the character takes from doing it. */
  grants?: string;
  /** Doing it may disturb something that lives here: a hidden hostile site wakes and the character is ambushed. Occasional, never certain. */
  triggers?: { poi: string; chance: number };
}

export interface SiteDef {
  actions: ActionDef[];
}
