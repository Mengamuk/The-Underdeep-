// The World section has three levels: the world map (regions), the regional hex map, and the
// location you are standing in (its points of interest). Fights and their aftermath live here too.
import { directionName, hexKey, neighbours } from '../../core/hex.js';
import { availableLinks, cachesHere, currentHex, currentRegion, hexState, hostileCleared, lootCache, moveTo, poiList, startEncounter, useLink, visitPoi } from '../../state/game.js';
import { hexAt, regionOf } from '../../systems/world/world.js';
import type { PoiKind } from '../../systems/world/types.js';
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { renderHexMap, type CellMark, type MapCell } from '../components/hexmap.js';
import type { IconName } from '../components/icons.js';
import { choice, eyebrow, faint, heading, hero, page, prose } from '../components/ui.js';
import { renderAftermath, renderDeath } from './aftermath.js';
import { renderFight } from './fight.js';
import { renderScene } from './scene.js';

const POI_ICON: Record<PoiKind, IconName> = { encounter: 'compass', resource: 'box', lore: 'book', refuge: 'home', hostile: 'skull' };

export function renderWorld(ctx: Ctx): HTMLElement {
  const s = ctx.state;
  if (s.dead) return renderDeath(ctx);
  if (s.encounter) return renderScene(ctx);
  if (s.engagement) return renderFight(ctx);
  if (s.pendingReport) return renderAftermath(ctx);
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
    hero('map', 'The world', 'Only the places you have reached, or heard of, are drawn.'),
    page(renderHexMap(cells, 'Known regions of the world', 48), here ? prose(`You are in ${here.name}.`, 'note') : null),
    choice('Back to the regional map', here?.name ?? null, () => ctx.setView({ worldView: 'region' }), { icon: 'compass' }),
  );
}

function renderRegion(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const now = ctx.now();
  const region = currentRegion(s, content)!;
  const hex = currentHex(s, content)!;
  const wrap = h('div', {});

  wrap.append(hero('compass', hex.name, region.name), page(prose(hex.description), s.note ? prose(s.note, 'note') : null));

  // What is here to do.
  const pois = poiList(s, content, now);
  const links = availableLinks(s, content);
  const caches = cachesHere(s);
  if (pois.length || links.length || caches.length) {
    const box = page(heading('Here'));
    for (const { poi, open } of pois) {
      if (poi.kind === 'refuge') box.append(choice(poi.name, poi.description, () => ctx.show('refuge'), { icon: POI_ICON.refuge }));
      else if (open && poi.kind === 'hostile') box.append(choice(poi.name, `${poi.description} Approach with care.`, () => ctx.apply(startEncounter(s, poi.id, now, content), true), { icon: POI_ICON.hostile }));
      else if (open) box.append(choice(poi.name, poi.description, () => ctx.apply(visitPoi(s, poi.id, content), true), { icon: POI_ICON[poi.kind] }));
      else box.append(h('p', { class: 'faint done' }, poi.kind === 'hostile' ? `${poi.name}: quiet for now.` : `${poi.name}: nothing more to do.`));
    }
    for (const k of caches) box.append(choice('Belongings left behind', `Whatever ${k.from} was carrying. Take what you can.`, () => ctx.apply(lootCache(s, k.id, content)), { icon: 'bag' }));
    for (const l of links) box.append(choice(l.label, null, () => ctx.apply(useLink(s, l.id, content), true), { icon: 'door' }));
    wrap.append(box);
  }

  // Regional map and ways onward.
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
    if (known && pl.some((p) => p.kind === 'hostile' && !hostileCleared(s, p, now))) marks.push('hostile');
    return { coord: hx.coord, label: known ? hx.name.replace(/^The /, '').split(' ')[0]! : '?', style, marks, ...(go ? { onClick: () => ctx.apply(moveTo(s, hx.coord, content), true) } : {}) };
  });
  const travel = h('div', { class: 'travel' });
  for (const n of neighbours(s.world.position.hex)) {
    const hx = region.hexes.find((x) => x.coord.q === n.q && x.coord.r === n.r);
    if (!hx) continue;
    const dir = directionName(s.world.position.hex, n);
    const known = hexState(s, content, region.id, n, now) !== 'unknown';
    travel.append(choice(known ? `Go ${dir}: ${hx.name}` : `Explore ${dir}`, known ? 'A place you know of.' : 'An unexplored passage.', () => ctx.apply(moveTo(s, n, content), true), { icon: 'compass' }));
  }
  wrap.append(page(eyebrow('Sketch map'), h('h3', {}, region.name), renderHexMap(cells, 'Sketch map of this region'), faint('A figure marks where you stand. Red marks danger; brass marks home.'), travel));

  const regionsKnown = Object.keys(s.world.regions).length;
  if (regionsKnown > 1 || regionOf(content.world, region.id)) wrap.append(choice('The world map', 'Regions you have reached or heard of.', () => ctx.setView({ worldView: 'world' }), { icon: 'map' }));
  return wrap;
}
