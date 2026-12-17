// The expanded Lantern Galleries: ordinary hexes to search, four special locations, and the clues that point at them.
// Everything here is data. The rules live in systems/interact and state/expedition.
import type { CodexDef } from '../systems/codex/types.js';
import type { ClueDef, PoiDef, RegionHexDef, SalvageEntry } from '../systems/world/types.js';

const DARK = [{ tag: 'lamp' }, { tag: 'lamp_dim' }, { tag: 'glow' }];
const NOT_DAZED = { not: { tag: 'dazed' } } as const;

const hex = (q: number, r: number, name: string, description: string, extra: Partial<RegionHexDef> = {}): RegionHexDef => ({ coord: { q, r }, name, description, ...extra });
const salv = (...entries: [string, number, number][]): SalvageEntry[] => entries.map(([item, chance, qty]) => ({ item, chance, qty }));

// ---- the four special locations -------------------------------------------------------------------------------

const OBSERVATORY: PoiDef = {
  id: 'rotunda_dome',
  name: 'A dome under the rubble',
  description: 'The curve of something built, half buried.',
  kind: 'site',
  hidden: true,
  site: {
    discovery: 'Under the fallen stone you find a brass-ribbed curve that is far too regular to be rock. A buried dome, with an arch at its foot.',
    actions: [
      {
        id: 'dig_entrance',
        label: 'Dig out the arch',
        tip: 'Clear the fallen stone from the entrance. Needs something to dig with.',
        req: { need: [{ tag: 'dig' }], hint: 'The arch is buried under a slope of fallen stone. You would need something to dig with.' },
        hazard: { chance: 0.6, damage: 2, text: 'Choking dust rolls out of the cut and you cough yourself raw.', avoid: [{ tag: 'filter' }], safeText: 'You pull the scarf over your face and the dust does not trouble you.' },
        setsStage: { id: 'observatory', to: 1 },
        once: true,
        text: 'An hour of careful digging, and the arch stands clear: a low door of green brass, ajar.',
      },
      {
        id: 'strip_brass',
        label: 'Prise brass from the housings',
        tip: 'Bolted brass fittings you could take away. Needs leverage.',
        needsStage: { id: 'observatory', atLeast: 1 },
        req: { need: [{ tag: 'pry' }], hint: 'The fittings are bolted tight. You would need something to pry with.' },
        deposit: { id: 'observatory_brass', total: 2 },
        yields: [{ item: 'brass_cog', qty: 1 }],
        text: 'A gear the size of your hand comes free of its housing, bright where it was never touched by air.',
      },
      {
        id: 'read_instruments',
        label: 'Search the instrument hall',
        tip: 'Look through the brass cabinets. It is dark inside.',
        needsStage: { id: 'observatory', atLeast: 1 },
        req: { any: DARK, hint: 'It is far too dark in there to see anything.' },
        yields: [{ item: 'star_chart', qty: 1 }],
        once: true,
        codex: 'observatory_charts',
        text: 'In a drawer, leaves of etched brass: a map of a sky, with the tunnels marked on it as if they were stars.',
      },
      {
        id: 'power_orrery',
        label: 'Power the orrery',
        tip: 'The machinery at the heart of the dome has a socket for a core.',
        needsStage: { id: 'observatory', atLeast: 1 },
        req: { need: [{ tag: 'core' }], hint: 'The orrery has an empty socket and no power. A dormant core might fit.' },
        setsStage: { id: 'observatory', to: 2 },
        change: 'orrery_powered',
        reveals: true,
        once: true,
        codex: 'observatory_orrery',
        text: 'The core clicks home. Brass rings begin to turn, and on the dome above you the whole of the galleries is drawn in light.',
      },
    ],
  },
};

