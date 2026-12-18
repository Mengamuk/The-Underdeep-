import { svg, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { EQUIP_SLOTS, type EquipSlot } from '../../systems/inventory/types.js';
import { unequipSlot } from '../../state/game.js';
import { fieldTreatInjury } from '../../state/expedition.js';
import { fieldNeed, injuryState } from '../components/vitals.js';
import { icon, itemIcon, type IconName } from '../components/icons.js';
import { page, slot, small } from '../components/ui.js';

const SLOT_TAGS: Record<EquipSlot, string> = { hand: 'Hand', body: 'Body', head: 'Head', light: 'Light', charm: 'Charm' };

/** A hooded figure with a lamp, drawn rather than pictured: there is no portrait art yet. */
function portrait(): HTMLElement {
  const art = svg('svg', { viewBox: '0 0 96 120', 'aria-hidden': 'true' });
  art.append(
    svg('circle', { cx: '66', cy: '78', r: '16', fill: 'rgba(255,178,62,.35)' }),
    svg('path', { d: 'M18 120c0-26 12-40 30-40s30 14 30 40z', fill: '#3b2f22' }),
    svg('path', { d: 'M30 52c0-14 8-24 18-24s18 10 18 24c0 8-8 14-18 14s-18-6-18-14z', fill: '#4a3a29' }),
    svg('circle', { cx: '48', cy: '54', r: '9', fill: '#d9b98a' }),
    svg('path', { d: 'M62 74h8v12h-8z', fill: '#c79a45' }),
    svg('circle', { cx: '66', cy: '90', r: '5', fill: '#ffb23e' }),
  );
  return h('div', { class: 'portrait' }, art as unknown as Node);
}

export function renderCharacter(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const c = s.character;
  const wrap = h('div', { class: 'char' });
  const hp = c.health;
  const hearts = h('div', { class: `hearts big${hp.current <= hp.max * 0.35 ? ' crit' : ''}`, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(hp.max), 'aria-valuenow': String(hp.current), 'aria-label': 'Health' });
  for (let i = 0; i < Math.ceil(hp.max / 2); i++) hearts.append(h('i', { class: i < Math.ceil(hp.current / 2) ? 'on' : '' }));

  // The paper doll: you in the middle, what you wear and hold around you.
  const slots = h('div', { class: 'doll' });
  for (const sl of EQUIP_SLOTS) {
    const inst = c.equipment[sl];
    const def = inst ? content.items[inst.itemId] : undefined;
    const el = slot({ tag: SLOT_TAGS[sl], ...(def ? { name: def.name, icon: itemIcon(def) as IconName } : {}), on: view.gearSelection === sl }, def ? () => ctx.setView({ gearSelection: view.gearSelection === sl ? null : sl }) : undefined);
    el.classList.add(`s-${sl}`);
    slots.append(el);
  }
  slots.append(h('div', { class: 'doll-fig' }, portrait()));
  wrap.append(page(slots, hearts));

  // Injuries, conditions and traits as marks you can tap.
  const marks = h('div', { class: 'marks' });
  const mark = (key: string, ic: IconName, label: string, tone: string): void => {
    const b = h('button', { class: `mk ${tone}${view.gearSelection === key ? ' on' : ''}`, title: label, 'aria-label': label }, icon(ic));
    b.addEventListener('click', () => ctx.setView({ gearSelection: view.gearSelection === key ? null : key }));
    marks.append(b);
  };
  for (const inj of c.injuries) mark(`inj:${inj.id}`, content.injuries[inj.id]?.bleed ? 'drop' : 'cross', content.injuries[inj.id]?.name ?? inj.id, inj.stabilized || inj.recovering !== null ? 'cool' : 'bad');
  for (const k of c.conditions) if (k.revealed) mark(`cond:${k.id}`, 'alert', content.conditions[k.id]?.name ?? k.id, 'bad');
  for (const t of c.traits) if (t.revealed) mark(`trait:${t.id}`, 'trait', content.traits[t.id]?.name ?? t.id, 'good');
  if (marks.children.length) wrap.append(page(marks));

  // Detail for whatever is tapped. Short, and only on request.
  const sel = view.gearSelection;
  if (sel) {
    const box = h('div', { class: 'detail' });
    if (sel.startsWith('inj:')) {
      const inj = c.injuries.find((i) => i.id === sel.slice(4));
      const def = inj ? content.injuries[inj.id] : undefined;
      if (inj && def) {
        const need = fieldNeed(s, content, inj.id);
        const treatable = !inj.stabilized && inj.recovering === null && need !== null;
        box.append(h('h4', {}, def.name), h('p', { class: 'desc' }, injuryState(inj, content)));
        if (treatable) box.append(small('Bind it', () => ctx.apply(fieldTreatInjury(s, inj.id, content)), need.ok ? '' : 'off'));
      }
    } else if (sel.startsWith('trait:')) {
      const def = content.traits[sel.slice(6)];
      if (def) box.append(h('h4', {}, def.name), h('p', { class: 'desc' }, def.description));
    } else if (sel.startsWith('cond:')) {
      const def = content.conditions[sel.slice(5)];
      if (def) box.append(h('h4', {}, def.name), h('p', { class: 'desc' }, def.description));
    } else {
      const inst = c.equipment[sel as EquipSlot];
      const def = inst ? content.items[inst.itemId] : undefined;
      if (inst && def) box.append(h('h4', {}, def.name), h('p', { class: 'desc' }, def.description), small('Put away', () => { ctx.view.gearSelection = null; ctx.apply(unequipSlot(s, sel as EquipSlot, content)); }));
    }
    if (box.children.length) wrap.append(page(box));
  }
  return wrap;
}
