// The contextual bottom sheet for a selected building. What it shows and offers depends on the building:
// one that is not built can be started, one going up or producing can be garrisoned, and built ones offer what they do.
import { atRefuge, refugeAdmit, refugeAssign, refugeBuild, refugeDischarge, refugeGarrison, refugeMake, refugeUngarrison } from '../../state/game.js';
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
  const d = info.def;
  const b = info.b;
  const here = atRefuge(s, content);

  const pips = h('span', { class: 'st-pips', title: info.condition }, ...[0, 1, 2].map((i) => h('i', { class: i <= info.step ? 'on' : '' })));
  const close = button('st-close', () => ctx.setView({ refugeBuilding: null }), '×');
  close.setAttribute('aria-label', 'Close');

  const sheet = h('section', { class: 'sheet', role: 'dialog', 'aria-label': info.title }, h('div', { class: 'sheet-grip' }), h('div', { class: 'sheet-head' }, h('span', { class: 'sheet-icon' }, icon(info.icon)), h('div', { class: 'grow' }, h('h3', {}, info.title), h('p', { class: 'sheet-desc' }, info.description)), close));

  const facts = h('dl', { class: 'facts' });
  const fact = (k: string, ...v: (Node | string)[]): void => {
    facts.append(h('dt', {}, k), h('dd', {}, ...v));
  };
  fact('Condition', pips, ` ${info.condition}`);
  fact('Status', info.status);
  if (b.state === 'planned') fact('Needs', 'Time only. ' + info.buildNote);
  else if (b.state === 'building') fact('Built', `${Math.round(info.progress * 100)}%`);
  else fact('Does', info.effect);
  if (d.slots > 0 && b.state !== 'planned') fact('Stationed', info.posted.length ? `${info.posted.join(', ')} (${info.posted.length} of ${d.slots})` : `Nobody (0 of ${d.slots})`);
  sheet.append(facts);

  const acts = h('div', { class: 'sheet-acts' });
  const stationable = d.slots > 0 && (b.state === 'building' || (b.state === 'built' && !!d.produces));
  if (b.state === 'planned') acts.append(option('Build it', `${d.description} ${info.buildNote}`, () => ctx.apply(refugeBuild(s, b.id, content)), 'wrench'));
  if (stationable) {
    const mine = b.garrison.includes(s.character.id);
    const why = b.state === 'building' ? 'Everyone stationed here adds to the pace of the work.' : 'Production only runs while somebody is stationed here.';
    if (mine) acts.append(option('Leave your post', why, () => ctx.apply(refugeUngarrison(s, content)), 'back'));
    else {
      const o = option('Station yourself here', `${why} You can only be stationed while you are at the Refuge, and you stand down when you set out.`, () => ctx.apply(refugeGarrison(s, b.id, content)), 'people');
      if (!here || b.garrison.length >= d.slots) o.classList.add('off');
      acts.append(o);
    }
    for (const p of r.inhabitants) {
      if (content.refuge.inhabitants.find((x) => x.id === p.id)?.healer) continue;
      const posted = b.garrison.includes(p.id);
      if (posted) acts.append(option(`Stand ${p.name} down`, 'They go back to what they were doing.', () => ctx.apply(refugeAssign(s, p.id, null, content)), 'back'));
      else if (b.garrison.length < d.slots && p.assignment?.kind !== 'job') acts.append(option(`Send ${p.name}`, 'Station them here.', () => ctx.apply(refugeAssign(s, p.id, { kind: 'garrison', buildingId: b.id }, content)), 'people'));
    }
  }
  if (b.state === 'built') {
    if (d.category === 'storage') {
      acts.append(option('Open the stores', 'See and move what is on the shared shelves.', () => ctx.setView({ settlementView: 'production', refugeBuilding: null }), 'box'));
      acts.append(option('Study something', 'Research is worked at the long table here.', () => ctx.setView({ settlementView: 'research', refugeBuilding: null }), 'flask'));
    }
    if (d.category === 'dwelling') acts.append(option('See who lives here', null, () => ctx.setView({ settlementView: 'residents', refugeBuilding: null }), 'people'));
    if (d.category === 'infirmary') {
      const inBed = r.beds.includes(s.character.id);
      if (inBed) acts.append(option('Get up from your bed', 'Leave the infirmary bed.', () => ctx.apply(refugeDischarge(s, content)), 'back'));
      else {
        const o = option('Take a bed', 'Rest here after treatment to recover twice as fast. There are four beds, so leave yours for someone else when you are well.', () => ctx.apply(refugeAdmit(s, content)), 'leaf');
        if (!here || r.beds.length >= (d.beds ?? 0)) o.classList.add('off');
        acts.append(o);
      }
      acts.append(option('See your care', 'Injuries, and what the healer can do.', () => ctx.setView({ settlementView: 'residents', refugeBuilding: null }), 'cross'));
    }
    for (const rc of Object.values(content.recipes)) {
      if (!rc.facility || (rc.facility !== d.id && rc.facility !== d.category) || !recipeKnown(r, content, rc.id)) continue;
      const blocked = recipeBlocker(r, content, rc.id);
      const o = option(`Make ${rc.name.toLowerCase()}`, blocked ?? `${rc.description} Needs ${costText(ctx, rc.inputs)}.`, () => ctx.apply(refugeMake(s, rc.id, content)), 'gear');
      if (blocked) o.classList.add('off');
      acts.append(o);
    }
  }
  if (!acts.children.length) acts.append(h('p', { class: 'st-faint' }, 'Nothing to do here right now.'));
  sheet.append(acts);
  return sheet;
}
