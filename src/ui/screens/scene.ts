// A text encounter in progress. This screen belongs to the World section, and is written on parchment.
import { button, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { availableOptions, choose, leaveEncounter, situation } from '../../systems/scene/scene.js';
import { icon } from '../components/icons.js';
import { choice, eyebrow, hero, paper } from '../components/ui.js';

export function renderScene(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const enc = s.encounter!;
  const def = content.encounters[enc.defId]!;
  const wrap = h('div', {});
  wrap.append(hero('compass', def.title, 'A scene in your journal'));
  const log = paper(eyebrow(def.title));
  // Mark where the newest writing begins, so the page can scroll to it.
  let newStart = enc.log.length - 1;
  while (newStart > 0 && enc.log[newStart]!.kind !== 'you') newStart--;
  if (enc.log.length <= 2 || enc.log[newStart]!.kind !== 'you') newStart = Math.max(0, enc.log.length - 1);
  enc.log.forEach((e, i) => {
    const cls = e.kind === 'you' ? 'entry you' : e.kind === 'scene' ? 'entry prose' : 'entry prose result';
    const el = h('p', { class: i < newStart ? `${cls} old` : cls }, e.text);
    if (i === newStart) el.setAttribute('data-new', '');
    log.append(el);
  });
  if (!enc.ended) for (const line of situation(s, content)) log.append(h('p', { class: 'entry state' }, line));
  wrap.append(log);

  if (enc.ended) {
    const r = enc.report;
    const itemName = (id: string) => content.items[id]?.name ?? id;
    wrap.append(
      h(
        'section',
        { class: 'panel paper close' },
        r.codex.length ? h('p', { class: 'gain' }, 'Written in your journal: ' + r.codex.map((id) => content.codex[id]?.title ?? id).join(', ') + '.') : null,
        r.items.length ? h('p', { class: 'gain' }, 'You now carry: ' + r.items.map(itemName).join(', ') + '.') : null,
        r.traits.length ? h('p', { class: 'gain' }, 'Something has changed in you: ' + r.traits.map((id) => content.traits[id]?.name ?? id).join(', ') + '.') : null,
        r.left?.length ? h('p', { class: 'gain' }, 'No room to carry: ' + r.left.map(itemName).join(', ') + '.') : null,
        r.conditions.length ? h('p', { class: 'gain' }, 'You came away hurt: ' + r.conditions.map((id) => content.conditions[id]?.name ?? id).join(', ') + '.') : null,
        button('btn', () => ctx.commit(leaveEncounter(s)), icon('check'), h('span', {}, 'Close the journal and move on')),
      ),
    );
  } else {
    const list = h('div', { class: 'options' });
    for (const o of availableOptions(s, content)) list.append(choice(o.label, null, () => ctx.apply(choose(s, o.id, content), true), { icon: 'compass' }));
    wrap.append(list);
  }
  return wrap;
}
