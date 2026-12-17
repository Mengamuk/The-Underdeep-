import type { Cond } from '../../core/cond.js';
import type { Health, Injury, InjuryDefs } from '../health/types.js';
import type { ItemDefs, Loadout } from '../inventory/types.js';

export type Origin = 'selected' | 'acquired' | 'imposed';
export type Severity = 'minor' | 'serious';

export interface TraitDef {
  id: string;
  name: string;
  /** What the character feels or believes about it. Never lists mechanical effects. */
  description: string;
  /** Field-note text recorded in the codex the first time the trait is known. */
  note: string;
  /** Hidden capabilities. Rules respond to tags, never to trait ids directly where avoidable. */
  tags: string[];
  /** Fades away after this many further encounters. */
  fadesAfter?: number;
  /** Imposed traits can stay unknown until these conditions hold. */
  revealWhen?: Cond[];
  /** When the character also has `with`, both are replaced by `into`. */
  evolves?: { with: string; into: string; text: string }[];
}

/** Injuries and temporary states. They are state, not identity: they heal. */
export interface ConditionDef {
  id: string;
  name: string;
  description: string;
  note: string;
  tags: string[];
  /** Heals by itself after this many further encounters. */
  fadesAfter?: number;
  revealWhen?: Cond[];
}

export interface TraitInstance {
  id: string;
  origin: Origin;
  /** Whether the player knows about it. Hidden traits still have their effects. */
  revealed: boolean;
  /** Encounters begun since it was acquired. */
  age: number;
}

export interface ConditionInstance {
  id: string;
  severity: Severity;
  revealed: boolean;
  age: number;
}

export interface Character extends Loadout {
  id: string;
  name: string;
  traits: TraitInstance[];
  conditions: ConditionInstance[];
  health: Health;
  injuries: Injury[];
}

export interface CharacterDefs {
  traits: Record<string, TraitDef>;
  conditions: Record<string, ConditionDef>;
  injuries: InjuryDefs;
  items: ItemDefs;
}
