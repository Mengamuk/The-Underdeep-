// The World section. While exploring it is a picture: a small map above and the place you stand in below, with
// everything you can do as objects in it. While fighting it becomes a tactical screen (see battle.ts).
import { directionName, hexKey, neighbours } from '../../core/hex.js';
import { currentHex, currentRegion, hexState, hostileCleared, moveTo } from '../../state/game.js';
import { hexAt, regionOf } from '../../systems/world/world.js';
import { h, button } from '../dom.js';
import type { Ctx } from '../context.js';
import { renderHexMap, type CellMark, type MapCell } from '../components/hexmap.js';
import { icon } from '../components/icons.js';
import { renderAftermath, renderDeath } from './aftermath.js';
import { renderBattle } from './battle.js';
import { renderFight } from './fight.js';
import { renderKey, renderPopover, renderScene } from '../world/scene.js';

export function renderWorld(ctx: Ctx): HTMLElement {
  const s = ctx.state;
  if (s.dead) return renderDeath(ctx);
  if (s.fight) return renderBattle(ctx);
  if (s.engagement) return renderFight(ctx);
  if (s.pendingReport) return renderAftermath(ctx);
  if (ctx.view.worldView === 'world') return renderWorldMap(ctx);
  return renderExploration(ctx);
}

function renderWorldMap(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const cells: MapCell[] = [];
  for (const r of content.world.regions) {
    const known = s.world.regions[r.id];
    if (!known) continue;
    cells.push({ coord: r.worldCoord, label: '', tip: r.name, style: r.id === s.world.position.region ? 'here' : known === 'glimpsed' ? 'glimpsed' : 'plain' });
  }
  return h('div', { class: 'wv' }, h('div', { class: 'wv-map big' }, renderHexMap(cells, 'Known regions', 48)), h('div', { class: 'wv-bar' }, button('round', () => ctx.setView({ worldView: 'region' }), icon('compass'))));
}

/** The regional hex map. Small, tappable, and drawn without words. */
function regionMap(ctx: Ctx): SVGSVGElement {
  const { state: s, content } = ctx;
  const now = ctx.now();
  const region = currentRegion(s, content)!;
  const here = hexKey(s.world.position.hex);
  const adjacent = new Set(neighbours(s.world.position.hex).map(hexKey));
  const cells: MapCell[] = region.hexes.map((hx) => {
    const k = hexKey(hx.coord);
    const st = hexState(s, content, region.id, hx.coord, now);
    const go = adjacent.has(k);
    const known = st !== 'unknown';
    const style: MapCell['style'] = k === here ? 'here' : go ? (known ? 'go' : 'unknown') : st;
    const marks: CellMark[] = [];
    const pl = hexAt(content.world, region.id, hx.coord)?.location?.pois ?? [];
    if (known && pl.some((p) => p.kind === 'refuge')) marks.push('refuge');
    if (known && pl.some((p) => p.kind === 'hostile' && (!p.hidden || (s.world.pois[p.id]?.found ?? false)) && !hostileCleared(s, p, now))) marks.push('hostile');
    const dir = go ? directionName(s.world.position.hex, hx.coord) : '';
    const tip = k === here ? hx.name : go ? (known ? `${dir}: ${hx.name}` : `${dir}: unexplored`) : known ? hx.name : '';
    return { coord: hx.coord, label: '', tip, style, marks, ...(go ? { onClick: () => ctx.apply(moveTo(s, hx.coord, content), true) } : {}) };
  });
  return renderHexMap(cells, `Map of ${region.name}`, 30);
}

function renderExploration(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const region = currentRegion(s, content)!;
  const hex = currentHex(s, content)!;
  const multi = Object.keys(s.world.regions).length > 1 || !!regionOf(content.world, region.id);
  const head = h('div', { class: 'wv-head', title: `${region.name}\n${hex.description}` }, h('strong', {}, hex.name), multi ? button('round', () => ctx.setView({ worldView: 'world' }), icon('map')) : null);
  const pop = renderPopover(ctx);
  return h('div', { class: 'wv' }, h('div', { class: 'wv-map' }, regionMap(ctx)), head, h('div', { class: 'scene-wrap' }, renderScene(ctx)), pop, renderKey(ctx));
}
