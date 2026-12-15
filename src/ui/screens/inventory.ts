import { count, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { discardItem, equipItem, fitRelic } from '../../state/game.js';
import { equipped, slotsUsed } from '../../systems/inventory/inventory.js';
import { itemIcon } from '../components/icons.js';
import { faint, heading, hero, page, slot, small } from '../components/ui.js';

export function renderInventory(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const pack = s.character.inventory;
  const used = slotsUsed(s.character);
  const wrap = h('div', {});
  wrap.append(hero('bag', 'Your pack', `${used} of ${content.carrySlots} places taken. What you wear or hold takes none.`));

  const grid = h('div', { class: 'slots' });
  for (let i = 0; i < content.carrySlots; i++) {
    const inst = pack[i];
    const def = inst ? content.items[inst.itemId] : undefined;
    const sel = inst && view.packSelection === inst.itemId;
    grid.append(slot(inst && def ? { name: def.name, icon: itemIcon(def), qty: inst.quantity, on: !!sel } : {}, inst ? () => ctx.setView({ packSelection: sel ? null : inst.itemId }) : undefined));
  }
  const box = page(heading('Carried'), grid);

  // Things that can still take a relic.
  const sockets = [...equipped(s.character), ...pack].filter((i) => (content.items[i.itemId]?.sockets ?? 0) > (i.mods?.length ?? 0));
  const inst = pack.find((i) => i.itemId === view.packSelection);
  const def = inst ? content.items[inst.itemId] : undefined;
  if (inst && def) {
    const actions = h('div', { class: 'acts' });
    actions.append(small('Leave behind', () => { ctx.view.packSelection = null; ctx.apply(discardItem(s, inst.itemId)); }, 'warn'));
    if (def.slot) actions.append(small(def.slot === 'hand' ? 'Hold' : 'Wear', () => ctx.apply(equipItem(s, inst.itemId, content))));
    if (def.relic) {
      for (const t of sockets) {
        const tdef = content.items[t.itemId];
        if (tdef && (!def.relic.fits || (tdef.slot && def.relic.fits.includes(tdef.slot)))) actions.append(small(`Fit to ${tdef.name.toLowerCase()}`, () => ctx.apply(fitRelic(s, t.itemId, inst.itemId, content))));
      }
    }
    box.append(h('div', { class: 'detail' }, h('h4', {}, def.name + (inst.quantity > 1 ? `, ${count(inst.quantity)}` : '') + (inst.mods?.length ? ' (fitted)' : '')), h('p', { class: 'desc' }, def.description), actions));
  } else box.append(faint(pack.length ? 'Tap something to look at it.' : 'Your pack is empty.'));
  if (s.encounter || s.engagement) box.append(faint('You cannot rearrange your things in the middle of something.'));
  wrap.append(box);
  return wrap;
}
