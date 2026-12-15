// What a fight left behind, and what a death means. Both are written down, not animated.
import { currentHex, dismissReport } from '../../state/game.js';
import type { Band } from '../../systems/combat/types.js';
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon, type IconName } from '../components/icons.js';
import { ago, banner, eyebrow, paper, primary, prose } from '../components/ui.js';

const TITLES: Record<Band, { title: string; tone: 'gain' | 'calm' | 'danger' }> = {
  rout: { title: 'A clean victory', tone: 'gain' },
  victory: { title: 'Victory', tone: 'gain' },
  costly_victory: { title: 'A costly victory', tone: 'gain' },
  stalemate: { title: 'A standoff', tone: 'calm' },
  retreat: { title: 'Forced back', tone: 'danger' },
  disaster: { title: 'Disaster', tone: 'danger' },
  withdrawn: { title: 'You slipped away', tone: 'calm' },
};

const line = (name: IconName, text: string): HTMLElement => h('li', {}, icon(name), h('span', {}, text));

export function renderAftermath(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const rec = s.encounters[s.pendingReport!]!;
  const out = rec.outcome!;
  const mine = out.results[s.character.id];
  const def = content.combats[rec.defId]!;
  const t = TITLES[out.band];
  const name = (id: string): string => content.items[id]?.name.toLowerCase() ?? id;
  const away = ctx.now() - out.resolvedAt > 2 * 60_000;

  const results = h('ul', { class: 'result-list' });
  for (const l of mine?.loot ?? []) results.append(line('bag', `You took ${l.qty > 1 ? `${l.qty} ` : 'a '}${name(l.item)}.`));
  for (const c of mine?.consumed ?? []) results.append(line('flask', `Used up: ${name(c.item)}${c.qty > 1 ? ` (${c.qty})` : ''}.`));
  if (mine?.injuries.length) results.append(line('alert', 'You came away hurt.'));
  for (const d of mine?.discoveries ?? []) results.append(line('book', `Written in your journal: ${content.codex[d]?.title ?? d}.`));
  const won = out.world.some((w) => w.change.startsWith('cleared:'));
  const bolder = out.world.some((w) => w.change.startsWith('emboldened:'));
  if (out.band !== 'withdrawn') results.append(line('flag', won ? 'The place is quiet now, for a while.' : bolder ? 'Whatever lives there is bolder now.' : 'It is still there, and less sure of itself.'));

  return h(
    'div',
    {},
    banner(t.tone, out.band === 'withdrawn' ? 'door' : won ? 'flag' : 'skull', t.title, `${def.title}${out.atNight ? ', at night' : ''}`),
    paper(away ? eyebrow(`While you were away · ${ago(ctx.now() - out.resolvedAt)}`) : eyebrow('Written down afterwards'), prose(s.note), results.children.length ? results : null, primary('Close the journal and move on', () => ctx.apply(dismissReport(s), true), 'check')),
  );
}

export function renderDeath(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const where = currentHex(s, content)?.name ?? 'the dark';
  return h(
    'div',
    {},
    banner('grave', 'skull', 'You did not come back', 'Your story ends here.'),
    paper(eyebrow('The last page'), prose(s.note), prose(`It lies at ${where}. Whoever finds it may take it.`, 'note'), primary('Begin another journal', () => ctx.startAnew(), 'book')),
  );
}
