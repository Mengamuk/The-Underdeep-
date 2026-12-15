// Axial hex geometry. No game rules live here.
export interface HexCoord {
  q: number;
  r: number;
}

const DIRECTIONS: readonly HexCoord[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

const DIRECTION_NAMES = ['east', 'northeast', 'northwest', 'west', 'southwest', 'southeast'];

export function hexKey(c: HexCoord): string {
  return `${c.q},${c.r}`;
}

export function neighbours(c: HexCoord): HexCoord[] {
  return DIRECTIONS.map((d) => ({ q: c.q + d.q, r: c.r + d.r }));
}

export function isAdjacent(a: HexCoord, b: HexCoord): boolean {
  return neighbours(a).some((n) => n.q === b.q && n.r === b.r);
}

/** Compass name for an adjacent hex on the pointy-top layout used by the map. */
export function directionName(from: HexCoord, to: HexCoord): string {
  const i = DIRECTIONS.findIndex((d) => d.q === to.q - from.q && d.r === to.r - from.r);
  return DIRECTION_NAMES[i] ?? 'onward';
}