const VEINS: PoiDef = {
  id: 'vein_wall',
  name: 'The living vein',
  description: 'A blue seam, thick as an arm, running through the wall.',
  kind: 'site',
  site: {
    discovery: 'The wall here is veined with something blue and faintly warm.',
    actions: [
      {
        id: 'pry_fragment',
        label: 'Pry out a loose fragment',
        tip: 'One piece has already worked loose. A bar or a pick would free it.',
        req: { any: [{ tag: 'force' }, { tag: 'pick' }], hint: 'The fragment is wedged tight. You would need something to pry with.' },
        deposit: { id: 'crystal_vein', total: 4 },
        yields: [{ item: 'crystal_ore', qty: 1 }],
        once: true,
        text: 'The fragment comes away with a crack and lies glowing in your hand.',
      },
      {
        id: 'mine_vein',
        label: 'Work the vein',
        tip: 'Hard mineral. Needs a pick, and a careful hand.',
        req: { need: [{ tag: 'pick' }], hint: 'The vein is far too hard to work without a pick.' },
        deposit: { id: 'crystal_vein', total: 4 },
        yields: [{ item: 'crystal_ore', qty: 1 }],
        hazard: { chance: 0.35, damage: 3, injury: 'wound', interrupts: true, text: 'The vein splits the wrong way and a slab comes down. You scramble clear with nothing.', avoid: [{ tag: 'tough' }], safeText: 'You hold the shed scale up against the flying splinters and keep working.' },
        text: 'You find the grain and the crystal comes out in a clean, blue knuckle.',
      },
    ],
  },
};

const GARDEN_DROP: PoiDef = {
  id: 'garden_drop',
  name: 'The drop',
  description: 'The floor stops. Far below, green.',
  kind: 'site',
  site: {
    discovery: 'The floor ends in a cliff. Below, terraces of growing things hang in the dark, lit from within.',
    actions: [
      {
        id: 'descend',
        label: 'Climb down to the terraces',
        tip: 'A long climb. A rope will do; a hook is safer.',
        req: { need: [{ tag: 'climb' }, { not: { tag: 'no_climb' } }], hint: 'It is a long way down. You need a rope, and two good legs.' },
        hazard: { chance: 0.4, damage: 4, injury: 'fracture', text: 'A knot slips and you fall the last stretch.', avoid: [{ tag: 'grapple' }], safeText: 'The hook bites deep and you lower yourself down it, hand over hand.' },
        setsStage: { id: 'gardens', to: 1 },
        once: true,
        text: 'The terraces open around you, warm and fragrant and quietly alive.',
      },
      {
        id: 'gather_by_hand',
        label: 'Gather the moss by hand',
        tip: 'It is beautiful, and fragile.',
        needsStage: { id: 'gardens', atLeast: 1 },
        fails: true,
        hazard: { chance: 0.3, damage: 1, text: 'A puff of spores catches you in the face.', avoid: [{ tag: 'filter' }], safeText: 'The scarf keeps the spores out.' },
        text: 'The moss wilts in your fingers and goes grey. A fragile thing like this needs a proper jar.',
      },
      {
        id: 'collect_moss',
        label: 'Collect lumen moss',
        tip: 'Needs a specimen kit.',
        needsStage: { id: 'gardens', atLeast: 1 },
        req: { need: [{ tag: 'specimen' }], hint: 'Fragile living things like this need a specimen kit.' },
        deposit: { id: 'lumen_moss', total: 3 },
        yields: [{ item: 'lumen_moss', qty: 1 }],
        codex: 'gardens_moss',
        text: 'The tongs lift a cushion of moss into the jar. It goes on glowing.',
      },
      {
        id: 'cut_leaves',
        label: 'Cut sweetleaf from the vines',
        tip: 'A medicinal plant. The vines are tough.',
        needsStage: { id: 'gardens', atLeast: 1 },
        req: { need: [{ tag: 'cut' }], hint: 'The vines are too tough to tear by hand. You need a blade.' },
        deposit: { id: 'sweetleaf', total: 3 },
        yields: [{ item: 'sweet_leaf', qty: 2 }],
        hazard: { chance: 0.25, damage: 2, text: 'The cut vine whips back across your hand.', avoid: [{ tag: 'filter' }] },
        text: 'A few cuts and a bundle of pale, sweet-smelling leaves is yours.',
      },
      {
        id: 'reach_platforms',
        label: 'Reach the high platforms',
        tip: 'Seeds hang above the terraces, well out of reach.',
        needsStage: { id: 'gardens', atLeast: 1 },
        req: { need: [{ tag: 'grapple' }], hint: 'The upper platforms are out of reach of a rope alone. A hook might catch them.' },
        deposit: { id: 'garden_pods', total: 2 },
        yields: [{ item: 'spore_pod', qty: 1 }],
        text: 'The hook finds a root, and you swing across to the platform and take a pod.',
      },
    ],
  },
};

