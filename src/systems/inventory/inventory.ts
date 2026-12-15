// Item handling for anything that holds items. Functions mutate the list or loadout they are given;
// callers work on a copy of the game state.
import { EQUIP_SLOTS, type EquipSlot, type ItemCost, type ItemDefs, type ItemInstance, type Loadout } from './types.js';

export const countIn = (list: ItemInstance[], itemId: string): number =>
  list.filter((i) => i.itemId === itemId).reduce((n, i) => n + i.quantity, 0);

/** Add an instance, merging plain stacks. Instances with relics fitted stay separate. */
export function addInstance(list: ItemInstance[], inst: ItemInstance): void {
  if (inst.quantity <= 0) return;
  const plain = !inst.mods || inst.mods.length === 0;
  const stack = plain ? list.find((i) => i.itemId === inst.itemId && (!i.mods || i.mods.length === 0)) : undefined;
  if (stack) stack.quantity += inst.quantity;
  else list.push({ ...inst, ...(inst.mods ? { mods: [...inst.mods] } : {}) });
}

export const addTo = (list: ItemInstance[], itemId: string, qty = 1): void => addInstance(list, { itemId, quantity: qty });

/** Remove up to `qty`, plain stacks first. Returns how many were removed. */
export function removeFrom(list: ItemInstance[], itemId: string, qty = 1): number {
  let left = qty;
  const candidates = list.filter((i) => i.itemId === itemId).sort((a, b) => (a.mods?.length ?? 0) - (b.mods?.length ?? 0));
  for (const inst of candidates) {
    if (left <= 0) break;
    const n = Math.min(left, inst.quantity);
    inst.quantity -= n;
    left -= n;
    if (inst.quantity <= 0) list.splice(list.indexOf(inst), 1);
  }
  return qty - left;
}

export const equipped = (l: Loadout): ItemInstance[] => EQUIP_SLOTS.map((s) => l.equipment[s]).filter((i): i is ItemInstance => Boolean(i));

/** Carried or equipped. */
export const countOf = (l: Loadout, itemId: string): number => countIn(l.inventory, itemId) + countIn(equipped(l), itemId);

export const give = (l: Loadout, itemId: string, qty = 1): void => addTo(l.inventory, itemId, qty);

// ---- carrying limit: the pack has a fixed number of places, one per stack. Equipped items do not use them.

export const slotsUsed = (l: Loadout): number => l.inventory.length;

export function canCarry(l: Loadout, itemId: string, limit: number): boolean {
  const hasStack = l.inventory.some((i) => i.itemId === itemId && (!i.mods || i.mods.length === 0));
  return hasStack || l.inventory.length < limit;
}

/** Add to the pack only if there is room. Returns whether it was added. */
export function tryGive(l: Loadout, itemId: string, limit: number, qty = 1): boolean {
  if (!canCarry(l, itemId, limit)) return false;
  addTo(l.inventory, itemId, qty);
  return true;
}

/** Takes from the pack first, then from what is equipped. */
export function take(l: Loadout, itemId: string, qty = 1): number {
  let removed = removeFrom(l.inventory, itemId, qty);
  for (const slot of EQUIP_SLOTS) {
    if (removed >= qty) break;
    if (l.equipment[slot]?.itemId === itemId) {
      delete l.equipment[slot];
      removed += 1;
    }
  }
  return removed;
}

/** Splits one instance off a stack so it can be modified on its own. */
function pickInstance(l: Loadout, itemId: string): ItemInstance | undefined {
  const inst = l.inventory.find((i) => i.itemId === itemId);
  if (!inst) return undefined;
  if (inst.quantity === 1) return inst;
  inst.quantity -= 1;
  const one: ItemInstance = { itemId, quantity: 1, ...(inst.mods ? { mods: [...inst.mods] } : {}) };
  l.inventory.push(one);
  return one;
}

