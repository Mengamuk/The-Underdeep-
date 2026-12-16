// The Refuge has its own spatial interface: rooms on a grid, the people who live there, shared storage,
// the work in progress, and the radio. Most actions need the character to be at the Refuge itself.
import { atRefuge, advanceRefuge, refugeBuild, refugeDeposit, refugeMake, refugeRepair, refugeStudy, refugeWithdraw } from '../../state/game.js';
import { canAfford, countIn } from '../../systems/inventory/inventory.js';
import { spaceLeft } from '../../systems/refuge/refuge.js';
import { recipeBlocker, researchBlocker } from '../../systems/research/research.js';
import { h } from '../dom.js';
import type { Ctx, RefugeTab } from '../context.js';
import { renderRoomGrid } from '../components/roomgrid.js';
import { icon } from '../components/icons.js';
import { ago, badge, choice, faint, heading, hero, list, page, prose, row, segmented, small } from '../components/ui.js';

const costText = (ctx: Ctx, cost: { item: string; qty: number }[]): string => (cost.length ? cost.map((c) => `${c.qty} ${ctx.content.items[c.item]?.name.toLowerCase() ?? c.item}`).join(', ') : 'nothing');
/** The testing control is only offered when the page is opened with #debug. */
const debugOn = (): boolean => typeof location !== 'undefined' && location.hash === '#debug';

export function renderRefuge(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const r = s.refuge;
  const here = atRefuge(s, content);
  const calls = Object.values(s.encounters).filter((e) => e.call);
  const wrap = h('div', {});

  const banner = hero('home', 'The Refuge', `${r.inhabitants.length} of ${r.capacity} places taken. ${spaceLeft(r) > 0 ? 'Room for more.' : 'Full.'}`);
  banner.classList.add('scene');
  wrap.append(
    banner,
    segmented<RefugeTab>(
      [
        { id: 'rooms', label: 'Rooms', icon: 'door' },
        { id: 'people', label: 'People', icon: 'people', count: r.inhabitants.length },
        { id: 'work', label: 'Work', icon: 'wrench', count: r.jobs.length },
        { id: 'store', label: 'Store', icon: 'box' },
        { id: 'radio', label: 'Radio', icon: 'radio', count: calls.length },
      ],
      view.refugeTab,
      (id) => ctx.setView({ refugeTab: id }),
    ),
  );
  if (!here && view.refugeTab !== 'radio') wrap.append(page(faint('You are away from the Refuge. You can see how it is, but not move things in or out.')));

  const body = { rooms: rooms, people, work, store, radio }[view.refugeTab];
  wrap.append(body(ctx, here));
  return wrap;
}

const facilityNameOf = (ctx: Ctx) => (id: string) => ctx.content.refuge.facilities[id]?.name ?? id;

function rooms(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const r = s.refuge;
  const selected = view.refugeRoom ? r.rooms.find((x) => x.id === view.refugeRoom) : undefined;
  const box = page(heading('Rooms'), renderRoomGrid(r.rooms, content.refuge.grid, facilityNameOf(ctx), selected?.id ?? null, (id) => ctx.setView({ refugeRoom: id })));
  if (!selected) {
    box.append(faint('Tap a room to see what can be done with it.'));
    return box;
  }
  const busy = r.jobs.some((j) => j.roomId === selected.id);
  box.append(h('h3', {}, selected.name), prose(selected.description));
  if (selected.state === 'built' && selected.facility) box.append(faint(content.refuge.facilities[selected.facility]?.description ?? ''));
  if (busy) box.append(faint('Work is under way here.'));
  else if (selected.state === 'ruined') box.append(choice('Clear and shore it up', 'Takes time, and a few hands.', () => ctx.apply(refugeRepair(s, selected.id, content)), { icon: 'wrench' }));
  else if (selected.state === 'cleared') {
    for (const f of Object.values(content.refuge.facilities)) {
      if (f.buildTime === 0) continue;
      const known = !f.requiresResearch || r.research.done.includes(f.requiresResearch);
      box.append(choice(`Make it a ${f.name.toLowerCase()}`, known ? `${f.description} Needs ${costText(ctx, f.cost)}.` : 'Nobody here knows how to build that yet.', () => ctx.apply(refugeBuild(s, selected.id, f.id, content)), { disabled: !known || !canAfford(r.storage, f.cost), icon: 'gear' }));
    }
  }
  return box;
}

function people(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const ul = list();
  for (const p of r.inhabitants) {
    const traits = p.traits.map((t) => content.traits[t]?.name).filter(Boolean).join(', ');
    const job = p.assignment?.kind === 'job' ? r.jobs.find((j) => j.id === (p.assignment as { jobId: string }).jobId) : undefined;
    const state = job ? 'working' : p.assignment?.kind === 'rest' ? 'resting' : 'free';
    ul.append(row(p.name, traits || null, badge(state, job ? 'wait' : state === 'resting' ? 'cool' : 'good')));
  }
  return page(heading('Who lives here'), ul, faint('For now everyone shares the dorm. Houses of their own come later.'));
}

