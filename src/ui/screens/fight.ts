// An asynchronous fight, seen from the one who found it: what you are facing, how it looks, what you bring,
// whether to call for help, and whether to fight now or let the clock decide. No turns, no numbers.
import { callForHelp, dangerOf, initiateEncounter, prepareEncounter, setStance, withdrawFromEncounter } from '../../state/game.js';
import { startLiveFight } from '../../state/live.js';
import { canCallForHelp, tierOf } from '../../systems/combat/encounter.js';
import type { Danger, Readied, Stance } from '../../systems/combat/types.js';
import { countOf } from '../../systems/inventory/inventory.js';
import { button, h } from '../dom.js';
import type { Ctx } from '../context.js';
import { icon, itemIcon, type IconName } from '../components/icons.js';
import { ago, badge, duration, page, segmented, tile } from '../components/ui.js';
import { svg } from '../dom.js';
import { backdrop, sprite, spriteForEnemy } from '../world/art.js';

const ABILITY_ICON: Record<string, IconName> = { ambush: 'person', dazzle: 'lamp', brace: 'shield' };
const DANGER_WORDS: Danger[] = ['manageable', 'risky', 'deadly'];

export function renderFight(ctx: Ctx): HTMLElement {
  const { state: s, content, view } = ctx;
  const now = ctx.now();
  const rec = s.encounters[s.engagement!]!;
  const def = content.combats[rec.defId]!;
  const foe = content.enemies[def.enemies[0]!.enemy]!;
  const me = rec.participants.find((p) => p.id === s.character.id)!;
  const danger = dangerOf(s, now, content);
  const wrap = h('div', {});

  const prepare = (readied: Readied): void => ctx.apply(prepareEncounter(s, readied, now, content));
  const readied = me.readied;

  const pic = svg('svg', { viewBox: '0 0 360 150', class: 'arena prep', role: 'img', 'aria-label': foe.name });
  pic.append(backdrop('stone', 360, 150), sprite(spriteForEnemy(def.enemies[0]!.enemy), 250, 140, 110));
  wrap.append(pic);

  // The clock.
  wrap.append(
    h(
      'div',
      { class: 'timer' },
      icon('hourglass'),
      h('div', {}, h('b', {}, 'Settled for you in'), h('span', { 'data-until': String(rec.resolveAt) }, duration(rec.resolveAt - now))),
    ),
  );

  // How it looks.
  const look = page();
  look.append(h('div', { class: 'danger-meter', role: 'img', 'aria-label': danger ? `Danger: ${danger}` : 'Danger unknown' }, ...DANGER_WORDS.map((w) => h('div', { class: danger === w ? `on ${w}` : '' }, w))));
  wrap.append(look);

  // The party.
  const party = h('div', { class: 'party' });
  for (const p of rec.participants) {
    const bits = [p.readied.ability ? content.combat.abilities[p.readied.ability]?.name : null, ...p.readied.items.map((i) => `${content.items[i.item]?.name ?? i.item}${i.qty > 1 ? ` ×${i.qty}` : ''}`)].filter(Boolean);
    party.append(
      h(
        'div',
        { class: 'member' },
        h('div', { class: 'avatar' }, p.name.slice(0, 1)),
        h('div', { class: 'who' }, h('strong', {}, p.id === s.character.id ? `${p.name} (you)` : p.name), h('span', {}, p.status === 'withdrawn' ? 'Has left.' : bits.length ? `Bringing: ${bits.join(', ')}` : 'Going in as they are.')),
        badge(p.status === 'withdrawn' ? 'Left' : 'Ready', p.status === 'withdrawn' ? 'bad' : 'good'),
      ),
    );
  }
  const partyPanel = page(party);

  // What happens if the clock runs out.
  const stance = page();
  stance.append(
    segmented<Stance>(
      [
        { id: 'withdraw_if_outmatched', label: 'Slip away', icon: 'door' },
        { id: 'fight', label: 'Fight on', icon: 'sword' },
      ],
      rec.stance,
      (id) => ctx.apply(setStance(s, id, now, content)),
    )
  );

  // Actions.
  const hasCall = rec.call !== null;
  const canCall = canCallForHelp(rec, content);
  const armed = view.fightArmed && danger === 'deadly';
  const actions = page();
  const tiles = h('div', { class: 'tiles' });
  tiles.append(
    tile('fight', 'sword', armed ? 'Sure?' : 'Fight', '', () => {
      if (danger === 'deadly' && !view.fightArmed) {
        view.fightArmed = true;
        ctx.say('Deadly. Again to confirm');
        return;
      }
      view.fightArmed = false;
      view.fightPanel = null;
      ctx.apply(startLiveFight(s, now, content), true);
    }),
    tile('ability', 'star', 'Ability', readied.ability ? (content.combat.abilities[readied.ability]?.name ?? 'Chosen') : 'Choose one', () => ctx.setView({ fightPanel: view.fightPanel === 'ability' ? null : 'ability' }), { on: view.fightPanel === 'ability' }),
    tile('item', 'flask', 'Item', readied.items.length ? `${readied.items.reduce((n, i) => n + i.qty, 0)} ready` : 'Use a thing', () => ctx.setView({ fightPanel: view.fightPanel === 'item' ? null : 'item' }), { on: view.fightPanel === 'item' }),
    tile('help', 'radio', 'Help', hasCall ? 'On the air' : canCall ? 'Call for backup' : 'Not needed', () => ctx.setView({ fightPanel: view.fightPanel === 'help' ? null : 'help' }), { on: view.fightPanel === 'help', disabled: !canCall && !hasCall }),
    tile('wait', 'hourglass', 'Wait', 'Prepare more', () => {
      view.fightPanel = null;
      ctx.say('Waiting');
    }),
  );
  actions.append(tiles);

  // The panel opened by a tile.
  if (view.fightPanel === 'ability') actions.append(abilityPanel(ctx, me.tags, readied, prepare));
  if (view.fightPanel === 'item') actions.append(itemPanel(ctx, readied, prepare));
  if (view.fightPanel === 'help') actions.append(helpPanel(ctx, foe.name, def.title, canCall));
  wrap.append(actions, partyPanel, stance);

  wrap.append(
    button('linkish', () => {
      const decided = setStance(s, 'fight', now, content);
      view.fightPanel = null;
      ctx.apply(decided.ok ? initiateEncounter(decided.state, now, content) : decided, true);
    }, 'Leave it to chance: settle it now without playing it'),
    button('linkish', () => {
      view.fightPanel = null;
      view.fightArmed = false;
      ctx.apply(withdrawFromEncounter(s, now, content));
    }, 'Back away and leave it'),
  );
  return wrap;
}

