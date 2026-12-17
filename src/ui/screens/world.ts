// The World section has three levels: the world map (regions), the regional hex map, and the
// location you are standing in (its points of interest). Fights and their aftermath live here too.
import { directionName, hexKey, neighbours } from '../../core/hex.js';
import { availableLinks, cachesHere, currentHex, currentRegion, hexState, hostileCleared, lootCache, moveTo, poiList, startEncounter, useLink, visitPoi } from '../../state/game.js';
import { cluesHere, depositLeft, searchesLeft, searchHere, siteActions, threatHere, useSiteAction } from '../../state/expedition.js';
import { hexAt, regionOf } from '../../systems/world/world.js';
import type { PoiDef as SitePoi } from '../../systems/world/types.js';
import type { PoiKind } from '../../systems/world/types.js';
import { h } from '../dom.js';
import type { Ctx } from '../context.js';
import { renderHexMap, type CellMark, type MapCell } from '../components/hexmap.js';
import type { IconName } from '../components/icons.js';
import { option } from '../components/ui.js';
import { renderAftermath, renderDeath } from './aftermath.js';
import { renderBattle } from './battle.js';
import { renderFight } from './fight.js';
import { renderScene } from './scene.js';

const POI_ICON: Record<PoiKind, IconName> = { encounter: 'compass', resource: 'box', lore: 'book', refuge: 'home', hostile: 'skull', site: 'gear' };

export function renderWorld(ctx: Ctx): HTMLElement {
  const s = ctx.state;
  if (s.dead) return renderDeath(ctx);
  // While something is happening the map stays in view (not tappable) and the action sits underneath it.
  if (s.encounter) return withMap(ctx, renderScene(ctx));
  if (s.fight) return withMap(ctx, renderBattle(ctx));
  if (s.engagement) return withMap(ctx, renderFight(ctx));
  if (s.pendingReport) return withMap(ctx, renderAftermath(ctx));
  return ctx.view.worldView === 'world' ? renderWorldMap(ctx) : renderRegion(ctx);
}

function withMap(ctx: Ctx, action: HTMLElement): HTMLElement {
  const { state: s, content } = ctx;
  const region = currentRegion(s, content)!;
  const hex = currentHex(s, content)!;
  return h('div', { class: 'wv busy' }, h('div', { class: 'wv-map' }, regionMap(ctx, false)), h('div', { class: 'wv-title', title: hex.description }, h('strong', {}, hex.name), h('span', { class: 'wv-sub' }, region.name)), h('div', { class: 'wv-opts wv-action' }, action));
}

/** The map sits at the top and the things you can do sit under it, so both fit on one phone screen. */
function layout(title: string, titleTip: string, note: string | null, map: SVGSVGElement, options: HTMLElement[]): HTMLElement {
  const bar = h('div', { class: 'wv-title', title: titleTip }, h('strong', {}, title), h('span', { class: 'wv-sub' }, titleTip.split('\n')[0] ?? ''));
  return h(
    'div',
    { class: 'wv' },
    h('div', { class: 'wv-map' }, map),
    bar,
    note ? h('p', { class: 'wv-note', role: 'status' }, note) : null,
    h('div', { class: 'wv-opts' }, ...options),
  );
}

function renderWorldMap(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const cells: MapCell[] = [];
  for (const r of content.world.regions) {
    const known = s.world.regions[r.id];
    if (!known) continue;
    cells.push({ coord: r.worldCoord, label: r.name.replace(/^The /, '').split(' ')[0]!, tip: known === 'glimpsed' ? `${r.name} (heard of)` : r.name, style: r.id === s.world.position.region ? 'here' : known === 'glimpsed' ? 'glimpsed' : 'plain' });
  }
  const here = currentRegion(s, content);
  return layout('The world', 'Only the places you have reached, or heard of, are drawn.', null, renderHexMap(cells, 'Known regions of the world', 48), [
    option('Back to the regional map', here ? `You are in ${here.name}.` : null, () => ctx.setView({ worldView: 'region' }), 'compass'),
  ]);
}


/** The regional hex map. When `interactive` is false (during a scene or fight) it is drawn but cannot be tapped. */
function regionMap(ctx: Ctx, interactive: boolean): SVGSVGElement {
  const { state: s, content } = ctx;
  const now = ctx.now();
  const region = currentRegion(s, content)!;
  const here = hexKey(s.world.position.hex);
  const adjacent = new Set(neighbours(s.world.position.hex).map(hexKey));
  const cells: MapCell[] = region.hexes.map((hx) => {
    const k = hexKey(hx.coord);
    const st = hexState(s, content, region.id, hx.coord, now);
    const go = interactive && adjacent.has(k);
    const known = st !== 'unknown';
    const style: MapCell['style'] = k === here ? 'here' : go ? (known ? 'go' : 'unknown') : st;
    const marks: CellMark[] = [];
    const pl = hexAt(content.world, region.id, hx.coord)?.location?.pois ?? [];
    if (known && pl.some((p) => p.kind === 'refuge')) marks.push('refuge');
    if (known && pl.some((p) => p.kind === 'hostile' && !hostileCleared(s, p, now))) marks.push('hostile');
    const dir = go ? directionName(s.world.position.hex, hx.coord) : '';
    const tip = k === here ? `${hx.name}: you are here` : go ? (known ? `Go ${dir}: ${hx.name}` : `Explore ${dir}: an unexplored passage`) : known ? hx.name : 'Unexplored';
    return { coord: hx.coord, label: known ? hx.name.replace(/^The /, '').split(' ')[0]! : '?', tip, style, marks, ...(go ? { onClick: () => ctx.apply(moveTo(s, hx.coord, content), true) } : {}) };
  });
  return renderHexMap(cells, `Map of ${region.name}. Tap a glowing hex to travel. A figure marks where you stand; red marks danger; brass marks home.`);

}

