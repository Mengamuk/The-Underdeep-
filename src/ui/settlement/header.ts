// The resource header: the settlement's name and clock, the shared stores, how much work is going on,
// who lives here, and a way to the settings. Compact, one row.
import { clockOf } from '../../core/time.js';
import { button, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon } from '../components/icons.js';
import { resourceChips, summary } from './model.js';

export function renderHeader(ctx: Ctx, onSettings: () => void): HTMLElement {
  const { state, content } = ctx;
  const c = clockOf(ctx.now(), content.combat.dayCycle);
  const sum = summary(state, content);
  const clock = h('div', { class: 'st-clock', 'data-clock': '', title: c.night ? 'Night in the Underdeep' : 'Daylight above, lamplight below' }, icon(c.night ? 'moon' : 'sun'), h('span', {}, `${String(c.hours).padStart(2, '0')}:${String(c.minutes).padStart(2, '0')}`));
  const title = h('div', { class: 'st-name' }, h('strong', {}, 'The Refuge'), clock);

  const stores = h('div', { class: 'st-stores', 'aria-label': 'Shared stores' });
  const chips = resourceChips(state, content);
  if (chips.length === 0) stores.append(h('span', { class: 'st-empty', title: 'Nothing is in the shared storage.' }, 'Stores empty'));
  for (const r of chips) stores.append(h('span', { class: 'st-res', title: `${r.name}: ${r.qty} in the shared stores` }, icon(r.icon), h('b', {}, String(r.qty)), h('span', {}, r.name.split(' ').pop()!.toLowerCase())));
  if (sum.jobs) stores.append(h('span', { class: 'st-res work', title: `${sum.jobs} job${sum.jobs === 1 ? '' : 's'} under way` }, icon('gear'), h('b', {}, String(sum.jobs))));

  const pop = h('div', { class: 'st-pop', title: `${sum.population} of ${sum.capacity} places taken` }, icon('people'), h('b', {}, String(sum.population)), h('small', {}, `/${sum.capacity}`));
  const settings = button('st-gear', onSettings, icon('gear'));
  settings.setAttribute('aria-label', 'Settings: begin a new journal');
  settings.setAttribute('title', 'Settings (begin a new journal)');
  return h('header', { class: 'st-header' }, title, stores, pop, settings);
}
