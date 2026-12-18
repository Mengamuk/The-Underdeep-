// The settlement's other destinations. Each is a plain scrolling panel built from the same game calls the
// old Refuge screen used; none of them decides whether anything succeeds.
import { advanceRefuge, refugeDeposit, refugeMake, refugeStudy, refugeWithdraw } from '../../state/game.js';
import { refugeTreatInjury } from '../../state/expedition.js';
import { countIn } from '../../systems/inventory/inventory.js';
import * as Refuge from '../../systems/refuge/refuge.js';
import { recipeBlocker, recipeKnown, researchBlocker, researchKnown } from '../../systems/research/research.js';
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon } from '../components/icons.js';
import { ago, badge, duration, faint, heading, list, option, row, small } from '../components/ui.js';
import { conditionChip, injuryState, refugeNeed } from '../components/vitals.js';
import { buildingInfo, jobText } from './model.js';
import { costText, debugOn } from './shared.js';

const panel = (...kids: (Node | null)[]): HTMLElement => h('div', { class: 'st-panel' }, ...kids.filter((k): k is Node => !!k));
const group = (title: string, ...kids: (Node | null)[]): HTMLElement => h('section', { class: 'st-group' }, heading(title), ...kids.filter((k): k is Node => !!k));

export function renderBuildings(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const g = group('Buildings');
  for (const room of s.refuge.rooms) {
    const info = buildingInfo(s, content, room);
    g.append(option(`${room.name}: ${info.condition.toLowerCase()}`, `${info.description} ${info.status}`, () => ctx.setView({ settlementView: 'overview', refugeRoom: room.id }), info.icon));
  }
  g.append(faint('Tap a building to see it in the settlement.'));
  return panel(g);
}

export function renderProduction(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const jobs = group('Work under way');
  if (r.jobs.length === 0) jobs.append(faint('Nothing is being made, studied or built.'));
  for (const j of r.jobs) {
    const left = Math.max(0, j.completesAt - r.clock);
    const where = r.rooms.find((x) => x.id === j.roomId)?.name;
    jobs.append(option(jobText(content, j), `${where ? `${where}. ` : ''}${left <= 1 ? 'Nearly done.' : 'Some way to go.'} The Refuge keeps its own time, whether or not you are here.`, () => ctx.setView({ settlementView: 'overview', refugeRoom: j.roomId ?? null }), 'gear'));
  }
  if (debugOn()) jobs.append(small('Skip ahead (testing)', () => ctx.apply(advanceRefuge(s, 1, content))));

  const make = group('Making');
  for (const d of Object.values(content.recipes)) {
    if (!recipeKnown(r, content, d.id)) continue;
    const why = recipeBlocker(r, content, d.id);
    const o = option(d.name, why ?? `${d.description} Needs ${costText(ctx, d.inputs)}.`, () => ctx.apply(refugeMake(s, d.id, content)), 'gear');
    if (why) o.classList.add('off');
    make.append(o);
  }

  const store = group('Shared storage');
  const ul = list();
  for (const inst of r.storage) {
    const def = content.items[inst.itemId];
    if (def) ul.append(row(`${def.name}${inst.quantity > 1 ? `, ${inst.quantity}` : ''}`, null, small('Take one', () => ctx.apply(refugeWithdraw(s, inst.itemId, 1, content)))));
  }
  store.append(r.storage.length ? ul : faint('The shelves are empty.'));
  const mine = list();
  for (const inst of s.character.inventory) {
    const def = content.items[inst.itemId];
    if (def && countIn(s.character.inventory, inst.itemId) > 0 && def.category !== 'consumable') mine.append(row(def.name, null, small('Leave one', () => ctx.apply(refugeDeposit(s, inst.itemId, 1, content)))));
  }
  if (mine.children.length) store.append(h('p', { class: 'st-faint' }, 'From your pack:'), mine);
  return panel(jobs, make, store);
}

