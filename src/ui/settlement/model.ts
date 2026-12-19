// What the settlement screen shows, worked out from the real game state. Nothing here draws anything and
// nothing here invents data: if the game does not track something (production rates, defences), it is not shown.
import { itemIcon, type IconName } from '../components/icons.js';
import { buildRate, capacity, spaceLeft } from '../../systems/refuge/refuge.js';
import { duration } from '../components/ui.js';
import type { Content, GameState } from '../../state/types.js';
import type { Building, BuildingCategory, BuildingDef, Job } from '../../systems/refuge/types.js';

export type SettlementView = 'overview' | 'buildings' | 'production' | 'research' | 'residents' | 'defense';

/** The seven destinations. "map" leaves the settlement for the outside map; the rest stay inside. */
export const NAV: { id: SettlementView | 'map'; label: string; title: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', title: 'Overview of the settlement', icon: 'home' },
  { id: 'buildings', label: 'Buildings', title: 'Buildings', icon: 'wrench' },
  { id: 'production', label: 'Production', title: 'Production and shared storage', icon: 'gear' },
  { id: 'research', label: 'Research', title: 'Research', icon: 'flask' },
  { id: 'residents', label: 'Residents', title: 'Residents', icon: 'people' },
  { id: 'defense', label: 'Defense', title: 'Defense', icon: 'shield' },
  { id: 'map', label: 'Map', title: 'Outside map', icon: 'map' },
];

export interface Notice {
  id: number;
  text: string;
  at: number;
}

export interface ResourceChip {
  itemId: string;
  name: string;
  qty: number;
  icon: IconName;
}

/** The shared stores, most plentiful first. These are the real stored items; the game has no other resource types. */
export function resourceChips(state: GameState, content: Content, max = 4): ResourceChip[] {
  return state.refuge.storage
    .filter((i) => content.items[i.itemId] && i.quantity > 0)
    .map((i) => ({ itemId: i.itemId, name: content.items[i.itemId]!.name, qty: i.quantity, icon: itemIcon(content.items[i.itemId]!) }))
    .sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name))
    .slice(0, max);
}

export interface Summary {
  population: number;
  capacity: number;
  jobs: number;
  free: number;
}

export function summary(state: GameState, content: Content): Summary {
  const r = state.refuge;
  return { population: r.inhabitants.length, capacity: capacity(r, content.refuge), jobs: r.jobs.length, free: r.inhabitants.filter((p) => !p.assignment || p.assignment.kind === 'rest').length };
}

export const CATEGORY_ICON: Record<BuildingCategory, IconName> = { storage: 'box', dwelling: 'home', infirmary: 'leaf', production: 'gear' };
const BUILDING_ICON: Record<string, IconName> = { lumber_camp: 'axe', foundry: 'flame', farm: 'leaf' };

/** Who someone is, for lists: the inhabitants, the player and the bots. */
export function whoIs(state: GameState, id: string): string {
  if (id === state.character.id) return 'You';
  return state.refuge.inhabitants.find((p) => p.id === id)?.name ?? state.bots.list.find((b) => b.id === id)?.name ?? 'Someone';
}

export interface BuildingInfo {
  def: BuildingDef;
  b: Building;
  title: string;
  description: string;
  icon: IconName;
  /** 0 planned, 1 under construction, 2 built. */
  step: 0 | 1 | 2;
  condition: string;
  status: string;
  /** Share of the construction done, 0..1. */
  progress: number;
  /** Everybody stationed here. */
  posted: string[];
  /** One line on what the building does once it stands. */
  effect: string;
  /** One line on how long it takes to build. */
  buildNote: string;
}

const STEP = { planned: 0, building: 1, built: 2 } as const;
const CONDITION = { planned: 'Not built yet', building: 'Under construction', built: 'Built and in use' } as const;

export function jobText(content: Content, job: Job): string {
  return job.kind === 'research' ? `Studying ${content.research[job.ref]?.name ?? 'something'}` : `Making ${content.recipes[job.ref]?.name.toLowerCase() ?? 'something'}`;
}

