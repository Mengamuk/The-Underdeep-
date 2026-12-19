// The Refuge section is a settlement: an illustrated scene of its buildings, a resource header, a bottom
// sheet for the building you pick, and seven destinations. Everything shown comes from the real game state;
// this file only arranges the pieces and forwards taps.
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { renderHeader } from '../settlement/header.js';
import type { SettlementView } from '../settlement/model.js';
import { renderNav } from '../settlement/nav.js';
import { renderBuildings, renderDefense, renderProduction, renderResearch, renderResidents } from '../settlement/panels.js';
import { renderScene } from '../settlement/scene.js';

const PANELS: Record<Exclude<SettlementView, 'overview'>, (ctx: Ctx) => HTMLElement> = {
  buildings: renderBuildings,
  production: renderProduction,
  research: renderResearch,
  residents: renderResidents,
  defense: renderDefense,
};

export function renderRefuge(ctx: Ctx): HTMLElement {
  const { state: s, view } = ctx;
  const current = view.settlementView;
  const body = current === 'overview' ? renderScene(ctx) : PANELS[current](ctx);

  const toasts = h('div', { class: 'st-toasts', 'aria-live': 'polite' });
  for (const n of view.notices) {
    const t = h('button', { type: 'button', class: 'st-toast' }, n.text);
    t.addEventListener('click', () => ctx.setView({ notices: view.notices.filter((x) => x.id !== n.id) }));
    toasts.append(t);
  }

  const openCalls = Object.values(s.encounters).some((e) => e.call && e.status === 'preparing');
  const nav = renderNav(current, { defense: openCalls }, (id) => {
    if (id === 'map') ctx.show('world');
    else ctx.setView({ settlementView: id, refugeBuilding: id === 'overview' ? view.refugeBuilding : null });
  });
  return h('div', { class: 'st' }, renderHeader(ctx, ctx.settings), toasts, h('div', { class: 'st-body' }, body), nav);
}