function pickRow(ic: IconName, name: string, detail: string, on: boolean, onClick: () => void): HTMLButtonElement {
  const b = button(`pick${on ? ' on' : ''}`, onClick, icon(ic), h('span', { class: 'pick-text' }, h('strong', {}, name), h('span', { class: 'desc' }, detail)), h('span', { class: 'tick' }, icon('check')));
  b.setAttribute('aria-pressed', String(on));
  return b;
}

function abilityPanel(ctx: Ctx, tags: string[], readied: Readied, prepare: (r: Readied) => void): HTMLElement {
  const sheet = h('div', { class: 'sheet' });
  const mine = Object.values(ctx.content.combat.abilities).filter((a) => a.requires.every((t) => tags.includes(t)));
  for (const a of mine) {
    const on = readied.ability === a.id;
    sheet.append(pickRow(ABILITY_ICON[a.id] ?? 'star', a.name, a.description, on, () => prepare({ ability: on ? null : a.id, items: readied.items })));
  }
  return sheet;
}

function itemPanel(ctx: Ctx, readied: Readied, prepare: (r: Readied) => void): HTMLElement {
  const { content, state: s } = ctx;
  const sheet = h('div', { class: 'sheet' });
  const usable = Object.keys(content.combat.itemPower).filter((id) => countOf(s.character, id) > 0);
  const readyQty = (id: string): number => readied.items.find((i) => i.item === id)?.qty ?? 0;
  const set = (id: string, qty: number): void => prepare({ ability: readied.ability, items: [...readied.items.filter((i) => i.item !== id), ...(qty > 0 ? [{ item: id, qty }] : [])] });
  for (const id of usable) {
    const def = content.items[id]!;
    const have = countOf(s.character, id);
    const q = readyQty(id);
    const row = h('div', { class: `pick${q > 0 ? ' on' : ''}` }, icon(itemIcon(def)), h('span', { class: 'pick-text' }, h('strong', {}, def.name), h('span', { class: 'desc' }, def.description)));
    const dec = button('', () => set(id, q - 1), '−');
    const inc = button('', () => set(id, Math.min(have, q + 1)), '+');
    dec.setAttribute('aria-label', `Bring one fewer ${def.name}`);
    inc.setAttribute('aria-label', `Bring one more ${def.name}`);
    row.append(h('span', { class: 'stepper' }, dec, h('b', {}, String(q)), inc));
    sheet.append(row);
  }
  return sheet;
}

function helpPanel(ctx: Ctx, foeName: string, title: string, canCall: boolean): HTMLElement {
  const { state: s, content, view } = ctx;
  const rec = s.encounters[s.engagement!]!;
  const sheet = h('div', { class: 'sheet' });
  if (rec.call) {
    sheet.append(h('div', { class: 'onair' }, icon('radio'), h('div', {}, h('strong', {}, 'On the air'), h('p', {}, `“${rec.call.text}”`), h('span', { class: 'desc' }, `Sent ${ago(ctx.now() - rec.call.raisedAt)}. Nobody has come yet. Whoever hears it has to travel here.`))));
    return sheet;
  }
  if (!canCall) return sheet;
  const input = h('input', { class: 'field', type: 'text', maxlength: '120', 'aria-label': 'What to say on the radio' });
  input.value = view.callText ?? `${foeName} at ${title.toLowerCase()}. Need hands.`;
  input.addEventListener('input', () => {
    view.callText = input.value;
  });
  sheet.append(input, button('btn', () => ctx.apply(callForHelp(s, input.value.trim() || `${foeName}. Need hands.`, ctx.now(), content)), icon('radio'), h('span', {}, 'Send the call')));
  return sheet;
}