/** What a finished building does, in a sentence, from its own definition. */
export function effectText(content: Content, d: BuildingDef): string {
  const tick = content.refuge.tickMs;
  switch (d.category) {
    case 'storage':
      return 'Keeps everything the settlement owns, and is where recipes and studies are worked.';
    case 'dwelling':
      return `Everyone sleeps here: room for ${d.housing ?? 0}.`;
    case 'infirmary':
      return `The healer treats injuries here for time alone. ${d.beds ?? 0} beds: rest in one to recover twice as fast.`;
    default: {
      const p = d.produces;
      const name = p ? (content.items[p.item]?.name.toLowerCase() ?? p.item) : 'goods';
      return p ? `Makes ${p.qty} ${name} for every ${duration(p.every * tick)} of work, by each person stationed here (up to ${d.slots}).` : '';
    }
  }
}

export function buildingInfo(state: GameState, content: Content, b: Building): BuildingInfo {
  const d = content.refuge.buildings[b.id]!;
  const tick = content.refuge.tickMs;
  const rate = buildRate(b);
  const left = Math.max(0, d.buildTime - b.progress) / rate;
  const posted = b.garrison.map((g) => whoIs(state, g));
  let status = 'Idle.';
  if (b.state === 'planned') status = 'Can be built now.';
  else if (b.state === 'building') status = `About ${duration(Math.ceil(left) * tick)} to go with ${posted.length ? `${posted.length} stationed` : 'nobody stationed'}.`;
  else if (d.produces) status = posted.length ? `${posted.length} at work.` : 'Idle: nobody is stationed here.';
  else if (d.category === 'infirmary') status = `${state.refuge.beds.length} of ${d.beds ?? 0} beds taken.`;
  const icon: IconName = BUILDING_ICON[b.id] ?? CATEGORY_ICON[d.category];
  return {
    def: d,
    b,
    title: d.name,
    description: d.description,
    icon,
    step: STEP[b.state],
    condition: CONDITION[b.state],
    status,
    progress: b.state === 'built' ? 1 : d.buildTime > 0 ? Math.min(1, b.progress / d.buildTime) : 0,
    posted,
    effect: effectText(content, d),
    buildNote: d.buildTime > 0 ? `Takes ${duration(d.buildTime * tick)} alone, and each person stationed there makes it faster.` : '',
  };
}

export interface Warning {
  icon: IconName;
  text: string;
  tip: string;
  tone: 'good' | 'warn' | 'info';
}

/** Short standing reminders drawn from the state, for the corner of the scene. */
export function warnings(state: GameState, content: Content): Warning[] {
  const out: Warning[] = [];
  const s = summary(state, content);
  const calls = Object.values(state.encounters).filter((e) => e.call && e.status === 'preparing').length;
  if (calls) out.push({ icon: 'radio', text: calls === 1 ? 'A call on the radio' : `${calls} calls on the radio`, tip: 'Someone has asked for help. See Defense.', tone: 'warn' });
  if (state.refuge.jobs.length) out.push({ icon: 'gear', text: `${s.jobs} job${s.jobs === 1 ? '' : 's'} under way`, tip: 'The Refuge keeps working while you are away.', tone: 'good' });
  else if (s.free > 0) out.push({ icon: 'people', text: `${s.free} resident${s.free === 1 ? '' : 's'} with nothing to do`, tip: 'Start some work in Buildings, Production or Research.', tone: 'info' });
  if (spaceLeft(state.refuge, content.refuge) <= 0) out.push({ icon: 'alert', text: 'No room for more people', tip: 'The bunks are full.', tone: 'warn' });
  if (state.refuge.storage.length === 0) out.push({ icon: 'box', text: 'The shelves are empty', tip: 'Bring something back from the Underdeep.', tone: 'info' });
  void content;
  return out.slice(0, 3);
}

/** Events worth a short notice, found by comparing two states. */
export function diffNotices(before: GameState, after: GameState, content: Content): string[] {
  const out: string[] = [];
  const still = new Set(after.refuge.jobs.map((j) => j.id));
  for (const j of before.refuge.jobs) {
    if (still.has(j.id)) continue;
    if (j.kind === 'research') out.push(`Understood: ${content.research[j.ref]?.name ?? 'something new'}.`);
    else out.push(`Finished making ${content.recipes[j.ref]?.name.toLowerCase() ?? 'something'}.`);
  }
  for (const b of after.refuge.buildings) if (b.state === 'built' && before.refuge.buildings.find((x) => x.id === b.id)?.state === 'building') out.push(`The ${content.refuge.buildings[b.id]?.name.toLowerCase() ?? 'building'} is finished.`);
  if (after.refuge.inhabitants.length > before.refuge.inhabitants.length) out.push('Someone new has joined the Refuge.');
  if (!before.pendingReport && after.pendingReport) out.push('A fight has been settled. See the World.');
  return out;
}
