import { count, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { discardItem, equipItem, fitRelic } from '../../state/game.js';
import { equipped, slotsUsed } from '../../systems/inventory/inventory.js';
import { itemIcon } from '../components/icons.js';
import { page, slot, small } from '../components/ui.js';

/** The pack: six places, and what can be done with the one you tap. It lives on the Character screen. */
export function renderPack(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const pack = s.character.inventory;
  const used = slotsUsed(s.character);
  const wrap = h('div', {});
  void used;

  const grid = h('div', { class: 'slots' });
  for (let i = 0; i < content.carrySlots; i++) {
    const inst = pack[i];
    const def = inst ? content.items[inst.itemId] : undefined;
    const sel = inst && view.packSelection === inst.itemId;
    grid.append(slot(inst && def ? { name: def.name, icon: itemIcon(def), qty: inst.quantity, on: !!sel } : {}, inst ? () => ctx.setView({ packSelection: sel ? null : inst.itemId, gearSelection: null }) : undefined));
  }
  const box = page(grid);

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
  }
  wrap.append(box);
  return wrap;
}
