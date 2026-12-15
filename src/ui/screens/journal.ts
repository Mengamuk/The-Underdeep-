import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import type { CodexCategory } from '../../systems/codex/types.js';
import { entriesByCategory } from '../../systems/codex/codex.js';
import { heading, page } from '../components/ui.js';

const CATEGORY_TITLES: Record<CodexCategory, string> = {
  creature: 'Creatures',
  phenomenon: 'Strange places and things',
  technology: 'Old machinery',
  place: 'Places',
  trait: 'About myself',
  condition: 'Hurts and healing',
};

export function renderJournal(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const out = page(h('h2', {}, 'Field notes'));
  if (s.codex.length === 0) out.append(h('p', { class: 'faint' }, 'The pages are blank. They will not stay that way.'));
  const groups = entriesByCategory(s.codex, content.codex);
  for (const cat of Object.keys(CATEGORY_TITLES) as CodexCategory[]) {
    const ids = groups.get(cat);
    if (!ids?.length) continue;
    out.append(heading(CATEGORY_TITLES[cat]));
    for (const id of ids) {
      const e = content.codex[id]!;
      out.append(h('div', { class: 'note-entry' }, h('strong', {}, e.title), h('p', { class: 'prose' }, e.note)));
    }
  }
  return out;
}
