// The owner's menu, for beta-testing the simulation: skip time, add or clear bots, watch what they do.
// This is a convenience for one person, not security. The game runs entirely in the browser, so anyone who
// reads the source could unlock it. A real lock needs a server. Change OWNER_PASSPHRASE before sharing a build.
import { button, h } from './dom.js';
import { icon } from './components/icons.js';
import { duration } from './components/ui.js';
import type { Content, GameState, StepResult } from '../state/types.js';
import { addBots, removeBots, skipTime, wakeBots } from '../state/sim.js';

export const OWNER_PASSPHRASE = 'underdeep-owner';
export const OWNER_FLAG = 'underdeep.owner';
const MIN = 60_000;
const HOUR = 60 * MIN;

/** Opened with `#owner=<passphrase>` in the address, or unlocked once on this device. */
export const ownerFromAddress = (): boolean => typeof location !== 'undefined' && location.hash === `#owner=${OWNER_PASSPHRASE}`;

export type SimStep = (s: GameState, nowMs: number) => StepResult;

export function renderUnlock(onTry: (phrase: string) => boolean, close: () => void): HTMLElement {
  const input = h('input', { type: 'password', class: 'owner-input', placeholder: 'Passphrase', 'aria-label': 'Owner passphrase', autocomplete: 'off' }) as HTMLInputElement;
  const note = h('p', { class: 'st-faint' }, 'Owner access.');
  const go = (): void => {
    if (!onTry(input.value)) note.textContent = 'That is not it.';
  };
  input.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Enter') go();
  });
  return h('div', { class: 'admin', role: 'dialog', 'aria-label': 'Owner access' }, h('div', { class: 'admin-head' }, h('strong', {}, 'Owner'), button('x', close, icon('back'))), input, button('opt-main', go, h('span', { class: 'opt-label' }, 'Unlock')), note);
}

export function renderAdmin(state: GameState, content: Content, nowMs: number, run: (step: SimStep) => void, close: () => void): HTMLElement {
  const box = h('div', { class: 'admin', role: 'dialog', 'aria-label': 'Owner menu: simulation' });
  box.append(h('div', { class: 'admin-head' }, h('strong', {}, 'Simulation (owner)'), button('x', close, icon('back'))));

  const row = (title: string, tip: string, ...buttons: HTMLElement[]): HTMLElement => h('div', { class: 'admin-row', title: tip }, h('span', {}, title), h('div', { class: 'admin-btns' }, ...buttons));
  const skip = (label: string, ms: number): HTMLElement => {
    const b = button('mini', () => run((s) => skipTime(s, ms)), label);
    b.setAttribute('title', `Let ${label} of game time pass at once: the Refuge, the bots and the search cooldowns all catch up.`);
    return b;
  };
  box.append(row('Skip time', 'Everything that runs on real time catches up as if this much time had passed.', skip('10 min', 10 * MIN), skip('1 h', HOUR), skip('6 h', 6 * HOUR), skip('24 h', 24 * HOUR)));
  box.append(row(`Bots (${state.bots.list.length})`, 'Simulated explorers. They pause like people, garrison, search and need beds.', button('mini', () => run((s, t) => addBots(s, 1, t)), '+1'), button('mini', () => run((s, t) => addBots(s, 3, t)), '+3'), button('mini', () => run((s, t) => wakeBots(s, t)), 'Wake'), button('mini', () => run((s) => removeBots(s)), 'Clear')));

  const list = h('ul', { class: 'admin-list' });
  for (const b of state.bots.list) {
    const where = b.task === 'trip' ? 'out searching' : b.task === 'post' ? 'at a post' : state.refuge.beds.includes(b.id) ? 'in a bed' : 'at camp';
    list.append(h('li', {}, h('b', {}, b.name), h('span', {}, `${where}, next in ${b.nextAt <= nowMs ? 'now' : duration(b.nextAt - nowMs)}`)));
  }
  if (!state.bots.list.length) list.append(h('li', {}, h('span', {}, 'No bots yet.')));
  box.append(list);

  const log = h('ul', { class: 'admin-log' });
  for (const e of state.bots.log.slice(-8).reverse()) log.append(h('li', {}, h('time', {}, `${duration(Math.max(0, nowMs - e.at))} ago`), ` ${e.text}`));
  box.append(h('p', { class: 'st-faint' }, 'Recent'), log);
  const r = state.refuge;
  box.append(h('p', { class: 'st-faint' }, `Refuge clock ${r.clock} ticks (${duration(content.refuge.tickMs)} each). Beds ${r.beds.length}. Stores: ${r.storage.map((i) => `${i.quantity} ${i.itemId}`).join(', ') || 'empty'}.`));
  return box;
}
