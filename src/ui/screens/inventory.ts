import { count, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { discardItem, equipItem, fitRelic } from '../../state/game.js';
import { equipped, slotsUsed } from '../../systems/inventory/inventory.js';
import type { ItemCategory } from '../../systems/inventory/types.js';
import { faint, heading, list, page, row, small } from '../components/ui.js';

const CATEGORY_TITLES: Record<ItemCategory, string> = {
  weapon: 'Weapons',
  tool: 'Tools',
  garment: 'Clothing',
  light: 'Lights',
  consumable: 'Used up in the doing',
  material: 'Materials',
  relic: 'Relics',
  curio: 'Curiosities',
};

export function renderInventory(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const pack = s.character.inventory;
  const out = page(h('h2', {}, 'What you carry'));
  out.append(faint(`${slotsUsed(s.character)} of ${content.carrySlots} places in your pack are taken. What you wear or hold takes none.`));
  if (pack.length === 0) out.append(faint('Your pack is empty.'));
  // Things that can still take a relic.
  const sockets = [...equipped(s.character), ...pack].filter((i) => (content.items[i.itemId]?.sockets ?? 0) > (i.mods?.length ?? 0));

  for (const cat of Object.keys(CATEGORY_TITLES) as ItemCategory[]) {
    const rows = pack.filter((i) => content.items[i.itemId]?.category === cat);
    if (!rows.length) continue;
    out.append(heading(CATEGORY_TITLES[cat]));
    const ul = list();
    for (const inst of rows) {
      const def = content.items[inst.itemId]!;
      const actions = [small('Leave behind', () => ctx.apply(discardItem(s, inst.itemId)))];
      if (def.slot) actions.push(small(def.slot === 'hand' ? 'Hold' : 'Wear', () => ctx.apply(equipItem(s, inst.itemId, content))));
      if (def.relic) {
        for (const t of sockets) {
          const tdef = content.items[t.itemId];
          if (tdef && (!def.relic.fits || (tdef.slot && def.relic.fits.includes(tdef.slot)))) actions.push(small(`Fit to ${tdef.name.toLowerCase()}`, () => ctx.apply(fitRelic(s, t.itemId, inst.itemId, content))));
        }
      }
      ul.append(row(def.name + (inst.quantity > 1 ? `, ${count(inst.quantity)}` : '') + (inst.mods?.length ? ' (fitted)' : ''), def.description, ...actions));
    }
    out.append(ul);
  }
  if (s.encounter) out.append(faint('You cannot rearrange your things in the middle of something.'));
  return out;
}
