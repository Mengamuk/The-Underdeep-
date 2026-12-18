// The fight. Dense and tactical on purpose: both sides, what the creature is about to do, what you can do about it.
// Nothing is narrated. What happened is shown: the creature shakes, you flinch, the screen flashes.
import { fightAction, whyNot } from '../../state/live.js';
import { conditionPips, FIGHT_ITEMS } from '../../systems/battle/battle.js';
import type { BattleAction, Intent } from '../../systems/battle/types.js';
import { currentHex } from '../../state/game.js';
import { countOf } from '../../systems/inventory/inventory.js';
import { characterTags } from '../../systems/character/character.js';
import * as Inv from '../../systems/inventory/inventory.js';
import { svg, h, button } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon, itemIcon, type IconName } from '../components/icons.js';
import { backdrop, lookOf, sprite, spriteForEnemy } from '../world/art.js';

const INTENT_ICON: Record<Intent, IconName> = { charge: 'rush', lunge: 'claw', stalk: 'eye', guard: 'shield', ambush: 'alert', frenzy: 'burst', retreat: 'door' };
const DANGEROUS: Intent[] = ['charge', 'lunge', 'frenzy', 'ambush'];

const FIGURE = '<circle cx="50" cy="26" r="11" fill="#e0c9a0"/><path d="M30 100V56q0-16 20-16t20 16v44z" fill="#4a6a4a"/><path d="M30 60h40" stroke="#2d2012" stroke-width="3"/><path d="M38 100V76 M62 100V76" stroke="#2d2012" stroke-width="5"/>';

function arena(ctx: Ctx): SVGSVGElement {
  const { state: s, content } = ctx;
  const f = s.fight!;
  const hex = currentHex(s, content);
  const look = lookOf({ pois: (hex?.location?.pois ?? []).map((p) => p.id), salvage: (hex?.salvage ?? []).map((x) => x.item) });
  const evs = f.events.map((e) => e.t);
  const heavy = f.events.some((e) => e.t === 'hurt' && e.heavy);
  const el = svg('svg', { viewBox: '0 0 360 200', class: 'arena', role: 'img', 'aria-label': content.enemies[f.enemyId]?.name ?? 'Fight', 'data-ev': `${evs.join(' ')}${heavy ? ' heavy' : ''}${f.ambushed ? ' ambushed' : ''}` });
  el.append(backdrop(look, 360, 200));
  const close = f.distance === 'close';
  const px = close ? 138 : 72;
  const ex = close ? 226 : 290;
  const tags = characterTags(s.character, content);
  const me = svg('g', { class: 'fighter me' });
  const fig = svg('g', { transform: `translate(${px - 36} ${176 - 72}) scale(.72)` });
  fig.innerHTML = FIGURE;
  me.append(fig);
  if (tags.has('lamp')) me.append(svg('circle', { cx: String(px + 24), cy: '120', r: '5', class: 'lamp-glow' }));
  if (tags.has('blade')) me.append(svg('path', { d: `M${px + 22} 128l16-18`, class: 'blade' }));
  if (f.dazzled > 0 || f.stunned > 0) el.setAttribute('data-foe', `${f.dazzled > 0 ? 'blind ' : ''}${f.stunned > 0 ? 'reel' : ''}`);
  const foe = svg('g', { class: 'fighter foe' });
  foe.append(sprite(spriteForEnemy(f.enemyId), ex, 178, 118));
  el.append(me, foe);
  // What it is about to do, as a symbol over its head.
  const bub = svg('g', { class: `intent ${f.intent}${DANGEROUS.includes(f.intent) ? ' hot' : ''}`, transform: `translate(${ex - 16} 14)` });
  bub.append(svg('circle', { cx: '16', cy: '16', r: '17' }));
  const ic = icon(INTENT_ICON[f.intent]);
  ic.setAttribute('x', '6');
  ic.setAttribute('y', '6');
  ic.setAttribute('width', '20');
  ic.setAttribute('height', '20');
  bub.append(ic);
  const bt = svg('title', {});
  bt.textContent = f.intent;
  bub.append(bt);
  el.append(bub);
  // Its condition, in four pips.
  const pips = conditionPips(f);
  for (let i = 0; i < 4; i++) el.append(svg('rect', { class: `foe-pip${i < pips ? ' on' : ''}`, x: String(ex - 30 + i * 16), y: '186', width: '13', height: '6', rx: '2' }));
  return el;
}