/** Returns an error message, or null on success. A different item in the slot goes back to the pack. */
export function equip(l: Loadout, itemId: string, defs: ItemDefs): string | null {
  const slot = defs[itemId]?.slot;
  if (!slot) return 'That is not something you can wear or hold.';
  const one = pickInstance(l, itemId);
  if (!one) return 'You are not carrying that.';
  l.inventory.splice(l.inventory.indexOf(one), 1);
  const previous = l.equipment[slot];
  if (previous) addInstance(l.inventory, previous);
  l.equipment[slot] = one;
  return null;
}

export function unequip(l: Loadout, slot: EquipSlot, limit = Infinity): string | null {
  const inst = l.equipment[slot];
  if (!inst) return 'There is nothing there.';
  if (l.inventory.length >= limit && !(!inst.mods?.length && l.inventory.some((i) => i.itemId === inst.itemId && !i.mods?.length))) return 'Your pack is full.';
  delete l.equipment[slot];
  addInstance(l.inventory, inst);
  return null;
}

/** Replace an item with another, in the same place. Used when the world changes an item. */
export function swap(l: Loadout, from: string, to: string, defs: ItemDefs): boolean {
  for (const slot of EQUIP_SLOTS) {
    if (l.equipment[slot]?.itemId !== from) continue;
    if (defs[to]?.slot === slot) l.equipment[slot] = { itemId: to, quantity: 1 };
    else {
      delete l.equipment[slot];
      addTo(l.inventory, to);
    }
    return true;
  }
  if (removeFrom(l.inventory, from, 1) === 1) {
    addTo(l.inventory, to);
    return true;
  }
  return false;
}

/** Fit a relic (an item in the pack) to another item. Returns an error message, or null. */
export function attachRelic(l: Loadout, targetItemId: string, relicItemId: string, defs: ItemDefs): string | null {
  const relic = defs[relicItemId]?.relic;
  const targetDef = defs[targetItemId];
  if (!relic || !targetDef) return 'That cannot be fitted to anything.';
  if (countIn(l.inventory, relicItemId) < 1) return 'You are not carrying that relic.';
  let target = equipped(l).find((i) => i.itemId === targetItemId);
  if (!target) target = pickInstance(l, targetItemId);
  if (!target) return 'You have nothing to fit it to.';
  if ((target.mods?.length ?? 0) >= (targetDef.sockets ?? 0)) return 'There is no place left to fit it.';
  if (relic.fits && (!targetDef.slot || !relic.fits.includes(targetDef.slot))) return 'It does not belong on that.';
  removeFrom(l.inventory, relicItemId, 1);
  target.mods = [...(target.mods ?? []), relicItemId];
  return null;
}

/** Spend a list of costs from a list, all or nothing. */
export function spend(list: ItemInstance[], costs: ItemCost[]): boolean {
  if (!canAfford(list, costs)) return false;
  for (const c of costs) removeFrom(list, c.item, c.qty);
  return true;
}

export const canAfford = (list: ItemInstance[], costs: ItemCost[]): boolean => costs.every((c) => countIn(list, c.item) >= c.qty);

// ---- hidden tags -----------------------------------------------------------------------------

/** Tags one item instance contributes. Relics suppress and grant; drawbacks come along with them. */
export function itemTags(inst: ItemInstance, defs: ItemDefs, where: 'equipped' | 'carried'): string[] {
  const def = defs[inst.itemId];
  if (!def) return [];
  const mode = def.activeWhen ?? (def.slot ? 'equipped' : 'carried');
  if (mode === 'equipped' && where !== 'equipped') return [];
  const tags = new Set(def.tags);
  const relics = (inst.mods ?? []).map((m) => defs[m]?.relic).filter((r): r is NonNullable<typeof r> => Boolean(r));
  for (const r of relics) for (const t of r.suppresses ?? []) tags.delete(t);
  for (const r of relics) {
    for (const t of r.grants) tags.add(t);
    for (const t of r.drawbacks ?? []) tags.add(t);
  }
  return [...tags];
}

export function loadoutTags(l: Loadout, defs: ItemDefs): Set<string> {
  const tags = new Set<string>();
  for (const inst of equipped(l)) for (const t of itemTags(inst, defs, 'equipped')) tags.add(t);
  for (const inst of l.inventory) for (const t of itemTags(inst, defs, 'carried')) tags.add(t);
  return tags;
}
