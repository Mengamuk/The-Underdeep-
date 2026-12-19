// The settlement scene: the main picture, with each building a separate object you can tap. The building art
// is a placeholder (CSS shapes in the Underdeep palette); positions come from each building's cell in the real layout.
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

  const ground = h('div', { class: `st-ground${view.refugeBuilding ? ' has-sheet' : ''}` });
  for (const bld of state.refuge.buildings) {
    const info = buildingInfo(state, content, bld);
    const cell = info.def.cell;
    const left = grid.w <= 1 ? 50 : 19 + (cell.x * 62) / (grid.w - 1);
    const top = grid.h <= 1 ? 52 : 30 + (cell.y * 38) / (grid.h - 1) + (cell.x % 2) * 3;
    const working = bld.state === 'building' || (bld.state === 'built' && !!info.def.produces && bld.garrison.length > 0);
    const b = button(`bld ${bld.state} cat-${info.def.category}${view.refugeBuilding === bld.id ? ' sel' : ''}${working ? ' busy' : ''}`, () => ctx.setView({ refugeBuilding: view.refugeBuilding === bld.id ? null : bld.id }), h('span', { class: 'bld-roof' }), h('span', { class: 'bld-walls' }, icon(info.icon), h('i', { class: 'bld-window' })), h('span', { class: 'bld-tag' }, info.title));
    b.setAttribute('style', `left:${left.toFixed(1)}%;top:${top.toFixed(1)}%`);
    b.setAttribute('title', `${info.title}: ${info.condition}. ${info.effect}`);
    b.setAttribute('aria-label', `${info.title}, ${info.condition}`);
    b.setAttribute('aria-pressed', String(view.refugeBuilding === bld.id));
    if (working) b.append(h('span', { class: 'bld-job', title: info.status }, icon('gear')));
    ground.append(b);
  }
  scene.append(ground);

  const selected = view.refugeBuilding ? state.refuge.buildings.find((r) => r.id === view.refugeBuilding) : undefined;
  if (selected) scene.append(renderSheet(ctx, buildingInfo(state, content, selected)));
  return scene;
}
