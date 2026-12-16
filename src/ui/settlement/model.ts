// What the settlement screen shows, worked out from the real game state. Nothing here draws anything and
// nothing here invents data: if the game does not track something (production rates, defences), it is not shown.
import { itemIcon, type IconName } from '../components/icons.js';
import { spaceLeft } from '../../systems/refuge/refuge.js';
import type { Content, GameState } from '../../state/types.js';
import type { FacilityCategory, Inhabitant, Job, Room } from '../../systems/refuge/types.js';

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

export function summary(state: GameState): Summary {
  const r = state.refuge;
  return { population: r.inhabitants.length, capacity: r.capacity, jobs: r.jobs.length, free: r.inhabitants.filter((p) => !p.assignment || p.assignment.kind === 'rest').length };
}

export const CATEGORY_ICON: Record<FacilityCategory, IconName> = { hearth: 'flame', dwelling: 'home', storage: 'box', workshop: 'wrench', laboratory: 'flask', infirmary: 'leaf', kitchen: 'lamp' };

export interface BuildingInfo {
  room: Room;
  title: string;
  description: string;
  category: FacilityCategory | null;
  icon: IconName;
  /** 0 ruined, 1 cleared, 2 built. */
  step: 0 | 1 | 2;
  condition: string;
  status: string;
  job: Job | null;
  residents: Inhabitant[];
}

const STEP = { ruined: 0, cleared: 1, built: 2 } as const;
const CONDITION = { ruined: 'Ruined', cleared: 'Cleared, bare walls', built: 'Built and in use' } as const;

export function jobText(content: Content, job: Job): string {
  switch (job.kind) {
    case 'construction':
      return `Building a ${content.refuge.facilities[job.ref]?.name.toLowerCase() ?? 'room'}`;
    case 'repair':
      return 'Clearing and shoring up';
    case 'research':
      return `Studying ${content.research[job.ref]?.name ?? 'something'}`;
    default:
      return `Making ${content.recipes[job.ref]?.name.toLowerCase() ?? 'something'}`;
  }
}

export function buildingInfo(state: GameState, content: Content, room: Room): BuildingInfo {
  const r = state.refuge;
  const facility = room.facility ? content.refuge.facilities[room.facility] : undefined;
  const job = r.jobs.find((j) => j.roomId === room.id) ?? null;
  const residents = r.inhabitants.filter((p) => {
    const a = p.assignment;
    if (!a) return false;
    if (a.kind === 'post') return a.roomId === room.id;
    if (a.kind === 'job') return r.jobs.find((j) => j.id === a.jobId)?.roomId === room.id;
    return false;
  });
  const category = facility?.category ?? null;
  const icon: IconName = room.state === 'ruined' ? 'alert' : room.state === 'cleared' ? 'door' : category ? CATEGORY_ICON[category] : 'home';
  const left = job ? Math.max(0, job.completesAt - r.clock) : 0;
  const status = job ? `${jobText(content, job)}. ${left <= 1 ? 'Nearly done.' : 'Some way to go.'}` : room.state === 'ruined' ? 'Unusable until cleared.' : room.state === 'cleared' ? 'Empty, waiting for a use.' : 'Idle.';
  return { room, title: room.name, description: room.state === 'built' && facility ? facility.description : room.description, category, icon, step: STEP[room.state], condition: CONDITION[room.state], status, job, residents };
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
  const s = summary(state);
  const calls = Object.values(state.encounters).filter((e) => e.call && e.status === 'preparing').length;
  if (calls) out.push({ icon: 'radio', text: calls === 1 ? 'A call on the radio' : `${calls} calls on the radio`, tip: 'Someone has asked for help. See Defense.', tone: 'warn' });
  if (state.refuge.jobs.length) out.push({ icon: 'gear', text: `${s.jobs} job${s.jobs === 1 ? '' : 's'} under way`, tip: 'The Refuge keeps working while you are away.', tone: 'good' });
  else if (s.free > 0) out.push({ icon: 'people', text: `${s.free} resident${s.free === 1 ? '' : 's'} with nothing to do`, tip: 'Start some work in Buildings, Production or Research.', tone: 'info' });
  if (spaceLeft(state.refuge) <= 0) out.push({ icon: 'alert', text: 'No room for more people', tip: 'The Refuge is full.', tone: 'warn' });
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
    if (j.kind === 'construction') out.push(`The ${content.refuge.facilities[j.ref]?.name.toLowerCase() ?? 'room'} is finished.`);
    else if (j.kind === 'repair') out.push('A room has been cleared.');
    else if (j.kind === 'research') out.push(`Understood: ${content.research[j.ref]?.name ?? 'something new'}.`);
    else out.push(`Finished making ${content.recipes[j.ref]?.name.toLowerCase() ?? 'something'}.`);
  }
  if (after.refuge.inhabitants.length > before.refuge.inhabitants.length) out.push('Someone new has joined the Refuge.');
  if (!before.pendingReport && after.pendingReport) out.push('A fight has been settled. See the World.');
  return out;
}
