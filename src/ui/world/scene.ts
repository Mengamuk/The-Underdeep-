// The place you are standing in, drawn as a picture. Everything you can do here is an object in it:
// tap the rubble to search, the creature to face it, the dome to work it. What an object needs is shown as the tool, not a sentence.
import { cachesHere, availableLinks, currentHex, lootCache, poiList, startEncounter, useLink, visitPoi } from '../../state/game.js';
import { SEARCH_COOLDOWN_MS, cluesHere, depositLeft, searchHere, searchWait, siteActions, threatHere, useSiteAction } from '../../state/expedition.js';
import type { ActionView } from '../../systems/interact/interact.js';
import type { Cond } from '../../core/cond.js';
import type { PoiDef } from '../../systems/world/types.js';
import { svg, h, button } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon, itemIcon, TOOL_ICON, type IconName } from '../components/icons.js';
import { duration } from '../components/ui.js';
import { backdrop, lookOf, sprite, spriteForEnemy, spriteForPoi } from './art.js';

const W = 360;
const H = 220;
const BASE = 188;

interface Obj {
  id: string;
  art: string;
  title: string;
  onTap: () => void;
  big?: boolean;
  danger?: boolean;
  dim?: boolean;
  /** The tool or trait it needs and you lack, drawn as an icon on the object. */
  needs?: IconName | null;
  locked?: boolean;
  pips?: { left: number; total: number } | null;
  glow?: boolean;
  tiny?: boolean;
  /** One line on what tapping it does, shown in the key under the scene and as its tooltip. */
  tip: string;
}

/** The icon for what a requirement asks for. */
function needIcon(conds: Cond[] | undefined, consume?: { item: string }[], content?: Ctx['content']): IconName | null {
  for (const c of conds ?? []) {
    if ('tag' in c && TOOL_ICON[c.tag]) return TOOL_ICON[c.tag]!;
    if ('trait' in c) return 'eye';
    if ('any' in c) {
      const r = needIcon(c.any);
      if (r) return r;
    }
  }
  const it = consume?.[0];
  if (it && content?.items[it.item]) return itemIcon(content.items[it.item]!);
  return null;
}

function actionNeed(v: ActionView, ctx: Ctx): IconName | null {
  const r = v.action.req;
  return r ? needIcon(r.need, r.consume, ctx.content) ?? needIcon(r.any, r.consume, ctx.content) : null;
}

export function actionIcon(v: ActionView, ctx: Ctx): IconName {
  const a = v.action;
  if (a.yields?.[0]) return itemIcon(ctx.content.items[a.yields[0].item]!);
  if (a.grants) return 'trait';
  if (a.setsStage || a.change) return 'gear';
  return actionNeed(v, ctx) ?? 'compass';
}

function siteObj(ctx: Ctx, poi: PoiDef, threat: boolean): Obj {
  const views = siteActions(ctx.state, ctx.content, poi);
  const live = views.filter((v) => v.status !== 'done' && v.status !== 'exhausted');
  const ready = live.some((v) => v.status === 'ready');
  const first = live.find((v) => v.status === 'locked');
  const dep = views.map((v) => v.action).find((a) => a.deposit && (depositLeft(ctx.state, a) ?? 0) > 0);
  return {
    id: poi.id,
    art: spriteForPoi(poi.id),
    title: poi.name,
    tip: live.length === 0 ? 'Nothing more to do here.' : ready ? 'Tap to see what you can do here. Some actions need a tool or a trait.' : 'Tap to see what it needs. Something you carry, or know, would open it.',
    big: true,
    dim: live.length === 0,
    locked: threat || (!ready && live.length > 0),
    needs: !threat && !ready && first ? actionNeed(first, ctx) : null,
    pips: dep?.deposit ? { left: depositLeft(ctx.state, dep) ?? 0, total: dep.deposit.total } : null,
    glow: ready && !threat,
    onTap: () => ctx.setView({ selected: ctx.view.selected === poi.id ? null : poi.id }),
  };
}

