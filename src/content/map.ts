import type { HexDef } from '../engine/types.js';

export const MAP: HexDef[] = [
  {
    coord: { q: 0, r: 0 },
    name: 'Lantern Camp',
    description: 'A ring of rope lights and a cold stove. Home, for now. The dark beyond the lights hums faintly.',
  },
  {
    coord: { q: 1, r: 0 },
    name: 'The Breathing Garden',
    description: 'A cavern of pale vines, shivering slowly. The air here tastes faintly of fruit.',
    encounterId: 'breathing_garden',
  },
  {
    coord: { q: 0, r: -1 },
    name: 'Glimmerjaw Hollow',
    description: 'Crystals line the walls, throwing back your lamplight in pieces. The air smells of wet stone and old bone.',
    encounterId: 'glimmerjaw',
  },
  {
    coord: { q: -1, r: 0 },
    name: 'The Silent Shaft',
    description: 'A landing at the edge of a dead shaft. The air does not move here.',
    encounterId: 'silent_lift',
  },
  {
    coord: { q: -1, r: 1 },
    name: 'The Dormant Hall',
    description: 'A long hall, and in it, something the size of a barn, ticking.',
    encounterId: 'sleeping_machine',
  },
  {
    coord: { q: 0, r: 1 },
    name: 'The Ridge',
    description: 'A rough shelf of rock above a drop. In its angle, a bowl of fibre.',
    encounterId: 'empty_nest',
  },
  {
    coord: { q: 1, r: -1 },
    name: 'Crystal Run',
    description: 'A quiet gallery of leaning crystals, humming softly in the dark. Nothing here but light and echo.',
    find: { item: 'glimmer_shard', text: 'A loose shard of crystal has fallen across the path, and still holds some light. You pocket it.' },
  },
];