export function renderResearch(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const g = group('Research');
  for (const d of Object.values(content.research)) {
    if (!researchKnown(r, content, d.id)) continue;
    if (r.research.done.includes(d.id)) {
      g.append(h('p', { class: 'st-faint' }, `${d.name}: understood.`));
      continue;
    }
    const why = researchBlocker(r, content, d.id);
    const o = option(d.name, why ?? `${d.description} Needs ${costText(ctx, d.cost)}.`, () => ctx.apply(refugeStudy(s, d.id, content)), 'flask');
    if (why) o.classList.add('off');
    g.append(o);
  }
  return panel(g);
}

/** Your own health and injuries, and what proper care at the Refuge would take. */
function careList(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const c = s.character;
  const box = h('div', {}, conditionChip(c));
  if (c.injuries.length === 0 && c.health.current < c.health.max) box.append(faint('Rest at the Refuge will mend you.'));
  for (const inj of c.injuries) {
    const def = content.injuries[inj.id]!;
    const need = refugeNeed(s, content, inj.id);
    const cared = inj.recovering !== null;
    const act = cared ? null : small('Treat', () => ctx.apply(refugeTreatInjury(s, inj.id, content)), need.ok ? '' : 'off');
    act?.setAttribute('title', need.text);
    box.append(h('div', { class: 'injury', title: def.description }, h('div', { class: 'grow' }, h('strong', {}, def.name), h('div', { class: 'desc' }, cared ? `${def.refuge.text} About ${duration((inj.recovering ?? 0) * content.refuge.tickMs)} more.` : need.text)), badge(injuryState(inj, content), cared ? 'good' : 'wait'), act));
  }
  return box;
}

export function renderResidents(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const ul = list();
  for (const p of r.inhabitants) {
    const traits = p.traits.map((t) => content.traits[t]?.name).filter(Boolean).join(', ');
    const job = p.assignment?.kind === 'job' ? r.jobs.find((j) => j.id === (p.assignment as { jobId: string }).jobId) : undefined;
    const state = job ? 'working' : p.assignment?.kind === 'rest' ? 'resting' : 'free';
    ul.append(row(p.name, [traits, job ? jobText(content, job) : ''].filter(Boolean).join('. ') || null, badge(state, job ? 'wait' : state === 'resting' ? 'cool' : 'good')));
  }
  const care = group('Your care', careList(ctx), faint(Refuge.hasFacility(r, content.refuge, 'infirmary') ? 'The infirmary halves the time it takes.' : 'An infirmary would halve the time care takes.'));
  return panel(care, group(`Who lives here (${r.inhabitants.length} of ${r.capacity})`, ul, faint('For now everyone shares the dorm. Houses of their own come later.')));
}

/** There is no defence system yet. This shows what is real, the radio, and says plainly what is not. */
export function renderDefense(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const calls = Object.values(s.encounters).filter((e) => e.call).sort((a, b) => b.call!.raisedAt - a.call!.raisedAt);
  const radio = group('The radio');
  if (calls.length === 0) radio.append(faint('Only static. Nobody is calling, and nobody has heard you yet.'));
  for (const e of calls) {
    const def = content.combats[e.defId];
    const caller = e.participants.find((p) => p.id === e.initiatorId);
    const open = e.status === 'preparing';
    radio.append(h('div', { class: 'call' }, h('div', { class: 'avatar' }, (caller?.name ?? '?').slice(0, 1)), h('div', { class: 'grow' }, h('strong', {}, caller?.id === s.character.id ? 'You' : (caller?.name ?? 'Someone')), h('small', {}, ago(ctx.now() - e.call!.raisedAt)), h('p', {}, e.call!.text), h('span', { class: 'desc' }, `${def?.title ?? 'A fight'}. ${open ? 'Still open.' : 'It has been settled.'}`)), badge(open ? 'Open' : 'Closed', open ? 'wait' : 'cool')));
  }
  radio.append(faint('When there are others in the Underdeep, their calls come in here. Helping means making the journey to where the call came from.'));
  const placeholder = h('section', { class: 'st-group placeholder' }, heading('Defences'), h('p', { class: 'st-faint' }, icon('shield'), ' Not built yet. The game has no walls, watches or raids to defend against, so nothing is shown here.'));
  return panel(radio, placeholder);
}
