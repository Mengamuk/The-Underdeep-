// The World section has three levels: the world map (regions), the regional hex map, and the
// location you are standing in (its points of interest).
import { directionName, hexKey, neighbours } from '../../core/hex.js';
import { availableLinks, currentHex, currentRegion, hexState, moveTo, poiList, useLink, visitPoi } from '../../state/game.js';
import { regionOf } from '../../systems/world/world.js';
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { renderHexMap, type MapCell } from '../components/hexmap.js';
import { choice, eyebrow, heading, page, prose } from '../components/ui.js';
import { renderScene } from './scene.js';

export function renderWorld(ctx: Ctx): HTMLElement {
  if (ctx.state.encounter) return renderScene(ctx);
  return ctx.view.worldView === 'world' ? renderWorldMap(ctx) : renderRegion(ctx);
}

function renderWorldMap(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const cells: MapCell[] = [];
  for (const r of content.world.regions) {
    const known = s.world.regions[r.id];
    if (!known) continue;
    cells.push({ coord: r.worldCoord, label: r.name.replace(/^The /, '').split(' ')[0]!, style: r.id === s.world.position.region ? 'here' : known === 'glimpsed' ? 'glimpsed' : 'plain' });
  }
  const here = currentRegion(s, content);
  return h(
    'div',
    {},
    page(
      eyebrow('The world map'),
      h('h2', {}, 'What is known'),
      prose('Only the places you have reached, or heard of, are drawn.'),
      renderHexMap(cells, 'Known regions of the world', 48),
      here ? prose(`You are in ${here.name}.`, 'note') : null,
    ),
    choice('Back to the regional map', here?.name ?? null, () => ctx.setView({ worldView: 'region' })),
  );
}

function renderRegion(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const region = currentRegion(s, content)!;
  const hex = currentHex(s, content)!;
  const wrap = h('div', {});

  wrap.append(
    page(
      eyebrow(region.name),
      h('h2', {}, hex.name),
      prose(hex.description),
      s.note ? prose(s.note, 'note') : null,
    ),
  );

  // Location: points of interest.
  const pois = poiList(s, content);
  const links = availableLinks(s, content);
  if (pois.length || links.length) {
    const box = page(heading('Here'));
    for (const { poi, open } of pois) {
      if (poi.kind === 'refuge') box.append(choice(poi.name, poi.description, () => ctx.show('refuge')));
      else if (open) box.append(choice(poi.name, poi.description, () => ctx.apply(visitPoi(s, poi.id, content), true)));
      else box.append(h('p', { class: 'faint done' }, `${poi.name}: nothing more to do.`));
    }
    for (const l of links) box.append(choice(l.label, null, () => ctx.apply(useLink(s, l.id, content), true)));
    wrap.append(box);
  }

  // Regional map and ways onward.
  const here = hexKey(s.world.position.hex);
  const adjacent = new Set(neighbours(s.world.position.hex).map(hexKey));
  const cells: MapCell[] = region.hexes.map((hx) => {
    const k = hexKey(hx.coord);
    const st = hexState(s, content, region.id, hx.coord);
    const go = adjacent.has(k);
    const style = k === here ? 'here' : st === 'unknown' ? 'unknown' : go ? 'go' : st;
    const known = st !== 'unknown';
    return { coord: hx.coord, label: known ? hx.name.replace(/^The /, '').split(' ')[0]! : '?', style: (go && style !== 'here' ? (known ? 'go' : 'unknown') : style) as MapCell['style'], ...(go ? { onClick: () => ctx.apply(moveTo(s, hx.coord, content), true) } : {}) };
  });
  const travel = h('div', { class: 'travel' });
  for (const n of neighbours(s.world.position.hex)) {
    const hx = region.hexes.find((x) => x.coord.q === n.q && x.coord.r === n.r);
    if (!hx) continue;
    const dir = directionName(s.world.position.hex, n);
    const known = hexState(s, content, region.id, n) !== 'unknown';
    travel.append(choice(known ? `Go ${dir}: ${hx.name}` : `Explore ${dir}`, known ? 'A place you know of.' : 'An unexplored passage.', () => ctx.apply(moveTo(s, n, content), true)));
  }
  wrap.append(page(heading(region.name), renderHexMap(cells, 'Sketch map of this region'), travel));

  const regionsKnown = Object.keys(s.world.regions).length;
  if (regionsKnown > 1 || regionOf(content.world, region.id)) wrap.append(choice('The world map', 'Regions you have reached or heard of.', () => ctx.setView({ worldView: 'world' })));
  return wrap;
}
