import type { ItemDef } from '../systems/inventory/types.js';

export const ITEMS: ItemDef[] = [
  { id: 'hatchet', name: 'Hatchet', description: 'Short, heavy, chipped brass at the head.', category: 'weapon', slot: 'hand', tags: ['blade'] },
  { id: 'crowbar', name: 'Crowbar', description: 'Good for opening things that were meant to stay closed.', category: 'tool', tags: ['force'] },
  { id: 'rope', name: 'Rope', description: 'Thirty feet of waxed cord, knotted every arm’s length.', category: 'tool', tags: ['climb'] },
  { id: 'scarf', name: 'Wool scarf', description: 'Thick, a little damp. It has covered your face in worse places.', category: 'garment', slot: 'head', tags: ['cloth'] },
  { id: 'lamp', name: 'Hand lamp', description: 'A steady, honest light in a brass cage.', category: 'light', slot: 'light', sockets: 1, tags: ['lamp'] },
  { id: 'cracked_lamp', name: 'Cracked lamp', description: 'The glass is splintered and the light comes out sickly and low.', category: 'light', slot: 'light', sockets: 1, tags: ['lamp_dim'] },
  { id: 'bell', name: 'Tin bell', description: 'Throw it far enough and it sounds like a person.', category: 'consumable', tags: ['noisemaker'] },
  { id: 'flare', name: 'Flare', description: 'One struck match from a white, ferocious fire.', category: 'consumable', tags: ['flare'] },
  { id: 'glimmer_shard', name: 'Glimmer shard', description: 'A crystal splinter that holds a little light of its own.', category: 'material', tags: ['glow'] },
  { id: 'glimmer_tooth', name: 'Glimmerjaw tooth', description: 'Long, faintly luminous, still faintly warm.', category: 'curio', tags: ['trophy'] },
  { id: 'spore_pod', name: 'Spore pod', description: 'Soft as a plum, sweet-smelling, closed tight.', category: 'material', tags: ['spore'] },
  { id: 'brass_cog', name: 'Brass cog', description: 'A hand-sized gear, bright where it was never exposed to the air.', category: 'material', tags: ['gears'] },
  { id: 'dormant_core', name: 'Dormant core', description: 'A dull green cylinder. It is warm, and it hums when you are not paying attention.', category: 'curio', tags: ['core'] },
  { id: 'nest_down', name: 'Nest down', description: 'Pale, impossibly soft fibre. It swallows sound.', category: 'material', tags: ['muffle'] },
  { id: 'shed_scale', name: 'Shed scale', description: 'A plate the size of a saucer, dark and tough as horn.', category: 'material', tags: ['tough'] },
  { id: 'salvaged_timber', name: 'Salvaged timber', description: 'Grey, dry, and still straight. Somebody built with this once.', category: 'material', tags: [] },
  { id: 'scrap_iron', name: 'Scrap iron', description: 'Bent bars and flat plate, rusted to the colour of old blood.', category: 'material', tags: [] },
  {
    id: 'glimmer_lens',
    name: 'Glimmer lens',
    description: 'A disc of crystal ground thin. Held to a light, it seems to take an interest.',
    category: 'relic',
    tags: [],
    relic: { grants: ['lens_bright'], drawbacks: ['lens_glare'], fits: ['light'] },
  },
];
