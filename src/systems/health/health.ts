// Health and injuries. Pure rules on a character; callers clone state first.
import { countOf, take } from '../inventory/inventory.js';
import type { Character } from '../character/types.js';
import type { ItemDefs, ItemInstance } from '../inventory/types.js';
import type { Health, Injury, InjuryDefs } from './types.js';

export const MAX_HEALTH = 20;

export const newHealth = (max = MAX_HEALTH): Health => ({ current: max, max });

export const isCritical = (h: Health): boolean => h.current <= Math.ceil(h.max * 0.3);
export const isDown = (h: Health): boolean => h.current <= 0;

/** Lowers health. Returns true when it reaches zero. */
export function damage(c: Character, amount: number): boolean {
  c.health.current = Math.max(0, c.health.current - Math.max(0, Math.round(amount)));
  return c.health.current <= 0;
}

export function heal(c: Character, amount: number): number {
  const before = c.health.current;
  c.health.current = Math.min(c.health.max, c.health.current + Math.max(0, Math.round(amount)));
  return c.health.current - before;
}

export const hasInjury = (c: Character, id: string): boolean => c.injuries.some((i) => i.id === id);

/** Suffers an injury. A second of the same kind is not stacked; it restarts the clock instead. */
export function addInjury(c: Character, defs: InjuryDefs, id: string): 'added' | 'again' | 'unknown' {
  if (!defs[id]) return 'unknown';
  const have = c.injuries.find((i) => i.id === id);
  if (have) {
    have.age = 0;
    have.stabilized = false;
    return 'again';
  }
  c.injuries.push({ id, age: 0, stabilized: false, recovering: null });
  return 'added';
}

export interface StepReport {
  notes: string[];
  died: boolean;
}

/**
 * Time passes while you are out: one step is a move, a search, an interaction or a round of a fight.
 * Untreated bleeding costs health; untreated infections get worse. Injuries under Refuge care do neither.
 */
export function stepInjuries(c: Character, defs: InjuryDefs): StepReport {
  const notes: string[] = [];
  let died = false;
  for (const inj of [...c.injuries]) {
    const def = defs[inj.id];
    if (!def || inj.stabilized || inj.recovering !== null) continue;
    inj.age += 1;
    if (def.bleed) {
      if (damage(c, def.bleed)) died = true;
      notes.push(`${def.name} drains you.`);
    }
    if (def.worsensInto && def.worsensAfter !== undefined && inj.age >= def.worsensAfter && defs[def.worsensInto]) {
      c.injuries = c.injuries.filter((x) => x !== inj);
      addInjury(c, defs, def.worsensInto);
      notes.push(`${def.name} has turned into ${defs[def.worsensInto]!.name.toLowerCase()}.`);
    }
  }
  return { notes, died };
}

/** Whether something in the pack could be used to treat this injury in the field. */
export function fieldSupply(c: Character, defs: InjuryDefs, items: ItemDefs, injuryId: string): string | null {
  const need = defs[injuryId]?.field?.tag;
  if (!need) return null;
  for (const inst of c.inventory) if (items[inst.itemId]?.tags.includes(need) && countOf(c, inst.itemId) > 0) return inst.itemId;
  return null;
}

/** Field treatment stops an injury getting worse using supplies from the pack. */
export function fieldTreat(c: Character, defs: InjuryDefs, items: ItemDefs, injuryId: string): { ok: true; text: string } | { ok: false; error: string } {
  const inj = c.injuries.find((i) => i.id === injuryId);
  const def = defs[injuryId];
  if (!inj || !def) return { ok: false, error: 'You are not suffering from that.' };
  if (!def.field) return { ok: false, error: 'Nothing you can do out here will help; it needs proper care at the Refuge.' };
  if (inj.stabilized || inj.recovering !== null) return { ok: false, error: 'It has already been seen to.' };
  const supply = fieldSupply(c, defs, items, injuryId);
  if (!supply) return { ok: false, error: 'You have nothing to treat it with.' };
  take(c, supply, 1);
  inj.stabilized = true;
  return { ok: true, text: def.field.text };
}

/** What the Refuge would spend to treat this injury, and whether the stores cover it. */
/** What a treatment costs. Minor injuries are looked after for free, from the first day. */
export const refugeCost = (def: InjuryDefs[string]): { item: string; qty: number }[] => (def.tier === 'minor' ? [] : def.refuge.cost);

export function refugeCan(stores: ItemInstance[], defs: InjuryDefs, injuryId: string): boolean {
  const def = defs[injuryId];
  if (!def) return false;
  return refugeCost(def).every((c) => (stores.find((s) => s.itemId === c.item)?.quantity ?? 0) >= c.qty);
}

/** Proper care at the Refuge: supplies from the shared stores, then time. */
export function refugeTreat(c: Character, stores: ItemInstance[], defs: InjuryDefs, injuryId: string, spend: (cost: { item: string; qty: number }[]) => boolean, faster = false): { ok: true; text: string } | { ok: false; error: string } {
  const inj = c.injuries.find((i) => i.id === injuryId);
  const def = defs[injuryId];
  if (!inj || !def) return { ok: false, error: 'You are not suffering from that.' };
  if (inj.recovering !== null) return { ok: false, error: 'You are already being cared for.' };
  if (def.tier === 'grave' && !faster) return { ok: false, error: 'That needs an infirmary.' };
  if (!refugeCan(stores, defs, injuryId)) return { ok: false, error: 'The stores cannot cover that treatment yet.' };
  if (!spend(refugeCost(def))) return { ok: false, error: 'The stores cannot cover that treatment yet.' };
  inj.recovering = faster ? Math.max(1, Math.ceil(def.refuge.ticks / 2)) : def.refuge.ticks;
  inj.stabilized = true;
  return { ok: true, text: def.refuge.text };
}

/**
 * Rest at the Refuge. Injuries under care mend one tick at a time; a body that is not bleeding regains health.
 * Returns the injuries that have healed.
 */
export function recover(c: Character, defs: InjuryDefs, ticks: number, infirmary = false): string[] {
  const healed: string[] = [];
  for (const inj of [...c.injuries]) {
    if (inj.recovering === null) continue;
    inj.recovering = Math.max(0, inj.recovering - ticks);
    if (inj.recovering === 0) {
      c.injuries = c.injuries.filter((x) => x !== inj);
      healed.push(inj.id);
    }
  }
  const bleeding = c.injuries.some((i) => (defs[i.id]?.bleed ?? 0) > 0 && !i.stabilized);
  if (!bleeding) heal(c, ticks * 2 * (infirmary ? 2 : 1)); // a proper bed doubles what rest restores
  void defs;
  return healed;
}

export const injuryOf = (inj: Injury, defs: InjuryDefs) => defs[inj.id];
