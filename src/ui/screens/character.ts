import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { EQUIP_SLOTS, type EquipSlot } from '../../systems/inventory/types.js';
import { unequipSlot } from '../../state/game.js';
import { heading, list, page, row, small } from '../components/ui.js';

const SLOT_NAMES: Record<EquipSlot, string> = { hand: 'In hand', body: 'Worn on the body', head: 'About the head', light: 'Light', charm: 'Charm' };

export function renderCharacter(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const c = s.character;

  const traits = list();
  for (const t of c.traits) {
    if (!t.revealed) continue; // hidden traits stay hidden until the story reveals them
    const def = content.traits[t.id]!;
    const how = t.origin === 'selected' ? 'chosen' : t.origin === 'acquired' ? 'gained' : 'forced on you';
    traits.append(row(`${def.name} (${how})`, def.description));
  }

  const conditions = list();
  for (const k of c.conditions) {
    if (!k.revealed) continue;
    const def = content.conditions[k.id]!;
    conditions.append(row(def.name + (k.severity === 'serious' ? ' (deep)' : ''), def.description));
  }

  const gear = list();
  for (const slot of EQUIP_SLOTS) {
    const inst = c.equipment[slot];
    const def = inst ? content.items[inst.itemId] : undefined;
    const fitted = inst?.mods?.length ? `Fitted: ${inst.mods.map((m) => content.items[m]?.name ?? m).join(', ')}` : null;
    gear.append(row(SLOT_NAMES[slot], def ? `${def.name}. ${def.description}${fitted ? ' ' + fitted + '.' : ''}` : 'Nothing.', def ? small('Put away', () => ctx.apply(unequipSlot(s, slot, ctx.content))) : null));
  }

  return page(
    h('h2', {}, c.name),
    heading('What you are'),
    traits,
    conditions.children.length ? heading('What is wrong') : null,
    conditions.children.length ? conditions : null,
    heading('What you have on you'),
    gear,
  );
}
