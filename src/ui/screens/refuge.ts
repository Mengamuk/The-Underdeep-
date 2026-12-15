// The Refuge has its own spatial interface: rooms on a grid, the people who live there, shared
// storage and the work in progress. Most actions need the character to be at the Refuge itself.
import { atRefuge, advanceRefuge, refugeBuild, refugeDeposit, refugeMake, refugeRepair, refugeStudy, refugeWithdraw } from '../../state/game.js';
import { canAfford, countIn } from '../../systems/inventory/inventory.js';
import { spaceLeft } from '../../systems/refuge/refuge.js';
import { recipeBlocker, researchBlocker } from '../../systems/research/research.js';
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { renderRoomGrid } from '../components/roomgrid.js';
import { choice, eyebrow, faint, heading, list, page, prose, row, small } from '../components/ui.js';

const costText = (ctx: Ctx, cost: { item: string; qty: number }[]): string => (cost.length ? cost.map((c) => `${c.qty} ${ctx.content.items[c.item]?.name.toLowerCase() ?? c.item}`).join(', ') : 'nothing');

export function renderRefuge(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const r = s.refuge;
  const here = atRefuge(s, content);
  const wrap = h('div', {});

  wrap.append(
    page(
      eyebrow('Beneath Lantern Camp'),
      h('h2', {}, 'The Refuge'),
      prose(`${r.inhabitants.length} of ${r.capacity} places are taken.${spaceLeft(r) > 0 ? ' There is room for more.' : ' It is full.'}`),
      here ? null : faint('You are away from the Refuge. You can see how it is, but not move things in or out.'),
    ),
  );

  // Rooms.
  const facilityName = (id: string) => content.refuge.facilities[id]?.name ?? id;
  const selected = ctx.view.refugeRoom ? r.rooms.find((x) => x.id === ctx.view.refugeRoom) : undefined;
  const rooms = page(heading('Rooms'), renderRoomGrid(r.rooms, content.refuge.grid, facilityName, selected?.id ?? null, (id) => ctx.setView({ refugeRoom: id })));
  if (selected) {
    const busy = r.jobs.some((j) => j.roomId === selected.id);
    rooms.append(h('h3', {}, selected.name), prose(selected.description));
    if (selected.state === 'built' && selected.facility) rooms.append(faint(content.refuge.facilities[selected.facility]?.description ?? ''));
    if (busy) rooms.append(faint('Work is under way here.'));
    else if (selected.state === 'ruined') rooms.append(choice('Clear and shore it up', 'Takes time, and a few hands.', () => ctx.apply(refugeRepair(s, selected.id, content))));
    else if (selected.state === 'cleared') {
      for (const f of Object.values(content.refuge.facilities)) {
        if (f.buildTime === 0) continue;
        const known = !f.requiresResearch || r.research.done.includes(f.requiresResearch);
        rooms.append(choice(`Make it a ${f.name.toLowerCase()}`, known ? `${f.description} Needs ${costText(ctx, f.cost)}.` : 'Nobody here knows how to build that yet.', () => ctx.apply(refugeBuild(s, selected.id, f.id, content)), { disabled: !known || !canAfford(r.storage, f.cost) }));
      }
    }
  }
  wrap.append(rooms);

  // People.
  const people = list();
  for (const p of r.inhabitants) {
    const traits = p.traits.map((t) => content.traits[t]?.name).filter(Boolean).join(', ');
    const job = p.assignment?.kind === 'job' ? r.jobs.find((j) => j.id === (p.assignment as { jobId: string }).jobId) : undefined;
    people.append(row(p.name, [traits, job ? 'working' : p.assignment?.kind === 'rest' ? 'resting' : 'free'].filter(Boolean).join('. ')));
  }
  wrap.append(page(heading('Who lives here'), people));

  // Work in progress.
  const work = page(heading('Work under way'));
  if (r.jobs.length === 0) work.append(faint('Nothing is being made, studied or built.'));
  for (const j of r.jobs) {
    const left = Math.max(0, j.completesAt - r.clock);
    const what = j.kind === 'construction' ? `Building a ${facilityName(j.ref).toLowerCase()}` : j.kind === 'repair' ? 'Clearing a room' : j.kind === 'research' ? `Studying: ${content.research[j.ref]?.name ?? j.ref}` : `Making: ${content.recipes[j.ref]?.name ?? j.ref}`;
    work.append(h('p', { class: 'faint' }, `${what}. ${left <= 1 ? 'Nearly done.' : 'Some way to go.'}`));
  }
  work.append(faint('The Refuge keeps its own time, whether or not you are here.'), small('Skip ahead (testing)', () => ctx.apply(advanceRefuge(s, 1, content))));
  wrap.append(work);

  // Study and making.
  const study = page(heading('Study'));
  for (const d of Object.values(content.research)) {
    if (r.research.done.includes(d.id)) {
      study.append(h('p', { class: 'faint' }, `${d.name}: understood.`));
      continue;
    }
    const why = researchBlocker(r, content, d.id);
    study.append(choice(d.name, why ? why : `${d.description} Needs ${costText(ctx, d.cost)}.`, () => ctx.apply(refugeStudy(s, d.id, content)), { disabled: !!why }));
  }
  wrap.append(study);

  const make = page(heading('Making'));
  for (const d of Object.values(content.recipes)) {
    const why = recipeBlocker(r, content, d.id);
    make.append(choice(d.name, why ? why : `${d.description} Needs ${costText(ctx, d.inputs)}.`, () => ctx.apply(refugeMake(s, d.id, content)), { disabled: !!why }));
  }
  wrap.append(make);

  // Shared storage.
  const store = list();
  for (const inst of r.storage) {
    const def = content.items[inst.itemId];
    if (def) store.append(row(`${def.name}${inst.quantity > 1 ? `, ${inst.quantity}` : ''}`, null, here ? small('Take one', () => ctx.apply(refugeWithdraw(s, inst.itemId, 1, content))) : null));
  }
  const storage = page(heading('Shared storage'), r.storage.length ? store : faint('The shelves are empty.'));
  if (here) {
    const mine = list();
    for (const inst of s.character.inventory) {
      const def = content.items[inst.itemId];
      if (def && countIn(s.character.inventory, inst.itemId) > 0 && def.category !== 'consumable') mine.append(row(def.name, null, small('Leave one', () => ctx.apply(refugeDeposit(s, inst.itemId, 1, content)))));
    }
    if (mine.children.length) storage.append(h('h3', {}, 'From your pack'), mine);
  }
  wrap.append(storage);
  return wrap;
}
