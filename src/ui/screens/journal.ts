import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import type { CodexCategory } from '../../systems/codex/types.js';
import { entriesByCategory } from '../../systems/codex/codex.js';
import { hero, paper, segmented } from '../components/ui.js';

const CATEGORY_TITLES: Record<CodexCategory, string> = {
  creature: 'Creatures',
  phenomenon: 'Strange things',
  technology: 'Old machinery',
  place: 'Places',
  trait: 'About myself',
  condition: 'Hurts and healing',
};

export function renderJournal(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const wrap = h('div', {});
  wrap.append(hero('book', 'Field notes', s.codex.length ? `${s.codex.length} ${s.codex.length === 1 ? 'entry' : 'entries'}, written as you learn` : 'The pages are blank'));
  if (s.codex.length === 0) {
    wrap.append(paper(h('p', { class: 'prose' }, 'The pages are blank. They will not stay that way.')));
    return wrap;
  }
  const groups = entriesByCategory(s.codex, content.codex);
  const cats = (Object.keys(CATEGORY_TITLES) as CodexCategory[]).filter((c) => groups.get(c)?.length);
  const current = view.journalCategory === 'all' || cats.includes(view.journalCategory) ? view.journalCategory : 'all';
  wrap.append(
    segmented<CodexCategory | 'all'>(
      [{ id: 'all', label: 'All' }, ...cats.map((c) => ({ id: c, label: CATEGORY_TITLES[c], count: groups.get(c)!.length }))],
      current,
      (id) => ctx.setView({ journalCategory: id }),
    ),
  );
  for (const cat of cats) {
    if (current !== 'all' && current !== cat) continue;
    const page = paper(h('span', { class: 'ribbon' }, CATEGORY_TITLES[cat]));
    for (const id of groups.get(cat)!) {
      const e = content.codex[id]!;
      page.append(h('div', { class: 'note-entry' }, h('strong', {}, e.title), h('p', { class: 'prose' }, e.note)));
    }
    wrap.append(page);
  }
  return wrap;
}
