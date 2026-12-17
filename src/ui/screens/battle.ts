// The fight itself. The enemy's intention is shown before it lands; you choose; the result is shown at once.
import { fightAction, whyNot } from '../../state/live.js';
import { conditionWords, FIGHT_ITEMS } from '../../systems/battle/battle.js';
import type { BattleAction, Intent } from '../../systems/battle/types.js';
import { countOf } from '../../systems/inventory/inventory.js';
import { button, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon, itemIcon, type IconName } from '../components/icons.js';
import { injuryState, healthBar } from '../components/vitals.js';
import { badge, faint, heading, page, tile } from '../components/ui.js';

const INTENT_ICON: Record<Intent, IconName> = { charge: 'alert', lunge: 'alert', stalk: 'compass', guard: 'shield', ambush: 'skull', frenzy: 'flame', retreat: 'door' };
const INTENT_TAG: Record<Intent, string> = { charge: 'Charging', lunge: 'Lunging', stalk: 'Circling', guard: 'On guard', ambush: 'Waiting', frenzy: 'Frenzied', retreat: 'Breaking off' };
const CONDITION_PCT: Record<string, number> = { unhurt: 100, hurt: 70, 'badly hurt': 40, 'barely standing': 15 };

export function renderBattle(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const f = s.fight!;
  const foe = content.enemies[f.enemyId]!;
  const live = content.live[f.enemyId]!;
  const wrap = h('div', { class: 'battle' });
  const cond = conditionWords(f);

  // The enemy: who, how it is, and what it is about to do.
  const enemyHp = h('div', { class: 'hp foe', role: 'img', 'aria-label': `The ${foe.name.toLowerCase()} is ${cond}` });
  const fill = h('div', { class: 'hp-fill' });
  fill.style.width = `${CONDITION_PCT[cond] ?? 100}%`;
  enemyHp.append(h('div', { class: 'hp-track' }, fill), h('b', {}, cond));
  const statuses: Node[] = [];
  if (f.dazzled > 0) statuses.push(badge('Blinded', 'good'));
  if (f.stunned > 0) statuses.push(badge('Reeling', 'good'));
  const intent = h('div', { class: `intent ${f.intent}` }, icon(INTENT_ICON[f.intent]), h('div', {}, h('b', {}, INTENT_TAG[f.intent]), h('span', {}, live.tell[f.intent])));
  wrap.append(
    page(
      h('div', { class: 'foe-head', title: foe.description }, icon('skull'), h('strong', {}, foe.name), h('span', {}, `Round ${f.round}`)),
      enemyHp,
      h('div', { class: 'status-row' }, ...statuses),
      intent,
      h('div', { class: `range ${f.distance}`, title: f.distance === 'close' ? 'Within reach of one another.' : 'Out of reach. Neither of you can strike.' }, h('span', {}, 'You'), h('i', {}), h('span', {}, foe.name.split(' ').pop()!), h('em', {}, f.distance === 'close' ? 'Close' : 'At a distance')),
    ),
  );

  // What you can do.
  const act = (a: BattleAction): void => {
    view.fightPanel = null;
    ctx.apply(fightAction(s, a, ctx.now(), content), true);
  };
  const tryIt = (a: BattleAction): void => {
    const why = whyNot(s, a, content);
    if (why) ctx.say(why);
    else act(a);
  };
  const dis = (a: BattleAction): { disabled: boolean } => ({ disabled: whyNot(s, a, content) !== null });
  const tiles = h('div', { class: 'tiles five' });
  tiles.append(
    tile('fight', 'sword', 'Attack', 'Strike it', () => tryIt({ kind: 'attack' }), dis({ kind: 'attack' })),
    tile('ability', 'shield', 'Defend', 'Brace', () => tryIt({ kind: 'defend' })),
    tile('wait', 'compass', f.distance === 'close' ? 'Back off' : 'Close in', 'Move', () => tryIt({ kind: 'reposition' })),
    tile('item', 'flask', 'Item', 'Use a thing', () => ctx.setView({ fightPanel: view.fightPanel === 'item' ? null : 'item' }), { on: view.fightPanel === 'item' }),
    tile('help', 'door', 'Escape', 'Break away', () => tryIt({ kind: 'escape' }), dis({ kind: 'escape' })),
  );
  const actions = page(tiles);
  if (view.fightPanel === 'item') {
    const sheet = h('div', { class: 'sheet' });
    const usable = FIGHT_ITEMS.filter((id) => countOf(s.character, id) > 0 && content.items[id]);
    for (const id of usable) {
      const def = content.items[id]!;
      const a: BattleAction = { kind: 'item', item: id };
      const why = whyNot(s, a, content);
      const b = button(`pick${why ? ' off' : ''}`, () => (why ? ctx.say(why) : act(a)), icon(itemIcon(def)), h('span', { class: 'pick-text' }, h('strong', {}, `${def.name} ×${countOf(s.character, id)}`), h('span', { class: 'desc' }, why ?? def.description)));
      sheet.append(b);
    }
    if (usable.length === 0) sheet.append(faint('You have nothing here that would help.'));
    actions.append(sheet);
  }
  wrap.append(actions);
  // You.
  const me = page(healthBar(s.character));
  if (s.character.injuries.length) {
    const chips = h('div', { class: 'chips-wrap' });
    for (const inj of s.character.injuries) chips.append(badge(`${content.injuries[inj.id]?.name ?? inj.id} · ${injuryState(inj, content)}`, inj.stabilized ? 'cool' : 'wait'));
    me.append(chips);
  }
  wrap.append(me);


  // What just happened.
  if (f.log.length) wrap.append(page(h('ul', { class: 'log' }, ...f.log.map((l) => h('li', {}, l)))));
  return wrap;
}
