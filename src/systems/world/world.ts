// Regions, regional hex maps, locations and their points of interest.
// State functions mutate the WorldState they are given; callers pass a copy.
import { isAdjacent, type HexCoord } from '../../core/hex.js';
import type { Cache, LocationDef, PoiDef, PoiProgress, RegionDef, RegionHexDef, RegionLink, WorldDef, WorldState } from './types.js';

export const hexRef = (region: string, c: HexCoord): string => `${region}:${c.q},${c.r}`;
const same = (a: HexCoord, b: HexCoord) => a.q === b.q && a.r === b.r;

// ---- lookups -----------------------------------------------------------------------------------

export const regionOf = (def: WorldDef, id: string): RegionDef | undefined => def.regions.find((r) => r.id === id);

export const hexAt = (def: WorldDef, region: string, c: HexCoord): RegionHexDef | undefined =>
  regionOf(def, region)?.hexes.find((h) => same(h.coord, c));

export const locationAt = (def: WorldDef, region: string, c: HexCoord): LocationDef | undefined => hexAt(def, region, c)?.location;

export function findPoi(def: WorldDef, poiId: string): { region: RegionDef; hex: RegionHexDef; location: LocationDef; poi: PoiDef } | undefined {
  for (const region of def.regions)
    for (const hex of region.hexes)
      for (const poi of hex.location?.pois ?? []) if (poi.id === poiId) return { region, hex, location: hex.location!, poi };
  return undefined;
}

export const linksFrom = (def: WorldDef, region: string, c: HexCoord): RegionLink[] =>
  def.links.filter((l) => l.from.region === region && same(l.from.hex, c));

// ---- state -------------------------------------------------------------------------------------

export function createWorldState(def: WorldDef): WorldState {
  const w: WorldState = { position: { region: def.start.region, hex: { ...def.start.hex } }, regions: {}, hexes: {}, pois: {}, changes: {}, caches: [], deposits: {}, searched: {}, searchedAt: {}, stages: {} };
  w.regions[def.start.region] = 'entered';
  w.hexes[hexRef(def.start.region, def.start.hex)] = 'visited';
  return w;
}

export const poiProgress = (w: WorldState, poiId: string): PoiProgress => w.pois[poiId] ?? { found: false, visits: 0, done: false };

export function markPoi(w: WorldState, poiId: string, patch: Partial<PoiProgress>): void {
  w.pois[poiId] = { ...poiProgress(w, poiId), ...patch };
}

export const recordChange = (w: WorldState, id: string, value = 1): void => {
  w.changes[id] = value;
};
export const hasChange = (w: WorldState, id: string): boolean => (w.changes[id] ?? 0) > 0;

/** Like `hasChange`, but a change with an end time stops counting once that time has passed. */
export function changeActive(w: WorldState, id: string, nowMs: number): boolean {
  const v = w.changes[id];
  return v === undefined ? false : v === 1 || v > nowMs;
}

export function applyWorldEffects(w: WorldState, effects: { change: string; until?: number }[]): void {
  for (const e of effects) w.changes[e.change] = e.until ?? 1;
}

export const cachesAt = (w: WorldState, region: string, c: HexCoord): Cache[] => w.caches.filter((k) => k.region === region && same(k.hex, c));

export type TravelResult = { ok: true; first: boolean; hex: RegionHexDef } | { ok: false; error: string };

/** One step across the regional map. */
export function travelTo(w: WorldState, def: WorldDef, target: HexCoord): TravelResult {
  const hex = hexAt(def, w.position.region, target);
  if (!hex) return { ok: false, error: 'There is nothing in that direction but solid rock.' };
  if (!isAdjacent(w.position.hex, target)) return { ok: false, error: 'That is too far to walk in one go.' };
  w.position.hex = { ...target };
  const key = hexRef(w.position.region, target);
  const first = w.hexes[key] !== 'visited';
  w.hexes[key] = 'visited';
  return { ok: true, first, hex };
}

/** Use a passage to another region. The caller has already checked its requirements. */
export function travelLink(w: WorldState, def: WorldDef, link: RegionLink): TravelResult {
  const hex = hexAt(def, link.to.region, link.to.hex);
  if (!hex) return { ok: false, error: 'The way does not lead anywhere yet.' };
  w.position = { region: link.to.region, hex: { ...link.to.hex } };
  w.regions[link.to.region] = 'entered';
  const key = hexRef(link.to.region, link.to.hex);
  const first = w.hexes[key] !== 'visited';
  w.hexes[key] = 'visited';
  return { ok: true, first, hex };
}

export function returnToStart(w: WorldState, def: WorldDef): void {
  w.position = { region: def.start.region, hex: { ...def.start.hex } };
}

/** Everything in the current region becomes known by name, without being visited. */
export function revealRegionMap(w: WorldState, def: WorldDef): void {
  const region = regionOf(def, w.position.region);
  for (const h of region?.hexes ?? []) {
    const key = hexRef(w.position.region, h.coord);
    if (!w.hexes[key]) w.hexes[key] = 'glimpsed';
  }
}

export function regionMapRevealed(w: WorldState, def: WorldDef): boolean {
  const region = regionOf(def, w.position.region);
  return !!region && region.hexes.every((h) => w.hexes[hexRef(region.id, h.coord)]);
}

export function glimpseRegion(w: WorldState, id: string): void {
  if (!w.regions[id]) w.regions[id] = 'glimpsed';
}
