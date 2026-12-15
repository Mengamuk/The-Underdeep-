import { h } from '../dom.js';
import type { Content } from '../../state/types.js';
import { choice, page, prose } from '../components/ui.js';

export function renderStart(content: Content, knownEntries: number, begin: (traitId: string) => void): HTMLElement {
  const wrap = h('div', {});
  wrap.append(
    page(
      prose('Below the last lantern the world keeps going. Nobody maps it. Nobody comes back and agrees about it. You have a lamp, a coil of rope, a short list of things you do not know, and a blank journal.'),
      knownEntries ? h('p', { class: 'faint' }, 'Your earlier field notes are still in the back of the journal.') : null,
      h('h2', { class: 'ask' }, 'What are you, when you set out?'),
    ),
  );
  for (const id of content.startingTraits) {
    const t = content.traits[id]!;
    wrap.append(choice(t.name, t.description, () => begin(id)));
  }
  return wrap;
}