export function renderBattle(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const f = s.fight!;
  const wrap = h('div', { class: 'battle' });
  wrap.append(arena(ctx));

  // Statuses on the creature, and the distance between you.
  const stat = h('div', { class: 'stat-row' });
  if (f.ambushed) stat.append(h('span', { class: 'bst bad', title: 'Ambushed' }, icon('alert')));
  if (f.dazzled > 0) stat.append(h('span', { class: 'bst good', title: 'Blinded' }, icon('eye'), h('b', {}, '×')));
  if (f.stunned > 0) stat.append(h('span', { class: 'bst good', title: 'Reeling' }, icon('burst')));
  stat.append(h('span', { class: 'bst', title: f.distance === 'close' ? 'Close' : 'At a distance' }, icon(f.distance === 'close' ? 'sword' : 'compass')));

  // You: health in hearts, injuries as marks.
  const hp = s.character.health;
  const hearts = Math.ceil(hp.max / 2);
  const full = Math.ceil(hp.current / 2);
  const mine = h('div', { class: 'me-row' });
  const bar = h('div', { class: `hearts${hp.current <= hp.max * 0.35 ? ' crit' : ''}`, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(hp.max), 'aria-valuenow': String(hp.current), 'aria-label': 'Health' });
  for (let i = 0; i < hearts; i++) bar.append(h('i', { class: i < full ? 'on' : '' }));
  mine.append(bar);
  const inj = h('div', { class: 'injs' });
  for (const i of s.character.injuries) inj.append(h('span', { class: `inj${i.stabilized ? ' bound' : ''}`, title: content.injuries[i.id]?.name ?? i.id }, icon(content.injuries[i.id]?.bleed ? 'drop' : 'cross')));
  mine.append(inj);
  const gear = h('div', { class: 'gear-mini' });
  for (const it of Inv.equipped(s.character)) gear.append(h('span', { class: 'gm', title: content.items[it.itemId]?.name ?? '' }, icon(itemIcon(content.items[it.itemId]!))));
  mine.append(gear);
  wrap.append(h('div', { class: 'tact-top' }, stat, mine));

  const act = (a: BattleAction): void => ctx.apply(fightAction(s, a, ctx.now(), content), true);
  const tryIt = (a: BattleAction): void => {
    const why = whyNot(s, a, content);
    if (why) ctx.say(why.length > 28 ? 'Not now' : why);
    else act(a);
  };
  const btn = (ic: IconName, label: string, a: BattleAction, tone = ''): HTMLButtonElement => {
    const off = whyNot(s, a, content) !== null;
    const b = button(`tbtn ${tone}${off ? ' off' : ''}`, () => tryIt(a), icon(ic), h('span', {}, label));
    b.setAttribute('aria-label', label);
    return b;
  };
  const close = f.distance === 'close';
  wrap.append(h('div', { class: 'tact-acts' }, btn('sword', 'Strike', { kind: 'attack' }, 'hit'), btn('shield', 'Brace', { kind: 'defend' }), btn(close ? 'back' : 'rush', close ? 'Back off' : 'Close in', { kind: 'reposition' }), btn('door', 'Flee', { kind: 'escape' })));

  const items = h('div', { class: 'tact-items' });
  for (const id of FIGHT_ITEMS) {
    const def = content.items[id];
    if (!def) continue;
    const n = countOf(s.character, id);
    const a: BattleAction = { kind: 'item', item: id };
    const b = button(`titem${n === 0 || whyNot(s, a, content) !== null ? ' off' : ''}`, () => tryIt(a), icon(itemIcon(def)), h('b', {}, `×${n}`));
    b.setAttribute('aria-label', def.name);
    b.setAttribute('title', def.name);
    items.append(b);
  }
  void view;
  wrap.append(items);
  return wrap;
}
