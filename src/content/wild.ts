// The outer ring of the Galleries: ordinary hexes. Most of the map looks like this.
// Every one can be searched; some have something standing guard, some have something hiding. A few have one special thing.
import type { PoiDef, RegionHexDef, SalvageEntry } from '../systems/world/types.js';
import { HAIRLINE_CRACK, SEALED_GATE, SPORE_HOLLOW, hex, lurker, salv } from './sites.js';

type Theme = 'rubble' | 'fungus' | 'drip' | 'soot' | 'bone' | 'crystal';

const THEMES: Record<Theme, SalvageEntry[]> = {
  rubble: salv(['scrap_iron', 0.45, 1], ['salvaged_timber', 0.35, 1]),
  fungus: salv(['spore_pod', 0.3, 1], ['bandage', 0.12, 1]),
  drip: salv(['scrap_iron', 0.3, 1], ['bandage', 0.18, 1]),
  soot: salv(['scrap_iron', 0.35, 1], ['brass_cog', 0.1, 1]),
  bone: salv(['salvaged_timber', 0.3, 1], ['nest_down', 0.2, 1]),
  crystal: salv(['glimmer_shard', 0.3, 1], ['scrap_iron', 0.2, 1]),
};

const DESC: Record<Theme, string> = { rubble: 'Fallen stone and old timber.', fungus: 'Pale growth on every ledge.', drip: 'Water, and the sound of it.', soot: 'Black with old fires.', bone: 'Scratches, scraps and old fibre.', crystal: 'Light caught in the rock.' };

const id = (n: number): string => (n < 0 ? `m${-n}` : `${n}`);
const hostile = (kind: 'den' | 'lurk', q: number, r: number, combatId: string): PoiDef =>
  kind === 'den' ? { id: `den_${id(q)}_${id(r)}`, name: 'Something is here', description: 'It has seen you.', kind: 'hostile', combatId } : lurker(`lurk_${id(q)}_${id(r)}`, combatId);

interface Spec {
  q: number;
  r: number;
  name: string;
  theme: Theme;
  /** A creature standing guard in the open: it must be dealt with before anything here can be searched. */
  guard?: string;
  /** A creature hiding: it may come out when you search. Occasional. */
  lurks?: [string, number];
  special?: PoiDef;
  limit?: number;
}

const SPECS: Spec[] = [
  { q: 2, r: -2, name: 'The Gnawed Landing', theme: 'bone', guard: 'gnawling_den' },
  { q: 3, r: -3, name: 'The Bright Mouth', theme: 'crystal', guard: 'glimmerjaw_lair' },
  { q: 3, r: -2, name: 'The Chained Gate', theme: 'rubble', special: SEALED_GATE },
  { q: 3, r: -1, name: 'The Cinder Steps', theme: 'soot', lurks: ['gnawling_den', 0.2] },
  { q: 3, r: 0, name: 'The Long Drip', theme: 'drip' },
  { q: 2, r: 1, name: 'The Tilted Hall', theme: 'rubble', lurks: ['gnawling_den', 0.18] },
  { q: 1, r: 2, name: 'The Pale Shelf', theme: 'fungus' },
  { q: 0, r: 3, name: 'The Narrow Seam', theme: 'rubble', special: HAIRLINE_CRACK },
  { q: -1, r: 3, name: 'The Cold Hearth', theme: 'soot', lurks: ['stalker_ledge', 0.15] },
  { q: -2, r: 3, name: 'The Weeping Wall', theme: 'drip' },
  { q: -3, r: 3, name: 'The Chewed Corner', theme: 'bone', guard: 'gnawling_den' },
  { q: -3, r: 2, name: 'The Sunk Gallery', theme: 'drip', lurks: ['gnawling_den', 0.2] },
  { q: -3, r: 1, name: 'The Golden Haze', theme: 'fungus', special: SPORE_HOLLOW },
  { q: -3, r: 0, name: 'The Scrape Tunnel', theme: 'bone', guard: 'gnawling_den' },
  { q: -2, r: -1, name: 'The Slag Heap', theme: 'rubble', lurks: ['gnawling_den', 0.2] },
  { q: -1, r: -2, name: 'The Shard Gallery', theme: 'crystal' },
  { q: 0, r: -3, name: 'The Hanging Fibres', theme: 'bone', guard: 'stalker_ledge' },
  { q: 1, r: -3, name: 'The Mossy Drop', theme: 'fungus', lurks: ['gnawling_den', 0.2] },
];

export const WILD_HEXES: RegionHexDef[] = SPECS.map((s): RegionHexDef => {
  const pois: PoiDef[] = [];
  if (s.guard) pois.push(hostile('den', s.q, s.r, s.guard));
  if (s.lurks) pois.push(hostile('lurk', s.q, s.r, s.lurks[0]));
  if (s.special) pois.push(s.special);
  return hex(s.q, s.r, s.name, DESC[s.theme], {
    salvage: THEMES[s.theme],
    searchLimit: s.limit ?? 2,
    ...(pois.length ? { location: { id: `wild_${id(s.q)}_${id(s.r)}`, pois } } : {}),
    ...(s.lurks ? { ambush: { poi: `lurk_${id(s.q)}_${id(s.r)}`, chance: s.lurks[1] } } : {}),
  });
});