/** Everything in this hex that can be tapped. */
function objects(ctx: Ctx): Obj[] {
  const { state: s, content } = ctx;
  const now = ctx.now();
  const threat = threatHere(s, content, now);
  const out: Obj[] = [];
  for (const { poi, open } of poiList(s, content, now)) {
    if (poi.kind === 'hostile') {
      if (!open) continue;
      const enemy = content.combats[poi.combatId!]?.enemies[0]?.enemy ?? 'gnawling';
      out.push({ id: poi.id, art: spriteForEnemy(enemy), title: content.enemies[enemy]?.name ?? 'Creature', tip: 'Face it. You can prepare first, call for help on the radio, or start the fight.', big: true, danger: true, onTap: () => ctx.apply(startEncounter(s, poi.id, now, content), true) });
    } else if (poi.kind === 'site') out.push(siteObj(ctx, poi, !!threat));
    else if (poi.kind === 'refuge') out.push({ id: poi.id, art: 'door', title: poi.name, tip: 'Go through the door into the Refuge.', glow: true, onTap: () => ctx.show('refuge') });
    else if (open) out.push({ id: poi.id, art: spriteForPoi(poi.id), title: poi.name, tip: 'Go and look at it.', glow: !threat, locked: !!threat, onTap: () => (threat ? ctx.say('Not yet') : ctx.apply(visitPoi(s, poi.id, content), true)) });
  }
  const hex = currentHex(s, content);
  if (hex && (hex.salvage || hex.reveals)) {
    const wait = searchWait(s, content, now) ?? 0;
    const ready = wait === 0;
    out.push({
      id: 'search',
      art: ready ? 'rubble' : 'searched',
      title: 'Search',
      tip: ready
        ? `Look through the rubble for scraps. It takes no time, but this spot then needs ${SEARCH_COOLDOWN_MS / 3600_000} hours before it can be searched again.`
        : `Searched a moment ago. Ready again in ${duration(wait)}.`,
      dim: !ready,
      locked: !!threat && ready,
      glow: ready && !threat,
      onTap: () => ctx.apply(searchHere(s, content, now), true),
    });
  }
  for (const k of cachesHere(s)) out.push({ id: k.id, art: 'cache', title: 'Belongings', tip: 'Take what you can carry from a fallen explorer\'s belongings.', glow: true, onTap: () => ctx.apply(lootCache(s, k.id, content)) });
  for (const l of availableLinks(s, content)) out.push({ id: l.id, art: 'hatch', title: l.label, tip: `Take the way through to another region: ${l.label.toLowerCase()}.`, glow: true, onTap: () => ctx.apply(useLink(s, l.id, content), true) });
  for (const c of cluesHere(s, content)) out.push({ id: `clue:${c.id}`, art: 'sign', title: c.text, tip: c.text, tiny: true, glow: true, onTap: () => ctx.setView({ selected: ctx.view.selected === `clue:${c.id}` ? null : `clue:${c.id}` }) });
  // The creature stands in the middle of the scene.
  const i = out.findIndex((o) => o.danger);
  if (i > 0) out.splice(Math.floor(out.length / 2), 0, ...out.splice(i, 1));
  return out;
}

/** A short key under the scene: what each thing here does when you tap it. */
export function renderKey(ctx: Ctx): HTMLElement {
  const key = h('ul', { class: 'scene-key', 'aria-label': 'What you can do here' });
  for (const o of objects(ctx)) key.append(h('li', { class: o.danger ? 'danger' : '' }, h('b', {}, o.title.length > 28 ? 'A sign' : o.title), h('span', {}, o.tip)));
  return key;
}

