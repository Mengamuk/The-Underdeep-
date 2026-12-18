// The contextual bottom sheet for a selected building. What it shows and offers depends on the building:
// ruined rooms can be cleared, cleared rooms can be given a use, and built ones offer what their facility does.
import { refugeBuild, refugeMake, refugeRepair } from '../../state/game.js';
import { canAfford } from '../../systems/inventory/inventory.js';
import { recipeBlocker, recipeKnown } from '../../systems/research/research.js';
import { button, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon } from '../components/icons.js';
import { option } from '../components/ui.js';
import { costText } from './shared.js';
import type { BuildingInfo } from './model.js';

export function renderSheet(ctx: Ctx, info: BuildingInfo): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const room = info.room;

  const pips = h('span', { class: 'st-pips', title: info.condition }, ...[0, 1, 2].map((i) => h('i', { class: i <= info.step ? 'on' : '' })));
  const close = button('st-close', () => ctx.setView({ refugeRoom: null }), '×');
  close.setAttribute('aria-label', 'Close');

  const sheet = h('section', { class: 'sheet', role: 'dialog', 'aria-label': info.title }, h('div', { class: 'sheet-grip' }), h('div', { class: 'sheet-head' }, h('span', { class: 'sheet-icon' }, icon(info.icon)), h('div', { class: 'grow' }, h('h3', {}, info.title), h('p', { class: 'sheet-desc' }, info.description)), close));

  const facts = h('dl', { class: 'facts' });
  const fact = (k: string, ...v: (Node | string)[]): void => {
    facts.append(h('dt', {}, k), h('dd', {}, ...v));
  };
  fact('Condition', pips, ` ${info.condition}`);
  fact('Status', info.status);
  const people = info.residents.length ? info.residents.map((p) => p.name).join(', ') : room.state === 'built' ? 'Nobody assigned' : 'None';
  fact('Residents', people);
  if (info.job) fact('Production', `${info.job.workers.length} worker${info.job.workers.length === 1 ? '' : 's'} on it`);
  sheet.append(facts);

  const acts = h('div', { class: 'sheet-acts' });
  if (!info.job) {
    if (room.state === 'ruined') acts.append(option('Clear and shore it up', 'Takes time, and a few hands.', () => ctx.apply(refugeRepair(s, room.id, content)), 'wrench'));
    else if (room.state === 'cleared') {
      for (const f of Object.values(content.refuge.facilities)) {
        if (f.buildTime === 0) continue;
        const known = !f.requiresResearch || r.research.done.includes(f.requiresResearch);
        const afford = canAfford(r.storage, f.cost);
        const tip = known ? `${f.description} Needs ${costText(ctx, f.cost)}.${afford ? '' : ' The stores cannot cover it yet.'}` : 'Nobody here knows how to build that yet.';
        const o = option(/s$/i.test(f.name) ? `Make it ${f.name.toLowerCase()}` : `Make it a ${f.name.toLowerCase()}`, tip, () => ctx.apply(refugeBuild(s, room.id, f.id, content)), 'gear');
        if (!known || !afford) o.classList.add('off');
        acts.append(o);
      }
    } else {
      if (info.category === 'storage') acts.append(option('Open the stores', 'See and move what is on the shared shelves.', () => ctx.setView({ settlementView: 'production', refugeRoom: null }), 'box'));
      if (info.category === 'laboratory') acts.append(option('Study something', 'Research that needs this room.', () => ctx.setView({ settlementView: 'research', refugeRoom: null }), 'flask'));
      if (info.category === 'hearth' || info.category === 'dwelling') acts.append(option('See who lives here', null, () => ctx.setView({ settlementView: 'residents', refugeRoom: null }), 'people'));
      for (const d of Object.values(content.recipes)) {
        if (!d.facility || (d.facility !== room.facility && d.facility !== info.category) || !recipeKnown(r, content, d.id)) continue;
        const why = recipeBlocker(r, content, d.id);
        const o = option(`Make ${d.name.toLowerCase()}`, why ?? `${d.description} Needs ${costText(ctx, d.inputs)}.`, () => ctx.apply(refugeMake(s, d.id, content)), 'gear');
        if (why) o.classList.add('off');
        acts.append(o);
      }
    }
  }
  if (!acts.children.length) acts.append(h('p', { class: 'st-faint' }, info.job ? 'Work is under way here.' : 'Nothing to do here right now.'));
  sheet.append(acts);
  return sheet;
}
