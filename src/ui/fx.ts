// Visual feedback. The engine changes state; this works out what the player should SEE change between two states
// (things gained, a hit taken, an injury, a trait), so nothing has to be told in sentences.
import type { Content, GameState } from '../state/types.js';
import { countOf } from '../systems/inventory/inventory.js';
import { h } from './dom.js';
import { icon, itemIcon, type IconName } from './components/icons.js';

export type Fx =
  | { k: 'gain'; item: string; qty: number }
  | { k: 'lose'; item: string }
  | { k: 'hurt'; heavy: boolean }
  | { k: 'injury'; id: string }
  | { k: 'trait'; id: string }
  | { k: 'codex' }
  | { k: 'dust' };

const sum = (o: Record<string, number>): number => Object.values(o).reduce((n, v) => n + v, 0);

export function diffFx(a: GameState, b: GameState, content: Content): Fx[] {
  const out: Fx[] = [];
  const ids = new Set(Object.keys(content.items));
  let gained = false;
  for (const id of ids) {
    const d = countOf(b.character, id) - countOf(a.character, id);
    if (d > 0) {
      out.push({ k: 'gain', item: id, qty: d });
      gained = true;
    }
  }
  const lost = b.character.health.current < a.character.health.current;
  if (lost) out.push({ k: 'hurt', heavy: a.character.health.current - b.character.health.current >= 3 });
  for (const i of b.character.injuries) if (!a.character.injuries.some((x) => x.id === i.id)) out.push({ k: 'injury', id: i.id });
  for (const t of b.character.traits) if (t.revealed && !a.character.traits.some((x) => x.id === t.id)) out.push({ k: 'trait', id: t.id });
  if (b.codex.length > a.codex.length) out.push({ k: 'codex' });
  if (sum(b.world.searched) > sum(a.world.searched) && !gained && !b.fight && !lost) out.push({ k: 'dust' });
  return out;
}

/** The floating overlay. Each piece animates once and removes itself. */
export function renderFx(list: Fx[], content: Content): HTMLElement | null {
  if (list.length === 0) return null;
  const layer = h('div', { class: 'fx-layer', 'aria-hidden': 'true' });
  if (list.some((f) => f.k === 'hurt')) layer.classList.add(list.some((f) => f.k === 'hurt' && f.heavy) ? 'hit-heavy' : 'hit');
  list.forEach((f, i) => {
    let ic: IconName | null = null;
    let label = '';
    let cls = '';
    if (f.k === 'gain') { ic = itemIcon(content.items[f.item]!); label = f.qty > 1 ? `+${f.qty}` : '+'; cls = 'gain'; }
    else if (f.k === 'injury') { ic = 'drop'; cls = 'bad'; }
    else if (f.k === 'trait') { ic = 'trait'; cls = 'trait'; }
    else if (f.k === 'codex') { ic = 'book'; cls = 'codex'; }
    else if (f.k === 'dust') { ic = 'dust'; cls = 'dust'; }
    else if (f.k === 'hurt') { ic = 'heart'; cls = 'bad'; }
    if (!ic) return;
    const chip = h('div', { class: `fx-chip ${cls}` }, icon(ic), label ? h('b', {}, label) : null);
    chip.style.animationDelay = `${i * 140}ms`;
    chip.style.left = `${18 + ((i * 23) % 64)}%`;
    layer.append(chip);
  });
  return layer;
}
