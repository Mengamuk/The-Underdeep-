// Bottom navigation: five sections, always within thumb reach.
import { button, h } from '../dom.js';
import { TABS, type Tab } from '../context.js';
import { icon } from './icons.js';

/** `alerts` marks sections that want attention, such as a fight that has been decided while you were away. */
export function renderDock(current: Tab, onPick: (t: Tab) => void, alerts: Partial<Record<Tab, boolean>> = {}, locked: Partial<Record<Tab, string>> = {}): HTMLElement {
  return h(
    'nav',
    { class: 'dock', 'aria-label': 'Sections' },
    ...TABS.map((t) => {
      const b = button(`dock-btn ${t.id}${t.id === current ? ' on' : ''}`, () => { if (!locked[t.id]) onPick(t.id); }, h('span', { class: 'dock-icon' }, icon(t.icon)), h('span', { class: 'dock-label' }, t.label), alerts[t.id] ? h('span', { class: 'pip', 'aria-label': 'needs attention' }) : null);
      if (t.id === current) b.setAttribute('aria-current', 'page');
      const why = locked[t.id];
      if (why) {
        b.setAttribute('aria-disabled', 'true');
        b.setAttribute('title', why);
        b.classList.add('locked');
      }
      return b;
    }),
  );
}
