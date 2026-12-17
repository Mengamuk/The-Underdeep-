// Health and injuries as the player sees them: a bar with current/max, and named injuries with what they do.
import { isCritical } from '../../systems/health/health.js';
import { countOf } from '../../systems/inventory/inventory.js';
import type { Content, GameState } from '../../state/types.js';
import type { Character } from '../../systems/character/types.js';
import { h } from '../dom.js';
import { icon } from './icons.js';

/** A health bar with the numbers beside it. Turns red and pulses when health is critical. */
export function healthBar(c: Character, compact = false): HTMLElement {
  const { current, max } = c.health;
  const pct = Math.max(0, Math.min(100, Math.round((current / max) * 100)));
  const crit = isCritical(c.health);
  const bar = h('div', { class: `hp${crit ? ' crit' : ''}${compact ? ' compact' : ''}`, role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(max), 'aria-valuenow': String(current), 'aria-label': `Health ${current} of ${max}${crit ? ', critical' : ''}` });
  const fill = h('div', { class: 'hp-fill' });
  fill.style.width = `${pct}%`;
  bar.append(icon('flask'), h('div', { class: 'hp-track' }, fill), h('b', {}, `${current}/${max}`));
  if (crit && !compact) bar.append(h('span', { class: 'hp-warn' }, 'Critical'));
  return bar;
}

/** Where an injury stands, in words. */
export function injuryState(inj: Character['injuries'][number], content: Content): string {
  const def = content.injuries[inj.id];
  if (inj.recovering !== null) return 'Under care';
  if (inj.stabilized) return 'Bound up';
  return def?.bleed ? 'Getting worse' : def?.worsensInto ? 'Could turn' : 'Untreated';
}

/** What treating this injury in the field would use, or null if there is nothing you can do out here. */
export function fieldNeed(state: GameState, content: Content, injuryId: string): { ok: boolean; text: string } | null {
  const def = content.injuries[injuryId];
  if (!def?.field) return null;
  const has = Object.values(content.items).some((i) => i.tags.includes(def.field!.tag) && countOf(state.character, i.id) > 0);
  const names = Object.values(content.items).filter((i) => i.tags.includes(def.field!.tag)).map((i) => i.name.toLowerCase());
  return { ok: has, text: has ? `Uses a ${names[0]}.` : `Needs a ${names[0]}.` };
}

export function refugeNeed(state: GameState, content: Content, injuryId: string): { ok: boolean; text: string } {
  const def = content.injuries[injuryId]!;
  const parts = def.refuge.cost.map((c) => `${c.qty} ${content.items[c.item]?.name.toLowerCase() ?? c.item}`);
  const ok = def.refuge.cost.every((c) => (state.refuge.storage.find((s) => s.itemId === c.item)?.quantity ?? 0) >= c.qty);
  return { ok, text: parts.length ? `Costs ${parts.join(' and ')} from the stores.` : 'Costs nothing but time.' };
}
