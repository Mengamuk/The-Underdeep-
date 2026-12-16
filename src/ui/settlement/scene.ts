// The settlement scene: the main picture, with each room a separate object you can tap. The building art
// is a placeholder (CSS shapes in the Underdeep palette); positions come from each room's cell in the real layout.
import { button, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon } from '../components/icons.js';
import { buildingInfo, warnings } from './model.js';
import { renderSheet } from './sheet.js';

export function renderScene(ctx: Ctx): HTMLElement {
  const { state, content, view } = ctx;
  const grid = content.refuge.grid;
  const scene = h('div', { class: 'st-scene' });

  const pills = h('div', { class: 'st-warns' });
  for (const w of warnings(state, content)) pills.append(h('div', { class: `st-warn ${w.tone}`, title: w.tip }, icon(w.icon), h('span', {}, w.text)));
  scene.append(pills);

  const ground = h('div', { class: `st-ground${view.refugeRoom ? ' has-sheet' : ''}` });
  for (const room of state.refuge.rooms) {
    const info = buildingInfo(state, content, room);
    const left = grid.w <= 1 ? 50 : 19 + (room.cell.x * 62) / (grid.w - 1);
    const top = grid.h <= 1 ? 52 : 30 + (room.cell.y * 38) / (grid.h - 1) + (room.cell.x % 2) * 3;
    const b = button(`bld ${room.state}${info.category ? ` cat-${info.category}` : ''}${view.refugeRoom === room.id ? ' sel' : ''}${info.job ? ' busy' : ''}`, () => ctx.setView({ refugeRoom: view.refugeRoom === room.id ? null : room.id }), h('span', { class: 'bld-roof' }), h('span', { class: 'bld-walls' }, icon(info.icon), h('i', { class: 'bld-window' })), h('span', { class: 'bld-tag' }, room.name.replace(/^The (old |collapsed |flooded )?/, '')));
    b.setAttribute('style', `left:${left.toFixed(1)}%;top:${top.toFixed(1)}%`);
    b.setAttribute('title', `${room.name}: ${info.condition}`);
    b.setAttribute('aria-label', `${room.name}, ${info.condition}`);
    b.setAttribute('aria-pressed', String(view.refugeRoom === room.id));
    if (info.job) b.append(h('span', { class: 'bld-job', title: info.status }, icon('gear')));
    ground.append(b);
  }
  scene.append(ground);

  const selected = view.refugeRoom ? state.refuge.rooms.find((r) => r.id === view.refugeRoom) : undefined;
  if (selected) scene.append(renderSheet(ctx, buildingInfo(state, content, selected)));
  return scene;
}
