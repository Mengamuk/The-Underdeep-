import type { RecipeDef, ResearchDef } from '../systems/research/types.js';

export const RESEARCH: ResearchDef[] = [
  {
    id: 'salvage_craft',
    name: 'Working with salvage',
    description: 'How to make old iron and old timber do new work.',
    requires: [],
    cost: [{ item: 'scrap_iron', qty: 1 }],
    duration: 2,
    facility: 'laboratory',
  },
  {
    id: 'glimmer_study',
    name: 'The habits of glimmer',
    description: 'What a crystal does with light, and how to ask it for more.',
    requires: ['salvage_craft'],
    cost: [{ item: 'glimmer_shard', qty: 1 }],
    duration: 3,
    facility: 'laboratory',
  },
];

export const RECIPES: RecipeDef[] = [
  {
    id: 'tin_bell',
    name: 'Tin bells',
    description: 'Two bells from a scrap of plate.',
    inputs: [{ item: 'scrap_iron', qty: 1 }],
    outputs: [{ item: 'bell', qty: 2 }],
    facility: 'workshop',
    requiresResearch: 'salvage_craft',
    duration: 1,
  },
  {
    id: 'shard_flare',
    name: 'A shard flare',
    description: 'Crystal, iron and patience, packed into a tube.',
    inputs: [{ item: 'glimmer_shard', qty: 1 }, { item: 'scrap_iron', qty: 1 }],
    outputs: [{ item: 'flare', qty: 1 }],
    facility: 'workshop',
    requiresResearch: 'glimmer_study',
    duration: 2,
  },
];