function renderRegion(ctx: Ctx): HTMLElement {
  const { state: s, content } = ctx;
  const now = ctx.now();
  const region = currentRegion(s, content)!;
  const hex = currentHex(s, content)!;

  const map = regionMap(ctx, true);

  // A site that is open takes over the action panel.
  const openSite = view_site(ctx);
  if (openSite) return layout(openSite.name, `${region.name}\n${openSite.description}`, s.note || null, map, siteRows(ctx, openSite));

  // What is here to do.
  const opts: HTMLElement[] = [];
  for (const clue of cluesHere(s, content)) opts.push(h('div', { class: 'opt clue', title: 'A sign about a place nearby.' }, h('span', { class: 'opt-icon' }, '·'), h('span', { class: 'opt-label' }, clue.text)));
  for (const { poi, open } of poiList(s, content, now)) {
    if (poi.kind === 'site') opts.push(option(poi.name, poi.description, () => ctx.setView({ siteOpen: poi.id }), POI_ICON.site));
    else if (poi.kind === 'refuge') opts.push(option(poi.name, poi.description, () => ctx.show('refuge'), POI_ICON.refuge));
    else if (open && poi.kind === 'hostile') opts.push(option(poi.name, `${poi.description} Approach with care.`, () => ctx.apply(startEncounter(s, poi.id, now, content), true), POI_ICON.hostile));
    else if (open) opts.push(option(poi.name, poi.description, () => ctx.apply(visitPoi(s, poi.id, content), true), POI_ICON[poi.kind]));
    else opts.push(h('div', { class: 'opt done', title: poi.kind === 'hostile' ? 'Quiet for now.' : 'Nothing more to do.' }, `${poi.name}: done`));
  }
  const threat = threatHere(s, content, now);
  if (searchesLeft(s, content) > 0 && !s.dead) opts.push(option('Search this place', threat ? 'You cannot search while something is watching you.' : 'Go over it carefully. Each search turns up less.', () => ctx.apply(searchHere(s, content, now), true), 'compass'));
  for (const k of cachesHere(s)) opts.push(option('Belongings left behind', `Whatever ${k.from} was carrying. Take what you can.`, () => ctx.apply(lootCache(s, k.id, content)), 'bag'));
  for (const l of availableLinks(s, content)) opts.push(option(l.label, null, () => ctx.apply(useLink(s, l.id, content), true), 'door'));
  if (Object.keys(s.world.regions).length > 1 || regionOf(content.world, region.id)) opts.push(option('The world map', 'Regions you have reached or heard of.', () => ctx.setView({ worldView: 'world' }), 'map'));

  return layout(hex.name, `${region.name}\n${hex.description}`, s.note || null, map, opts);
}

const view_site = (ctx: Ctx): SitePoi | null => {
  const id = ctx.view.siteOpen;
  if (!id) return null;
  const view = poiList(ctx.state, ctx.content, ctx.now()).find((v) => v.poi.id === id && v.poi.kind === 'site');
  if (!view) {
    ctx.view.siteOpen = null;
    return null;
  }
  return view.poi;
};

/** What can be done at a site. Locked actions stay listed, with what they need: so a find you cannot yet work is not forgotten. */
function siteRows(ctx: Ctx, poi: SitePoi): HTMLElement[] {
  const { state: s, content } = ctx;
  const now = ctx.now();
  const rows: HTMLElement[] = [option('Step back', null, () => ctx.setView({ siteOpen: null }), 'door')];
  for (const v of siteActions(s, content, poi)) {
    const a = v.action;
    const left = depositLeft(s, a);
    const stock = left === null || !a.deposit ? '' : left <= 0 ? 'Nothing left.' : left / a.deposit.total > 0.5 ? 'Plenty left.' : 'Not much left.';
    if (v.status === 'done') {
      rows.push(h('div', { class: 'opt done', title: 'Already done.' }, `${a.label}: done`));
      continue;
    }
    if (v.status === 'exhausted') {
      rows.push(h('div', { class: 'opt done', title: 'Nothing is left to take.' }, `${a.label}: nothing left`));
      continue;
    }
    const locked = v.status !== 'ready';
    const row = option(a.label, [a.tip, stock, locked ? v.hint : ''].filter(Boolean).join(' '), () => (locked ? ctx.say(v.hint) : ctx.apply(useSiteAction(s, poi.id, a.id, content, now), true)), locked ? 'alert' : 'gear');
    if (locked) row.classList.add('locked');
    rows.push(row);
  }
  return rows;
}
