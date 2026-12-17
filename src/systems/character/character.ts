// The character: identity, traits, conditions, and the hidden tags that come from all of it.
// There are no numeric attributes. What a character can do is a question of tags.
import { newHealth } from '../health/health.js';
import { loadoutTags } from '../inventory/inventory.js';
import type { Character, CharacterDefs, Origin, Severity } from './types.js';

export function createCharacter(id: string, name: string): Character {
  return { id, name, traits: [], conditions: [], health: newHealth(), injuries: [], equipment: {}, inventory: [] };
}

/** The union of tags from traits, conditions, equipment (and relics fitted to it) and carried tools. */
export function characterTags(c: Character, defs: CharacterDefs): Set<string> {
  const tags = loadoutTags(c, defs.items);
  for (const t of c.traits) for (const tag of defs.traits[t.id]?.tags ?? []) tags.add(tag);
  for (const k of c.conditions) for (const tag of defs.conditions[k.id]?.tags ?? []) tags.add(tag);
  for (const i of c.injuries) for (const tag of defs.injuries[i.id]?.tags ?? []) tags.add(tag);
  return tags;
}

export const hasTrait = (c: Character, id: string): boolean => c.traits.some((t) => t.id === id);
export const hasCondition = (c: Character, id: string): boolean => c.conditions.some((k) => k.id === id);

// ---- traits ----------------------------------------------------------------------------------

export type AddResult = 'added' | 'exists' | 'unknown';

export function addTrait(c: Character, defs: CharacterDefs, id: string, origin: Origin): { result: AddResult; revealed: boolean } {
  const def = defs.traits[id];
  if (!def) return { result: 'unknown', revealed: false };
  if (hasTrait(c, id)) return { result: 'exists', revealed: false };
  const revealed = !(def.revealWhen && def.revealWhen.length > 0);
  c.traits.push({ id, origin, revealed, age: 0 });
  return { result: 'added', revealed };
}

export function revealTrait(c: Character, id: string): boolean {
  const t = c.traits.find((x) => x.id === id);
  if (!t || t.revealed) return false;
  t.revealed = true;
  return true;
}

export function removeTrait(c: Character, id: string): void {
  c.traits = c.traits.filter((t) => t.id !== id);
}

/** Two traits that interact turn into a third. Returns what should change, or null. */
export function findEvolution(c: Character, defs: CharacterDefs): { a: string; b: string; into: string; text: string } | null {
  for (const t of c.traits) {
    for (const e of defs.traits[t.id]?.evolves ?? []) {
      if (hasTrait(c, e.with)) return { a: t.id, b: e.with, into: e.into, text: e.text };
    }
  }
  return null;
}

// ---- conditions ------------------------------------------------------------------------------

export type ConditionResult = 'added' | 'worsened' | 'exists' | 'unknown';

export function addCondition(c: Character, defs: CharacterDefs, id: string, severity: Severity = 'minor'): { result: ConditionResult; revealed: boolean } {
  const def = defs.conditions[id];
  if (!def) return { result: 'unknown', revealed: false };
  const existing = c.conditions.find((k) => k.id === id);
  if (existing) {
    if (severity === 'serious' && existing.severity === 'minor') {
      existing.severity = 'serious';
      existing.age = 0;
      return { result: 'worsened', revealed: false };
    }
    return { result: 'exists', revealed: false };
  }
  const revealed = !(def.revealWhen && def.revealWhen.length > 0);
  c.conditions.push({ id, severity, revealed, age: 0 });
  return { result: 'added', revealed };
}

export function revealCondition(c: Character, id: string): boolean {
  const k = c.conditions.find((x) => x.id === id);
  if (!k || k.revealed) return false;
  k.revealed = true;
  return true;
}

export function removeCondition(c: Character, id: string): boolean {
  const before = c.conditions.length;
  c.conditions = c.conditions.filter((k) => k.id !== id);
  return c.conditions.length < before;
}

/** Called as each encounter begins. Things that are meant to fade do so. */
export function ageCharacter(c: Character, defs: CharacterDefs): { traits: string[]; conditions: string[] } {
  const faded = { traits: [] as string[], conditions: [] as string[] };
  for (const t of c.traits) t.age += 1;
  for (const k of c.conditions) k.age += 1;
  c.traits = c.traits.filter((t) => {
    const limit = defs.traits[t.id]?.fadesAfter;
    if (limit !== undefined && t.age >= limit) {
      faded.traits.push(t.id);
      return false;
    }
    return true;
  });
  c.conditions = c.conditions.filter((k) => {
    const limit = defs.conditions[k.id]?.fadesAfter;
    // A serious injury lasts one stretch longer than a minor one.
    if (limit !== undefined && k.age >= limit + (k.severity === 'serious' ? limit : 0)) {
      faded.conditions.push(k.id);
      return false;
    }
    return true;
  });
  return faded;
}
