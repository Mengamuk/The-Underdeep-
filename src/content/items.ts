import type { ItemDef } from '../engine/types.js';

export const ITEMS: ItemDef[] = [
  { id: 'hatchet', name: 'Hatchet', description: 'Short, heavy, chipped brass at the head.', tags: ['blade'] },
  { id: 'crowbar', name: 'Crowbar', description: 'Good for opening things that were meant to stay closed.', tags: ['force'] },
  { id: 'rope', name: 'Rope', description: 'Thirty feet of waxed cord, knotted every arm’s length.', tags: ['climb'] },
  { id: 'scarf', name: 'Wool scarf', description: 'Thick, a little damp. It has covered your face in worse places.', tags: ['cloth'] },
  { id: 'lamp', name: 'Hand lamp', description: 'A steady, honest light in a brass cage.', tags: ['lamp'] },
  { id: 'cracked_lamp', name: 'Cracked lamp', description: 'The glass is splintered and the light comes out sickly and low.', tags: ['lamp_dim'] },
  { id: 'bell', name: 'Tin bell', description: 'Throw it far enough and it sounds like a person.', tags: ['noisemaker'] },
  { id: 'flare', name: 'Flare', description: 'One struck match from a white, ferocious fire.', tags: ['flare'] },
  { id: 'glimmer_shard', name: 'Glimmer shard', description: 'A crystal splinter that holds a little light of its own.', tags: ['glow'] },
  { id: 'glimmer_tooth', name: 'Glimmerjaw tooth', description: 'Long, faintly luminous, still faintly warm.', tags: ['trophy'] },
  { id: 'spore_pod', name: 'Spore pod', description: 'Soft as a plum, sweet-smelling, closed tight.', tags: ['spore'] },
  { id: 'brass_cog', name: 'Brass cog', description: 'A hand-sized gear, bright where it was never exposed to the air.', tags: ['gears'] },
  { id: 'dormant_core', name: 'Dormant core', description: 'A dull green cylinder. It is warm, and it hums when you are not paying attention.', tags: ['core'] },
  { id: 'nest_down', name: 'Nest down', description: 'Pale, impossibly soft fibre. It swallows sound.', tags: ['muffle'] },
  { id: 'shed_scale', name: 'Shed scale', description: 'A plate the size of a saucer, dark and tough as horn.', tags: ['tough'] },
];
