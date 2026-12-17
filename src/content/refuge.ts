import type { RefugeDef } from '../systems/refuge/types.js';

/** The Refuge's starting layout. Inhabitants here are placeholders until the design names them. */
export const REFUGE: RefugeDef = {
  capacity: 20,
  grid: { w: 3, h: 2 },
  tickMs: 10 * 60 * 1000,
  repairTime: 2,
  startingStorage: [
    { item: 'salvaged_timber', qty: 3 },
    { item: 'scrap_iron', qty: 3 },
    { item: 'bandage', qty: 3 },
    { item: 'pickaxe', qty: 1 },
  ],
  rooms: [
    { id: 'storeroom', name: 'The Storeroom', description: 'Dry shelves and a door that shuts.', cell: { x: 0, y: 0 }, state: 'built', facility: 'storeroom' },
    { id: 'hearth_room', name: 'The Hearth', description: 'Where everyone ends up, eventually.', cell: { x: 1, y: 0 }, state: 'built', facility: 'hearth' },
    { id: 'bunkroom', name: 'The collapsed bunkroom', description: 'Bunks under a fall of rock.', cell: { x: 2, y: 0 }, state: 'ruined' },
    { id: 'old_workroom', name: 'The old workroom', description: 'A bench, a vice, a floor swept clean by somebody long gone.', cell: { x: 0, y: 1 }, state: 'cleared' },
    { id: 'flooded_cellar', name: 'The flooded cellar', description: 'Black water to the third stair.', cell: { x: 1, y: 1 }, state: 'ruined' },
    { id: 'side_gallery', name: 'The side gallery', description: 'Quiet, dry, and big enough for a long table.', cell: { x: 2, y: 1 }, state: 'cleared' },
  ],
  inhabitants: [
    { id: 'mossa', name: 'Mossa Quill', traits: ['tinkerer'] },
    { id: 'pell', name: 'Odd Pellam', traits: ['keen_eyed'] },
    { id: 'brin', name: 'Brin', traits: ['soft_footed'] },
  ],
  facilities: {
    hearth: { id: 'hearth', name: 'Hearth', description: 'Warmth, and a place to be counted.', category: 'hearth', cost: [], buildTime: 0 },
    storeroom: { id: 'storeroom', name: 'Storeroom', description: 'Shared shelves.', category: 'storage', cost: [], buildTime: 0 },
    workshop: {
      id: 'workshop',
      name: 'Workshop',
      description: 'A bench, tools, and room to make a mess.',
      category: 'workshop',
      cost: [{ item: 'salvaged_timber', qty: 2 }, { item: 'scrap_iron', qty: 1 }],
      buildTime: 3,
    },
    study: {
      id: 'study',
      name: 'Study',
      description: 'A table, a lamp, and a rule that nobody talks.',
      category: 'laboratory',
      cost: [{ item: 'salvaged_timber', qty: 2 }],
      buildTime: 2,
    },
    infirmary: {
      id: 'infirmary',
      name: 'Infirmary',
      description: 'A clean cot, a basin and shelves of linen. Care here takes half the time.',
      category: 'infirmary',
      cost: [{ item: 'salvaged_timber', qty: 2 }, { item: 'bandage', qty: 1 }],
      buildTime: 2,
    },
    bunks: {
      id: 'bunks',
      name: 'Bunks',
      description: 'Somewhere to sleep that is not the floor.',
      category: 'dwelling',
      cost: [{ item: 'salvaged_timber', qty: 3 }],
      buildTime: 3,
      requiresResearch: 'salvage_craft',
    },
  },
};
