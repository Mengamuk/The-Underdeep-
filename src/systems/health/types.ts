import type { ItemCost } from '../inventory/types.js';

/** What a character's body can go through. Health is the immediate state; injuries are specific, lasting consequences. */
export interface Health {
  current: number;
  max: number;
}

/** How much care it takes. Minor: the Refuge looks after it for free. Serious: needs supplies. Grave: needs an infirmary as well. */
export type CareTier = 'minor' | 'serious' | 'grave';

export interface InjuryDef {
  id: string;
  tier: CareTier;
  name: string;
  description: string;
  /** The line recorded in the field notes the first time it is suffered. */
  note: string;
  /** Hidden capabilities it takes away or adds, read by combat and by interaction requirements. */
  tags: string[];
  /** Health lost each step while it is not stabilised. */
  bleed?: number;
  /** Steps untreated before it turns into something worse. */
  worsensAfter?: number;
  worsensInto?: string;
  /** Field treatment: an item with this tag is used up, and the injury stops getting worse. It does not heal it. */
  field?: { tag: string; text: string };
  /** Proper recovery at the Refuge: supplies spent, and time (Refuge ticks). */
  refuge: { cost: ItemCost[]; ticks: number; text: string };
}

export interface Injury {
  id: string;
  /** Steps since it was suffered, counted while untreated. */
  age: number;
  /** Field-treated: no longer bleeding or worsening, but not healed. */
  stabilized: boolean;
  /** Ticks of Refuge care left, once treatment has begun. */
  recovering: number | null;
}

export type InjuryDefs = Record<string, InjuryDef>;
