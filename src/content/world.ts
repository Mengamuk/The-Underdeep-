import type { WorldDef } from '../systems/world/types.js';
import { HEX_ADDONS, NEW_HEXES } from './sites.js';

export const REGION_HOME = 'lantern_galleries';
export const REGION_WARM = 'warm_reaches';

const BASE_WORLD: WorldDef = {
  start: { region: REGION_HOME, hex: { q: 0, r: 0 } },
  regions: [
    {
      id: REGION_HOME,
      name: 'The Lantern Galleries',
      description: 'The first stretch of dark below the last lamp. Every tunnel here has been walked by somebody, and nobody agrees what they saw.',
      worldCoord: { q: 0, r: 0 },
      entry: { q: 0, r: 0 },
      hexes: [
        {
          coord: { q: 0, r: 0 },
          name: 'Lantern Camp',
          description: 'A ring of rope lights and a cold stove. Home, for now. The dark beyond the lights hums faintly.',
          location: {
            id: 'lantern_camp',
            pois: [
              { id: 'refuge_hearth', name: 'The Refuge', description: 'Under the camp, the old workings the others have been clearing.', kind: 'refuge' },
              {
                id: 'rubble_pile',
                name: 'Rubble at the edge of the lights',
                description: 'A collapsed lean-to, picked over but not finished.',
                kind: 'resource',
                yields: [{ item: 'salvaged_timber', qty: 2 }, { item: 'scrap_iron', qty: 2 }],
                text: 'You drag what is still straight and still iron out of the rubble and pile it by the stove.',
              },
            ],
          },
        },
        {
          coord: { q: 1, r: 0 },
          name: 'The Breathing Garden',
          description: 'A cavern of pale vines, shivering slowly. The air here tastes faintly of fruit.',
          location: {
            id: 'breathing_garden',
            autoPoi: 'garden_heart',
            pois: [{ id: 'garden_heart', name: 'The garden', description: 'Look closer.', kind: 'encounter', encounterId: 'breathing_garden' }],
          },
        },
        {
          coord: { q: 0, r: -1 },
          name: 'Glimmerjaw Hollow',
          description: 'Crystals line the walls, throwing back your lamplight in pieces. The air smells of wet stone and old bone.',
          location: {
            id: 'glimmerjaw_hollow',
            autoPoi: 'the_hollow',
            pois: [{ id: 'the_hollow', name: 'The hollow', description: 'Look closer.', kind: 'encounter', encounterId: 'glimmerjaw' }],
          },
        },
        {
          coord: { q: -1, r: 0 },
          name: 'The Silent Shaft',
          description: 'A landing at the edge of a dead shaft. The air does not move here.',
          location: {
            id: 'silent_shaft',
            autoPoi: 'the_lift',
            pois: [{ id: 'the_lift', name: 'The lift', description: 'Look closer.', kind: 'encounter', encounterId: 'silent_lift' }],
          },
        },
        {
          coord: { q: -1, r: 1 },
          name: 'The Dormant Hall',
          description: 'A long hall, and in it, something the size of a barn, ticking.',
          location: {
            id: 'dormant_hall',
            autoPoi: 'the_machine',
            pois: [{ id: 'the_machine', name: 'The machine', description: 'Look closer.', kind: 'encounter', encounterId: 'sleeping_machine' }],
          },
        },
        {
          coord: { q: 0, r: 1 },
          name: 'The Ridge',
          description: 'A rough shelf of rock above a drop. In its angle, a bowl of fibre.',
          location: {
            id: 'the_ridge',
            autoPoi: 'the_nest',
            pois: [
              { id: 'the_nest', name: 'The nest', description: 'Look closer.', kind: 'encounter', encounterId: 'empty_nest' },
              { id: 'the_ledge', name: 'The ledge above the nest', description: 'Fibre hangs from the ceiling here. Something up there is listening.', kind: 'hostile', combatId: 'stalker_ledge' },
            ],
          },
        },
        {
          coord: { q: 1, r: -1 },
          name: 'Crystal Run',
          description: 'A quiet gallery of leaning crystals, humming softly in the dark. Nothing here but light and echo.',
          location: {
            id: 'crystal_run',
            autoPoi: 'fallen_shard',
            pois: [
              {
                id: 'fallen_shard',
                name: 'A fallen shard',
                description: 'Something bright on the path.',
                kind: 'resource',
                yields: [{ item: 'glimmer_shard', qty: 1 }],
                text: 'A loose shard of crystal has fallen across the path, and still holds some light. You pocket it.',
              },
              {
                id: 'gnawling_burrow',
                name: 'A chewed-out burrow',
                description: 'Rope ends, boot soles and a great deal of gnawing.',
                kind: 'hostile',
                combatId: 'gnawling_den',
              },
              {
                id: 'humming_wall',
                name: 'The humming wall',
                description: 'The crystals here are singing, very quietly, to one another.',
                kind: 'lore',
                codex: 'humming_wall',
                text: 'You press an ear to the wall. The crystals are tuned to one another, and the note is a good one.',
              },
            ],
          },
        },
      ],
    },
    {
      id: REGION_WARM,
      name: 'The Warm Reaches',
      description: 'Beyond the lift the air is thin and warm. Nobody from the camp has charted it. This region is a stub: it exists so the world has more than one map.',
      worldCoord: { q: 1, r: -1 },
      entry: { q: 0, r: 0 },
      hexes: [
        {
          coord: { q: 0, r: 0 },
          name: 'The Open Gate',
          description: 'A gate of green-black iron, standing open on a gallery that has not been dark for long.',
          location: {
            id: 'open_gate',
            pois: [
              {
                id: 'gate_inscription',
                name: 'Marks on the gate',
                description: 'Scratched at about the height of a hand.',
                kind: 'lore',
                codex: 'lower_gate',
                text: 'Someone scratched tally marks into the iron, then stopped counting. Whatever the number was, it was not a small one.',
              },
            ],
          },
        },
        {
          coord: { q: 1, r: 0 },
          name: 'The Warm Gallery',
          description: 'A long, low gallery. The walls are faintly warm to the touch, and nothing here has been explored yet.',
          location: {
            id: 'warm_gallery',
            pois: [{ id: 'the_deep_lair', name: 'A dark mouth in the wall', description: 'The warmth comes from in there. So does a very slow breathing.', kind: 'hostile', combatId: 'deep_lair' }],
          },
        },
      ],
    },
  ],
  links: [
    {
      id: 'lift_up',
      from: { region: REGION_HOME, hex: { q: -1, r: 0 } },
      to: { region: REGION_WARM, hex: { q: 0, r: 0 } },
      label: 'Ride the repaired lift',
      text: 'The cage lifts with a sigh and carries you out of the Galleries. At the top the gate stands open.',
      requires: [{ world: 'lift_repaired' }],
    },
    {
      id: 'lift_down',
      from: { region: REGION_WARM, hex: { q: 0, r: 0 } },
      to: { region: REGION_HOME, hex: { q: -1, r: 0 } },
      label: 'Ride the lift back down',
      text: 'The cage lowers you, humming, to the shaft landing.',
    },
  ],
};

/** The hand-written map, with searching and clues merged into its older hexes and the new hexes added to the Galleries. */
export const WORLD: WorldDef = {
  ...BASE_WORLD,
  regions: BASE_WORLD.regions.map((r) =>
    r.id !== REGION_HOME ? r : { ...r, hexes: [...r.hexes.map((h) => ({ ...h, ...(HEX_ADDONS[`${h.coord.q},${h.coord.r}`] ?? {}) })), ...NEW_HEXES] },
  ),
};
