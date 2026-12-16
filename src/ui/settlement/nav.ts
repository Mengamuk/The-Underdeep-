// The settlement's own navigation: seven destinations in one compact strip. "Map" leaves for the outside world.
import { button, h } from '../dom.js';
import { icon } from '../components/icons.js';
import { NAV, type SettlementView } from './model.js';

export function renderNav(current: SettlementView, alerts: Partial<Record<SettlementView, boolean>>, onPick: (id: SettlementView | 'map') => void): HTMLElement {
  return h(
    'nav',
    { class: 'st-nav', 'aria-label': 'Settlement' },
    ...NAV.map((n) => {
      const b = button(`st-nav-btn${n.id === current ? ' on' : ''}`, () => onPick(n.id), h('span', { class: 'st-nav-icon' }, icon(n.icon)), h('span', { class: 'st-nav-label' }, n.label), n.id !== 'map' && alerts[n.id] ? h('span', { class: 'pip', 'aria-label': 'needs attention' }) : null);
      b.setAttribute('title', n.title);
      if (n.id === current) b.setAttribute('aria-current', 'page');
      return b;
    }),
  );
}
