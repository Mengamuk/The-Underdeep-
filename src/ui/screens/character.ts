import { svg, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { EQUIP_SLOTS, type EquipSlot } from '../../systems/inventory/types.js';
import { unequipSlot } from '../../state/game.js';
import { fieldTreatInjury } from '../../state/expedition.js';
import { fieldNeed, healthBar, injuryState } from '../components/vitals.js';
import { icon, itemIcon, type IconName } from '../components/icons.js';
import { badge, faint, heading, hero, page, slot, small } from '../components/ui.js';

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
  const wrap = h('div', {});

  const hurt = c.conditions.filter((k) => k.revealed);
  const wounded = c.injuries.length > 0;
  const unwell = wounded || hurt.length > 0 || c.health.current < c.health.max;
  wrap.append(hero('person', 'Character', 'Who you are, and what you have on you'));
  wrap.append(
    page(
      h('div', { class: 'sheetrow' }, portrait(), h('div', {}, h('h2', {}, c.name), h('span', { class: `status${unwell ? ' hurt' : ''}` }, icon(unwell ? 'alert' : 'check'), unwell ? 'Hurt' : 'Steady'), faint(unwell ? 'Something is wrong, and it will not mend on its own quickly.' : 'A reliable pair of hands, always looking for what others miss.'))),
    ),
  );

  // Health and injuries.
  const body = page(heading('Your body'), healthBar(c));
  for (const inj of c.injuries) {
    const def = content.injuries[inj.id]!;
    const need = fieldNeed(s, content, inj.id);
    const treatable = !inj.stabilized && inj.recovering === null && need !== null;
    const act = treatable ? small('Treat', () => ctx.apply(fieldTreatInjury(s, inj.id, content)), need.ok ? '' : 'off') : null;
    if (act) act.setAttribute('title', need!.text);
    body.append(h('div', { class: 'injury', title: def.description }, icon('alert'), h('div', { class: 'grow' }, h('strong', {}, def.name), h('div', { class: 'desc' }, `${def.description}${need && !inj.stabilized && inj.recovering === null ? ` ${need.text}` : ''}`)), badge(injuryState(inj, content), inj.recovering !== null ? 'good' : inj.stabilized ? 'cool' : 'wait'), act));
  }
  body.append(faint(wounded ? 'Binding a wound out here only stops it getting worse. Proper care means going home.' : 'No injuries. Health returns with rest at the Refuge.'));
  wrap.append(body);

  // Traits and what is wrong: only what has been revealed.
  const traits = h('div', { class: 'chips-wrap' });
  for (const t of c.traits) {
    if (!t.revealed) continue; // hidden traits stay hidden until the story reveals them
    const def = content.traits[t.id]!;
    const how = t.origin === 'selected' ? 'chosen' : t.origin === 'acquired' ? 'gained' : 'forced';
    const d = h('details', { class: 'trait' }, h('summary', {}, icon('star'), def.name, h('small', {}, how)), h('p', { class: 'desc' }, def.description));
    traits.append(d);
  }
  wrap.append(page(heading('What you are'), traits.children.length ? traits : faint('Nothing you could put a name to yet.')));
  if (hurt.length) {
    const ul = h('div', { class: 'chips-wrap' });
    for (const k of hurt) {
      const def = content.conditions[k.id]!;
      ul.append(h('details', { class: 'trait hurt' }, h('summary', {}, icon('alert'), def.name + (k.severity === 'serious' ? ' (deep)' : '')), h('p', { class: 'desc' }, def.description)));
    }
    wrap.append(page(heading('What is wrong'), ul));
  }

  // Worn and held.
  const slots = h('div', { class: 'slots five' });
  for (const sl of EQUIP_SLOTS) {
    const inst = c.equipment[sl];
    const def = inst ? content.items[inst.itemId] : undefined;
    slots.append(slot({ tag: SLOT_TAGS[sl], ...(def ? { name: def.name, icon: itemIcon(def) as IconName } : {}), on: view.gearSelection === sl }, def ? () => ctx.setView({ gearSelection: view.gearSelection === sl ? null : sl }) : undefined));
  }
  const gear = page(heading('What you have on you'), slots);
  const pick = view.gearSelection as EquipSlot | null;
  const inst = pick ? c.equipment[pick] : undefined;
  const def = inst ? content.items[inst.itemId] : undefined;
  if (pick && inst && def) {
    const fitted = inst.mods?.length ? `Fitted: ${inst.mods.map((m) => content.items[m]?.name ?? m).join(', ')}.` : '';
    gear.append(h('div', { class: 'detail' }, h('h4', {}, def.name), h('p', { class: 'desc' }, `${def.description} ${fitted}`.trim()), h('div', { class: 'acts' }, small('Put away', () => { ctx.view.gearSelection = null; ctx.apply(unequipSlot(s, pick, content)); }))));
  } else gear.append(faint('Tap something you are wearing or holding to look at it.'));
  wrap.append(gear);
  return wrap;
}
