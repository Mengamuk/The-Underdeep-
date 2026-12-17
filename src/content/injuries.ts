// Injury content. Effects are hidden tags that combat and interactions respond to; numbers stay internal.
import type { InjuryDef } from '../systems/health/types.js';

export const INJURIES: InjuryDef[] = [
  {
    id: 'bleeding',
    name: 'Bleeding',
    description: 'A cut that will not close. It costs you a little with every step.',
    note: 'Bleeding makes every step cost something. A bandage stops it; rest does not.',
    tags: [],
    bleed: 1,
    field: { tag: 'bandage', text: 'You bind it tight. The bleeding slows, then stops.' },
    refuge: { cost: [{ item: 'bandage', qty: 1 }], ticks: 2, text: 'It is cleaned and dressed properly. It needs a little time.' },
  },
  {
    id: 'wound',
    name: 'Deep wound',
    description: 'A bad gash. You favour that side, and your swings come slower.',
    note: 'A deep wound throws off a swing. It closes by itself, at the Refuge, with rest.',
    tags: ['weakened'],
    worsensAfter: 12,
    worsensInto: 'infection',
    refuge: { cost: [], ticks: 4, text: 'Someone looks it over and tells you to sit still. You mostly manage.' },
  },
  {
    id: 'fracture',
    name: 'Broken bone',
    description: 'Something in your leg is wrong. Climbing is out of the question.',
    note: 'A broken bone rules out climbing and slows you in a fight. A bandage can splint it for the road; it needs setting at home.',
    tags: ['hobbled', 'no_climb'],
    field: { tag: 'bandage', text: 'You splint it with what you have. It will hold for the walk home.' },
    refuge: { cost: [{ item: 'bandage', qty: 1 }, { item: 'salvaged_timber', qty: 1 }], ticks: 8, text: 'It is set and splinted properly. It will be a while.' },
  },
  {
    id: 'infection',
    name: 'Fever',
    description: 'The wound has gone hot and angry. It saps you the longer it is left.',
    note: 'A wound left alone goes bad. It needs real medicine from home.',
    tags: ['feverish'],
    bleed: 1,
    refuge: { cost: [{ item: 'bandage', qty: 2 }], ticks: 6, text: 'It is cleaned out and dressed. The fever will break in time.' },
  },
  {
    id: 'concussion',
    name: 'Concussion',
    description: 'The world is a little too bright and slightly out of place. Fine details slip past you.',
    note: 'A knock to the head dulls the senses. Searching and reading signs suffer until it clears.',
    tags: ['dazed'],
    refuge: { cost: [], ticks: 3, text: 'Dark room, quiet, no lamp. It passes.' },
  },
];
