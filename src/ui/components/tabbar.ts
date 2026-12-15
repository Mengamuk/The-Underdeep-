import { button, h } from '../dom.js';
import { TABS, type Tab } from '../context.js';

export function renderTabBar(current: Tab, onPick: (t: Tab) => void): HTMLElement {
  return h(
    'nav',
    { class: 'tabbar', 'aria-label': 'Sections' },
    ...TABS.map((t) => {
      const b = button(t.id === current ? 'tabbtn on' : 'tabbtn', () => onPick(t.id), t.label);
      if (t.id === current) b.setAttribute('aria-current', 'page');
      return b;
    }),
  );
}