const ARCHIVE: PoiDef = {
  id: 'archive_door',
  name: 'A tall dark doorway in the water',
  description: 'Black water, and something square standing up out of it.',
  kind: 'site',
  hidden: true,
  site: {
    discovery: 'Down the drowned steps, a doorway stands in the black water. Beyond it are rows of shelves.',
    actions: [
      {
        id: 'wade_in',
        label: 'Wade into the flooded stacks',
        tip: 'Cold, dark and deep. A rope helps you keep your feet.',
        req: { any: DARK, hint: 'It is pitch dark in there.' },
        hazard: { chance: 0.5, damage: 2, text: 'The cold takes the strength from your legs.', avoid: [{ tag: 'climb' }], safeText: 'You tie off the rope to the doorframe and keep your footing.' },
        setsStage: { id: 'archive', to: 1 },
        once: true,
        text: 'Waist-deep, you make out aisles of shelving, and at the far end a vault door.',
      },
      {
        id: 'force_vault',
        label: 'Force the vault door',
        tip: 'Rusted shut. Needs leverage.',
        needsStage: { id: 'archive', atLeast: 1 },
        req: { need: [{ tag: 'force' }], hint: 'The door is rusted into its frame. It would take leverage.' },
        setsStage: { id: 'archive', to: 2 },
        once: true,
        text: 'With a shriek the door gives. Behind it is a pump housing, and a cold, silent machine.',
      },
      {
        id: 'restart_pump',
        label: 'Restart the pump',
        tip: 'Wants a missing gear and a source of power.',
        needsStage: { id: 'archive', atLeast: 2 },
        req: { need: [{ tag: 'core' }], consume: [{ item: 'brass_cog', qty: 1 }], hint: 'The pump needs power and a missing gear: a dormant core, and a brass cog.' },
        setsStage: { id: 'archive', to: 3 },
        change: 'archive_drained',
        once: true,
        text: 'The cog meshes, the core hums, and the pump coughs. Slowly, the black water drains away down the aisles.',
      },
      {
        id: 'read_records',
        label: 'Search the dry shelves',
        tip: 'Records, plans, and things that were stored here for a reason.',
        needsStage: { id: 'archive', atLeast: 3 },
        req: { any: DARK, hint: 'It is too dark to read.' },
        deposit: { id: 'archive_shelves', total: 3 },
        yields: [{ item: 'archive_plans', qty: 1 }],
        codex: 'archive_records',
        text: 'A folder of plans, still legible, tied with waxed thread.',
      },
    ],
  },
};

const BURIED_BONES: PoiDef = {
  id: 'gut_bones',
  name: 'Something pale in the floor',
  description: 'A curve of stone that is not quite stone.',
  kind: 'site',
  hidden: true,
  site: {
    discovery: 'Between two slabs, the pale curve of something that was once alive, long enough to have been a rib.',
    actions: [
      {
        id: 'dig_fossil',
        label: 'Dig out the fossil',
        tip: 'Buried. Needs something to dig with.',
        req: { need: [{ tag: 'dig' }], hint: 'It is buried under packed grit. You would need something to dig with.' },
        deposit: { id: 'gut_fossils', total: 2 },
        yields: [{ item: 'fossil_plate', qty: 1 }],
        text: 'You work the grit away until a slab of old stone comes free, with a delicate animal pressed into it.',
      },
    ],
  },
};

// ---- ordinary hexes ----------------------------------------------------------------------------------------------

const clue = (id: string, q: number, r: number, text: string, when?: ClueDef['when']): ClueDef => ({ id, about: { q, r }, text, when });

