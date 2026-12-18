// Health and injuries as the player sees them: a bar with current/max, and named injuries with what they do.
import { refugeCost } from '../../systems/health/health.js';
import * as Refuge from '../../systems/refuge/refuge.js';
import { countOf } from '../../systems/inventory/inventory.js';
import type { Content, GameState } from '../../state/types.js';
import type { Character } from '../../systems/character/types.js';
import { h } from '../dom.js';
import { icon } from './icons.js';

/** How the body is doing, in words and an icon. There are no bars and no numbers: you read the condition, not a meter. */
export type Condition = { id: 'sound' | 'shaken' | 'hurt' | 'dire'; label: string; icon: 'heart' | 'cross' | 'drop' | 'alert' };
export function conditionOf(c: Character): Condition {
  const r = c.health.current / c.health.max;
  if (r >= 0.85 && c.injuries.length === 0) return { id: 'sound', label: 'Sound', icon: 'heart' };
  if (r >= 0.6) return { id: 'shaken', label: 'Shaken', icon: 'cross' };
  if (r >= 0.3) return { id: 'hurt', label: 'Hurt', icon: 'drop' };
  return { id: 'dire', label: 'Barely standing', icon: 'alert' };
}

export function conditionChip(c: Character): HTMLElement {
  const k = conditionOf(c);
  return h('div', { class: `cond ${k.id}`, role: 'status', title: k.label }, icon(k.icon), h('b', {}, k.label));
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
  if (def.tier === 'grave' && !Refuge.hasFacility(state.refuge, content.refuge, 'infirmary')) return { ok: false, text: 'Needs an infirmary.' };
  const cost = refugeCost(def);
  const parts = cost.map((c) => `${c.qty} ${content.items[c.item]?.name.toLowerCase() ?? c.item}`);
  const ok = cost.every((c) => (state.refuge.storage.find((s) => s.itemId === c.item)?.quantity ?? 0) >= c.qty);
  const fast = Refuge.hasFacility(state.refuge, content.refuge, 'infirmary') ? ' The infirmary halves the time.' : '';
  return { ok, text: (parts.length ? `Costs ${parts.join(' and ')} from the stores.` : def.tier === 'minor' ? 'Free. It only takes time.' : 'Costs nothing but time.') + fast };
}