export function renderScene(ctx: Ctx): SVGSVGElement {
  const { state: s, content } = ctx;
  const hex = currentHex(s, content)!;
  const poiIds = (hex.location?.pois ?? []).map((p) => p.id);
  const look = lookOf({ pois: poiIds, salvage: (hex.salvage ?? []).map((x) => x.item) });
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'scene', role: 'group', 'aria-label': hex.name });
  el.append(backdrop(look, W, H));
  const list = objects(ctx);
  const body = list.filter((o) => !o.tiny);
  const size = body.length <= 2 ? 112 : body.length === 3 ? 96 : body.length === 4 ? 80 : 68;
  body.forEach((o, i) => {
    const x = ((i + 1) * W) / (body.length + 1);
    const g = svg('g', { class: `obj${o.danger ? ' danger' : ''}${o.dim ? ' dim' : ''}${o.glow ? ' glow' : ''}${ctx.view.selected === o.id ? ' sel' : ''}`, role: 'button', tabindex: '0', 'aria-label': o.title });
    const t = svg('title', {});
    t.textContent = `${o.title}. ${o.tip}`;
    g.append(t);
    if (o.glow || o.danger) g.append(svg('ellipse', { class: 'halo', cx: String(x), cy: String(BASE - size * 0.3), rx: String(size * 0.58), ry: String(size * 0.5) }));
    g.append(sprite(o.art, x, BASE, size));
    if (o.locked) {
      const lock = svg('g', { class: 'badge lock', transform: `translate(${x - 11} ${BASE - size * 0.62})` });
      lock.append(svg('circle', { cx: '11', cy: '11', r: '12' }));
      const p = svg('path', { d: 'M6 11h10v7H6z M8 11V8a3 3 0 0 1 6 0v3', class: 'bi' });
      lock.append(p);
      g.append(lock);
    }
    if (o.needs) {
      const nb = svg('g', { class: 'badge need', transform: `translate(${x + size * 0.18} ${BASE - size * 0.98})` });
      nb.append(svg('circle', { cx: '11', cy: '11', r: '13' }));
      const ic = icon(o.needs);
      ic.setAttribute('x', '3');
      ic.setAttribute('y', '3');
      ic.setAttribute('width', '16');
      ic.setAttribute('height', '16');
      nb.append(ic);
      g.append(nb);
    }
    if (o.pips) {
      const n = Math.max(1, Math.min(6, o.pips.total));
      for (let k = 0; k < n; k++) g.append(svg('circle', { class: `pip${k < Math.min(n, o.pips.left) ? ' on' : ''}`, cx: String(x - ((n - 1) * 6) + k * 12), cy: String(BASE + 12), r: '3.4' }));
    }
    const tap = (): void => o.onTap();
    g.addEventListener('click', tap);
    g.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') tap();
    });
    el.append(g);
  });
  // Signs float near the top, small.
  list.filter((o) => o.tiny).forEach((o, i) => {
    const g = svg('g', { class: `obj sign${ctx.view.selected === o.id ? ' sel' : ''}`, role: 'button', tabindex: '0', 'aria-label': 'A sign' });
    g.append(sprite(o.art, 30 + i * 34, 52, 26));
    g.addEventListener('click', () => o.onTap());
    el.append(g);
  });
  return el;
}

/** The little panel under the scene when a site (or a sign) is selected. Icon buttons, never a list of sentences. */
export function renderPopover(ctx: Ctx): HTMLElement | null {
  const id = ctx.view.selected;
  if (!id) return null;
  const { state: s, content } = ctx;
  if (id.startsWith('clue:')) {
    const c = cluesHere(s, content).find((x) => `clue:${x.id}` === id);
    return c ? h('div', { class: 'pop sign-line' }, icon('eye'), h('span', {}, c.text)) : null;
  }
  const poi = poiList(s, content, ctx.now()).find((v) => v.poi.id === id && v.poi.kind === 'site')?.poi;
  if (!poi) return null;
  const threat = !!threatHere(s, content, ctx.now());
  const pop = h('div', { class: 'pop' }, h('div', { class: 'pop-head' }, h('strong', {}, poi.name), button('x', () => ctx.setView({ selected: null }), icon('back'))));
  const row = h('div', { class: 'acts' });
  for (const v of siteActions(s, content, poi)) {
    const a = v.action;
    const done = v.status === 'done' || v.status === 'exhausted';
    const locked = v.status === 'locked' || v.status === 'staged' || threat;
    const need = v.status === 'locked' ? actionNeed(v, ctx) : null;
    const b = button(`act${done ? ' done' : ''}${locked ? ' locked' : ''}`, () => {
      if (done) return;
      if (threat) return ctx.say('Not yet');
      if (locked) return ctx.say(v.hint);
      ctx.apply(useSiteAction(s, poi.id, a.id, content, ctx.now()), true);
    }, h('span', { class: 'act-ic' }, icon(done ? 'check' : actionIcon(v, ctx))), h('span', { class: 'act-l' }, a.label));
    b.setAttribute('title', a.tip);
    if (need) b.append(h('span', { class: 'act-need' }, icon(need)));
    else if (locked) b.append(h('span', { class: 'act-need' }, icon('lock')));
    const left = depositLeft(s, a);
    if (a.deposit && left !== null && !done) {
      const pips = h('span', { class: 'act-pips' });
      for (let k = 0; k < Math.min(6, a.deposit.total); k++) pips.append(h('i', { class: k < left ? 'on' : '' }));
      b.append(pips);
    }
    row.append(b);
  }
  pop.append(row);
  return pop;
}
