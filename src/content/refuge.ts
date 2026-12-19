import type { RefugeDef } from '../systems/refuge/types.js';

/**
 * The Refuge's buildings. Every one can be built from the first day and costs time only: no materials.
 * Nobody sleeps in the open, so the bunks are what set how many people can live here.
 * Inhabitants here are placeholders until the design names them.
 */
export const REFUGE: RefugeDef = {
  grid: { w: 3, h: 2 },
  tickMs: 10 * 60 * 1000,
  buildings: {
    entrepot: {
      id: 'entrepot',
      name: 'Entrepôt',
      description: 'Dry shelves and a door that shuts. Everything the settlement owns is kept here, and small jobs are done on its long table.',
      category: 'storage',
      cell: { x: 0, y: 0 },
      buildTime: 0,
      slots: 0,
      startsBuilt: true,
    },
    bunks: {
      id: 'bunks',
      name: 'Bunks',
      description: 'Rows of cots. Everyone sleeps here, up to twenty.',
      category: 'dwelling',
      cell: { x: 1, y: 0 },
      buildTime: 0,
      slots: 0,
      startsBuilt: true,
      housing: 20,
    },
    infirmary: {
      id: 'infirmary',
      name: 'Infirmary',
      description: 'A clean cot, a basin and shelves of linen. The healer sees to the basics here, and four beds speed recovery.',
      category: 'infirmary',
      cell: { x: 2, y: 0 },
      buildTime: 0,
      slots: 0,
      startsBuilt: true,
      beds: 4,
    },
    lumber_camp: {
      id: 'lumber_camp',
      name: 'Lumber camp',
      description: 'Saws, sawhorses and stacks of grey boards. Produces timber while people are stationed here.',
      category: 'production',
      cell: { x: 0, y: 1 },
      buildTime: 6,
      slots: 4,
      startsBuilt: false,
      produces: { item: 'salvaged_timber', qty: 1, every: 3 },
    },
    foundry: {
      id: 'foundry',
      name: 'Foundry',
      description: 'A small furnace and an anvil. Produces iron while people are stationed here.',
      category: 'production',
      cell: { x: 1, y: 1 },
      buildTime: 9,
      slots: 4,
      startsBuilt: false,
      produces: { item: 'scrap_iron', qty: 1, every: 4 },
    },
    farm: {
      id: 'farm',
      name: 'Farm',
      description: 'Terraced beds under crystal light. Produces grain while people are stationed here.',
      category: 'production',
      cell: { x: 2, y: 1 },
      buildTime: 8,
      slots: 4,
      startsBuilt: false,
      produces: { item: 'root_grain', qty: 1, every: 3 },
    },
  },
  inhabitants: [
    { id: 'ode', name: 'Ode Marrow', traits: [], healer: true },
    { id: 'mossa', name: 'Mossa Quill', traits: ['tinkerer'] },
    { id: 'pell', name: 'Odd Pellam', traits: ['keen_eyed'] },
    { id: 'brin', name: 'Brin', traits: ['soft_footed'] },
  ],
};
