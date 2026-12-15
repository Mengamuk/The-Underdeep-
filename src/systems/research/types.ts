import type { ItemCost } from '../inventory/types.js';

export interface ResearchDef {
  id: string;
  name: string;
  description: string;
  requires: string[];
  cost: ItemCost[];
  /** Clock ticks. */
  duration: number;
  /** A facility category that must exist in a built room. */
  facility?: string;
}

export interface RecipeDef {
  id: string;
  name: string;
  description: string;
  inputs: ItemCost[];
  outputs: ItemCost[];
  /** A facility id that must exist in a built room. */
  facility: string | null;
  requiresResearch?: string;
  duration: number;
}
