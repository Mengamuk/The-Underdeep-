// What a fight left behind, and what a death means. Shown as icons: what you took, what you spent, what it cost you.
import { dismissReport } from '../../state/game.js';
import type { Band } from '../../systems/combat/types.js';
import { h, button } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon, itemIcon, type IconName } from '../components/icons.js';

const BAND: Record<Band, { icon: IconName; tone: 'win' | 'mid' | 'loss'; label: string }> = {
  rout: { icon: 'star', tone: 'win', label: 'Victory' },
  victory: { icon: 'star', tone: 'win', label: 'Victory' },
  costly_victory: { icon: 'star', tone: 'win', label: 'Costly victory' },
  stalemate: { icon: 'shield', tone: 'mid', label: 'Standoff' },
  retreat: { icon: 'back', tone: 'loss', label: 'Forced back' },
  disaster: { icon: 'skull', tone: 'loss', label: 'Disaster' },
  withdrawn: { icon: 'door', tone: 'mid', label: 'Slipped away' },
};

const stack = (ctx: Ctx, item: string, qty: number, cls: string): HTMLElement => {
  const def = ctx.content.items[item];
  return h('span', { class: `loot ${cls}`, title: def?.name ?? item }, icon(def ? itemIcon(def) : 'box'), qty > 1 ? h('b', {}, `×${qty}`) : null);
};

export function renderAftermath(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const rec = s.encounters[s.pendingReport!]!;
  const out = rec.outcome!;
  const mine = out.results[s.character.id];
  const t = BAND[out.band];
  const def = content.combats[rec.defId]!;
  const away = ctx.now() - out.resolvedAt > 2 * 60_000;
  const won = out.world.some((w) => w.change.startsWith('cleared:'));
  const row = h('div', { class: 'loot-row' });
  for (const l of mine?.loot ?? []) row.append(stack(ctx, l.item, l.qty, 'got'));
  for (const c of mine?.consumed ?? []) row.append(stack(ctx, c.item, c.qty, 'spent'));
  if (mine?.injuries.length) row.append(h('span', { class: 'loot hurt', title: 'Hurt' }, icon('drop')));
  for (const d of mine?.discoveries ?? []) row.append(h('span', { class: 'loot page', title: content.codex[d]?.title ?? d }, icon('book')));
  return h(
    'div',
    { class: `after ${t.tone}` },
    h('div', { class: 'after-medal' }, icon(t.icon)),
    h('h2', { title: def.title }, t.label),
    h('div', { class: 'after-meta' }, away ? icon('hourglass') : null, out.atNight ? icon('moon') : null, won ? icon('flag') : null),
    row.children.length ? row : null,
    button('btn onward', () => ctx.apply(dismissReport(s), true), icon('compass'), h('span', {}, 'Onward')),
  );
}

export function renderDeath(ctx: Ctx): HTMLElement {
  return h(
    'div',
    { class: 'after loss grave' },
    h('div', { class: 'after-medal' }, icon('skull')),
    h('div', { class: 'after-meta' }, icon('bag'), icon('flag')),
    button('btn onward', () => ctx.startAnew(), icon('book'), h('span', {}, 'Begin again')),
  );
}
