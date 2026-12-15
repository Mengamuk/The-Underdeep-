import { h } from '../dom.js';
import type { Content } from '../../state/types.js';
import { icon, type IconName } from '../components/icons.js';
import { choice, paper, prose } from '../components/ui.js';

const TRAIT_ICON: Record<string, IconName> = { soft_footed: 'person', tinkerer: 'wrench', keen_eyed: 'lamp' };

export function renderStart(content: Content, knownEntries: number, begin: (traitId: string) => void): HTMLElement {
  const wrap = h('div', {});
  wrap.append(
    h('div', { class: 'crest' }, h('div', { class: 'medal' }, icon('gear')), h('h1', {}, 'Underdeep'), h('p', {}, 'A field journal from below the last lantern')),
    paper(
      prose('Below the last lantern the world keeps going. Nobody maps it. Nobody comes back and agrees about it. You have a lamp, a coil of rope, a short list of things you do not know, and a blank journal.'),
      knownEntries ? h('p', { class: 'faint' }, 'Your earlier field notes are still in the back of the journal.') : null,
      h('h2', { class: 'ask' }, 'What are you, when you set out?'),
    ),
  );
  for (const id of content.startingTraits) {
    const t = content.traits[id]!;
    wrap.append(choice(t.name, t.description, () => begin(id), { icon: TRAIT_ICON[id] ?? 'star' }));
  }
  return wrap;
}