export const NEW_HEXES: RegionHexDef[] = [
  hex(-1, -1, 'The Collapsed Rotunda', 'A round chamber under a fall of rock. The ceiling was once a perfect dome.', {
    location: { id: 'collapsed_rotunda', pois: [OBSERVATORY] },
    salvage: salv(['scrap_iron', 0.4, 1]),
    searchLimit: 2,
    reveals: ['rotunda_dome'],
  }),
  hex(2, -1, 'The Vein Chamber', 'The walls are ribbed with blue light, like the inside of a lantern.', { location: { id: 'vein_chamber', pois: [VEINS] } }),
  hex(1, 1, 'The Hanging Gardens', 'A ledge on the lip of a great shaft, and in the shaft, a garden.', { location: { id: 'hanging_gardens', pois: [GARDEN_DROP] } }),
  hex(-2, 1, 'The Drowned Steps', 'Stairs leading down into black, still water.', {
    location: { id: 'drowned_steps', pois: [ARCHIVE] },
    salvage: salv(['bandage', 0.25, 1], ['scrap_iron', 0.3, 1]),
    searchLimit: 2,
    reveals: ['archive_door'],
  }),
  hex(-2, 0, 'The Dripping Landing', 'A wet ledge under a ceiling that never stops weeping.', { salvage: salv(['scrap_iron', 0.5, 1], ['salvaged_timber', 0.3, 1]) }),
  hex(0, -2, 'The Fungus Ledge', 'Pale shelves of fungus climb the wall in tiers.', { salvage: salv(['spore_pod', 0.35, 1]) }),
  hex(1, -2, 'The Broken Stair', 'A staircase that stops in the middle of the air.', { salvage: salv(['salvaged_timber', 0.5, 1], ['scrap_iron', 0.3, 1]) }),
  hex(2, 0, 'The Narrow Gut', 'A tunnel so tight your pack scrapes both walls.', {
    salvage: salv(['scrap_iron', 0.3, 1]),
    reveals: ['gut_bones'],
    searchLimit: 2,
    location: { id: 'narrow_gut', pois: [BURIED_BONES] },
    clues: [clue('gut_gardens', 1, 1, 'Cool, damp air drifts up from the south-west, and it smells sweet. A great hollow, with growing things.', [NOT_DAZED])],
  }),
  hex(0, 2, 'The Low Tunnel', 'You walk it bent double.', { salvage: salv(['salvaged_timber', 0.4, 1], ['bandage', 0.15, 1]) }),
  hex(-1, 2, 'The Soot Alcove', 'An old hearth, long cold, and the black of a thousand fires on the roof.', { salvage: salv(['scrap_iron', 0.4, 1], ['brass_cog', 0.12, 1]) }),
  hex(-2, 2, 'The Slick Passage', 'Smooth, wet stone and the sound of water somewhere below.', {
    salvage: salv(['bandage', 0.2, 1], ['scrap_iron', 0.3, 1]),
    clues: [clue('passage_archive', -2, 1, 'Water drips steadily just to the north, into something deep and echoing. Something tall and square stands in it.', [{ any: DARK }])],
  }),
];

/** Searching and clues for the hexes that already existed. Merged in by `content/world.ts`. */
export const HEX_ADDONS: Record<string, Partial<RegionHexDef>> = {
  '-1,0': {
    clues: [clue('shaft_rotunda', -1, -1, 'Chips of white plaster and brass filings lie in the dust, fallen from somewhere to the north.', [{ any: [{ trait: 'keen_eyed' }, { trait: 'tinkerer' }] }, NOT_DAZED])],
  },
  '-1,1': { salvage: salv(['scrap_iron', 0.3, 1], ['brass_cog', 0.1, 1]), searchLimit: 2 },
  '0,1': { salvage: salv(['salvaged_timber', 0.4, 1]), searchLimit: 1 },
  '1,-1': {
    salvage: salv(['glimmer_shard', 0.2, 1]),
    searchLimit: 1,
    clues: [clue('run_veins', 2, -1, 'The hum in the east wall is louder, and not entirely the note of crystal. Something dense lies that way.', [{ any: [{ trait: 'keen_eyed' }, { tag: 'glow' }] }, NOT_DAZED])],
  },
};

export const SITE_CODEX: CodexDef[] = [
  { id: 'site_rotunda_dome', category: 'place', title: 'The buried dome', note: 'Under the rubble in the north-west: a dome with a door. I will need a spade, and a light.' },
  { id: 'site_archive_door', category: 'place', title: 'The drowned archive', note: 'A doorway under black water, and shelves beyond. I could not see how far they went.' },
  { id: 'site_gut_bones', category: 'place', title: 'Bones in the floor', note: 'Something enormous was buried here. The edges show, nothing more.' },
  { id: 'observatory_charts', category: 'technology', title: 'The star chart', note: 'Brass leaves etched with a sky nobody has seen from here, and the tunnels marked as if they were stars.' },
  { id: 'observatory_orrery', category: 'technology', title: 'The orrery', note: 'It woke for a dormant core. It remembers more of this place than I ever will.' },
  { id: 'gardens_moss', category: 'phenomenon', title: 'Lumen moss', note: 'It keeps glowing in a jar. It does not like being touched; it likes tongs.' },
  { id: 'archive_records', category: 'technology', title: 'The archive plans', note: 'Plans for things I have never seen built. Somebody wanted this remembered.' },
];
