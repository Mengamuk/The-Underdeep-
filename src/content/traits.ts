import type { TraitDef } from '../engine/types.js';

// Descriptions say how a trait feels. What it actually does is expressed only through `tags`,
// which encounter rules respond to, and is never listed for the player.
export const TRAITS: TraitDef[] = [
  {
    id: 'soft_footed',
    name: 'Soft-footed',
    description: 'You have always walked as if the floor were listening.',
    note: 'I move quietly. I never learned to; it is just how I am made.',
    tags: ['quiet'],
  },
  {
    id: 'tinkerer',
    name: 'Tinkerer’s Hands',
    description: 'Your fingers itch near anything with a gear in it.',
    note: 'Machines make sense to me in a way people never have.',
    tags: ['mechanical'],
    evolves: [
      {
        with: 'hum_in_the_bones',
        into: 'machine_whisperer',
        text: 'The hum in your bones and the itch in your fingers find each other, and something settles. The old brass has started to feel like company.',
      },
    ],
  },
  {
    id: 'keen_eyed',
    name: 'Keen-eyed',
    description: 'You notice what others walk past.',
    note: 'Small things announce themselves to me: a displaced stone, a scuffed floor.',
    tags: ['observant'],
  },
  {
    id: 'lantern_eyed',
    name: 'Lantern-eyed',
    description: 'The dark has softened, and the bright things have grown sharper.',
    note: 'Since the garden’s dew, my eyes drink in the dark. The lamp feels louder than it used to.',
    tags: ['dark_sight', 'light_sensitive'],
  },
  {
    id: 'reader_of_signs',
    name: 'Reader of Signs',
    description: 'Scratches, droppings, a displaced stone: they read like sentences now.',
    note: 'After the nest, I cannot stop reading the ground. Every scuff is a sentence.',
    tags: ['tracking', 'observant'],
  },
  {
    id: 'hum_in_the_bones',
    name: 'Hum in the Bones',
    description: 'Something under your breastbone keeps time with distant machines. Sometimes it seems to be keeping time with you.',
    note: 'The machine’s ticking got into me. I can feel old brass the way you feel someone staring.',
    tags: ['resonant', 'hum'],
  },
  {
    id: 'machine_whisperer',
    name: 'Whisperer to Machines',
    description: 'The old brass listens when you ask.',
    note: 'My hands and the hum agree about things now. The machines seem to agree with both.',
    tags: ['mechanical', 'resonant', 'hum', 'machine_trust'],
  },
  {
    id: 'old_wound',
    name: 'Old Wound',
    description: 'It aches when the weather turns, which underground means always.',
    note: 'I came away from that hurt, and favour it still. It will fade, I think, if I give it time.',
    tags: ['clumsy'],
    fadesAfter: 2,
  },
  {
    id: 'spore_lung',
    name: 'Spore-lung',
    description: 'A tickle that comes and goes. You had stopped noticing it.',
    note: 'There is garden-dust in my lungs. It tickles when I am trying hardest to be silent. I wonder what else it does.',
    tags: ['spore_cough', 'spore_resist'],
    revealWhen: [{ flag: 'coughed', min: 1 }],
  },
];
