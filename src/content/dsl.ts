// Small helpers so encounter content reads as data rather than boilerplate.
import type { Origin } from '../systems/character/types.js';
import type { Chance, Cond, Effect } from '../systems/scene/types.js';

// conditions
export const tag = (t: string): Cond => ({ tag: t });
export const item = (i: string): Cond => ({ item: i });
export const condition = (c: string): Cond => ({ condition: c });
export const changed = (c: string): Cond => ({ world: c });
export const trait = (t: string): Cond => ({ trait: t });
export const v = (name: string, min = 1): Cond => ({ var: name, min });
export const vmax = (name: string, max: number): Cond => ({ var: name, min: 0, max });
export const f = (name: string, min = 1): Cond => ({ flag: name, min });
export const fmax = (name: string, max: number): Cond => ({ flag: name, min: 0, max });
export const fis = (name: string, n: number): Cond => ({ flag: name, min: n, max: n });
export const no = (c: Cond): Cond => ({ not: c });
export const any = (...c: Cond[]): Cond => ({ any: c });

/** chance(0.5, [tag('quiet'), 0.2], ...) */
export const chance = (base: number, ...mods: [Cond, number][]): Chance => ({
  base,
  mods: mods.map(([when, add]) => ({ when, add })),
});

// effects
export const setV = (name: string, value: number): Effect => ({ op: 'var', name, set: value });
export const addV = (name: string, by: number): Effect => ({ op: 'var', name, add: by });
export const setF = (name: string, value = 1): Effect => ({ op: 'flag', name, set: value });
export const give = (i: string, qty = 1): Effect => ({ op: 'give', item: i, qty });
export const take = (i: string, qty = 1): Effect => ({ op: 'take', item: i, qty });
export const swap = (from: string, to: string): Effect => ({ op: 'swap', from, to });
export const hurt = (id: string, severity: 'minor' | 'serious' = 'minor'): Effect => ({ op: 'condition', id, severity });
export const cure = (id: string): Effect => ({ op: 'cure', id });
export const world = (change: string): Effect => ({ op: 'world', change });
export const gain = (id: string, origin: Origin = 'acquired'): Effect => ({ op: 'trait', id, origin });
export const codex = (id: string): Effect => ({ op: 'codex', id });
export const revealMap: Effect = { op: 'revealMap' };