function work(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const out = h('div', {});
  const jobs = page(heading('Work under way'));
  if (r.jobs.length === 0) jobs.append(faint('Nothing is being made, studied or built.'));
  for (const j of r.jobs) {
    const left = Math.max(0, j.completesAt - r.clock);
    const what = j.kind === 'construction' ? `Building a ${facilityNameOf(ctx)(j.ref).toLowerCase()}` : j.kind === 'repair' ? 'Clearing a room' : j.kind === 'research' ? `Studying: ${content.research[j.ref]?.name ?? j.ref}` : `Making: ${content.recipes[j.ref]?.name ?? j.ref}`;
    jobs.append(h('p', { class: 'faint' }, `${what}. ${left <= 1 ? 'Nearly done.' : 'Some way to go.'}`));
  }
  jobs.append(faint('The Refuge keeps its own time, whether or not you are here.'));
  if (debugOn()) jobs.append(small('Skip ahead (testing)', () => ctx.apply(advanceRefuge(s, 1, content))));
  out.append(jobs);

  const study = page(heading('Study'));
  for (const d of Object.values(content.research)) {
    if (r.research.done.includes(d.id)) {
      study.append(h('p', { class: 'faint' }, `${d.name}: understood.`));
      continue;
    }
    const why = researchBlocker(r, content, d.id);
    study.append(choice(d.name, why ? why : `${d.description} Needs ${costText(ctx, d.cost)}.`, () => ctx.apply(refugeStudy(s, d.id, content)), { disabled: !!why, icon: 'book' }));
  }
  out.append(study);

  const make = page(heading('Making'));
  for (const d of Object.values(content.recipes)) {
    const why = recipeBlocker(r, content, d.id);
    make.append(choice(d.name, why ? why : `${d.description} Needs ${costText(ctx, d.inputs)}.`, () => ctx.apply(refugeMake(s, d.id, content)), { disabled: !!why, icon: 'gear' }));
  }
  out.append(make);
  return out;
}

function store(ctx: Ctx, here: boolean): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const out = h('div', {});
  const ul = list();
  for (const inst of r.storage) {
    const def = content.items[inst.itemId];
    if (def) ul.append(row(`${def.name}${inst.quantity > 1 ? `, ${inst.quantity}` : ''}`, null, here ? small('Take one', () => ctx.apply(refugeWithdraw(s, inst.itemId, 1, content))) : null));
  }
  out.append(page(heading('Shared storage'), r.storage.length ? ul : faint('The shelves are empty.')));
  if (here) {
    const mine = list();
    for (const inst of s.character.inventory) {
      const def = content.items[inst.itemId];
      if (def && countIn(s.character.inventory, inst.itemId) > 0 && def.category !== 'consumable') mine.append(row(def.name, null, small('Leave one', () => ctx.apply(refugeDeposit(s, inst.itemId, 1, content)))));
    }
    if (mine.children.length) out.append(page(heading('From your pack'), mine));
  }
  return out;
}

/** Flavour for now: calls for help go out here. Anyone can read one; a radio room is not required. */
function radio(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const calls = Object.values(s.encounters).filter((e) => e.call).sort((a, b) => (b.call!.raisedAt - a.call!.raisedAt));
  const box = page(h('div', { class: 'sheetrow' }, icon('radio'), h('div', {}, heading('The radio'), h('span', { class: 'signal' + (calls.length ? '' : ' off') }, h('i'), h('i'), h('i')))));
  if (calls.length === 0) box.append(faint('Only static. Nobody is calling, and nobody has heard you yet.'));
  for (const e of calls) {
    const def = content.combats[e.defId];
    const caller = e.participants.find((p) => p.id === e.initiatorId);
    const open = e.status === 'preparing';
    box.append(
      h(
        'div',
        { class: 'call' },
        h('div', { class: 'avatar' }, (caller?.name ?? '?').slice(0, 1)),
        h('div', { class: 'grow' }, h('strong', {}, caller?.id === s.character.id ? 'You' : (caller?.name ?? 'Someone')), h('small', {}, ago(Date.now() - e.call!.raisedAt)), h('p', {}, e.call!.text), h('span', { class: 'desc' }, `${def?.title ?? 'A fight'}. ${open ? 'Still open.' : 'It has been settled.'}`)),
        badge(open ? 'Open' : 'Closed', open ? 'wait' : 'cool'),
      ),
    );
  }
  box.append(faint('When there are others in the Underdeep, their calls will come in here. Helping means making the journey to where the call came from.'));
  return box;
}
