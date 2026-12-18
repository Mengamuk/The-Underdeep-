// The expanded Lantern Galleries: ordinary hexes to search, four special locations, and the clues that point at them.
// Everything here is data. The rules live in systems/interact and state/expedition.
import type { CodexDef } from '../systems/codex/types.js';
import type { ClueDef, PoiDef, RegionHexDef, SalvageEntry } from '../systems/world/types.js';

export const salv = (...entries: [string, number, number][]): SalvageEntry[] => entries.map(([item, chance, qty]) => ({ item, chance, qty }));

export const DARK = [{ tag: 'lamp' }, { tag: 'lamp_dim' }, { tag: 'glow' }];
export const NOT_DAZED = { not: { tag: 'dazed' } } as const;

export const hex = (q: number, r: number, name: string, description: string, extra: Partial<RegionHexDef> = {}): RegionHexDef => ({ coord: { q, r }, name, description, ...extra });

// ---- the four special locations -------------------------------------------------------------------------------

export const OBSERVATORY: PoiDef = {
  id: 'rotunda_dome',
  name: 'A dome under the rubble',
  description: 'The curve of something built, half buried.',
  kind: 'site',
  hidden: true,
  site: {
    actions: [
      {
        id: 'dig_entrance',
        label: 'Dig out the arch',
        tip: 'Clear the fallen stone from the entrance. Needs something to dig with.',
        req: { need: [{ tag: 'dig' }], hint: 'The arch is buried under a slope of fallen stone. You would need something to dig with.' },
        hazard: { chance: 0.6, damage: 2, avoid: [{ tag: 'filter' }] },
        setsStage: { id: 'observatory', to: 1 },
        triggers: { poi: 'lurk_rotunda', chance: 0.3 },
        once: true,
      },
      {
        id: 'strip_brass',
        label: 'Prise brass from the housings',
        tip: 'Bolted brass fittings you could take away. Needs leverage.',
        needsStage: { id: 'observatory', atLeast: 1 },
        req: { need: [{ tag: 'pry' }], hint: 'The fittings are bolted tight. You would need something to pry with.' },
        deposit: { id: 'observatory_brass', total: 2 },
        yields: [{ item: 'brass_cog', qty: 1 }],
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
      },
    ],
  },
};

export const VEINS: PoiDef = {
  id: 'vein_wall',
  name: 'The living vein',
  description: 'A blue seam, thick as an arm, running through the wall.',
  kind: 'site',
  site: {
    actions: [
      {
        id: 'pry_fragment',
        label: 'Pry out a loose fragment',
        tip: 'One piece has already worked loose. A bar or a pick would free it.',
        req: { any: [{ tag: 'force' }, { tag: 'pick' }], hint: 'The fragment is wedged tight. You would need something to pry with.' },
        deposit: { id: 'crystal_vein', total: 4 },
        yields: [{ item: 'crystal_ore', qty: 1 }],
        once: true,
      },
      {
        id: 'mine_vein',
        label: 'Work the vein',
        tip: 'Hard mineral. Needs a pick, and a careful hand.',
        req: { need: [{ tag: 'pick' }], hint: 'The vein is far too hard to work without a pick.' },
        deposit: { id: 'crystal_vein', total: 4 },
        yields: [{ item: 'crystal_ore', qty: 1 }],
        triggers: { poi: 'lurk_veins', chance: 0.2 },
        hazard: { chance: 0.35, damage: 3, injury: 'wound', interrupts: true, avoid: [{ tag: 'tough' }] },
      },
    ],
  },
};

export const GARDEN_DROP: PoiDef = {
  id: 'garden_drop',
  name: 'The drop',
  description: 'The floor stops. Far below, green.',
  kind: 'site',
  site: {
    actions: [
      {
        id: 'descend',
        label: 'Climb down to the terraces',
        tip: 'A long climb. A rope will do; a hook is safer.',
        req: { need: [{ tag: 'climb' }, { not: { tag: 'no_climb' } }], hint: 'It is a long way down. You need a rope, and two good legs.' },
        hazard: { chance: 0.4, damage: 4, injury: 'fracture', avoid: [{ tag: 'grapple' }] },
        setsStage: { id: 'gardens', to: 1 },
        once: true,
      },
      {
        id: 'gather_by_hand',
        label: 'Gather the moss by hand',
        tip: 'It is beautiful, and fragile.',
        needsStage: { id: 'gardens', atLeast: 1 },
        fails: true,
        hazard: { chance: 0.3, damage: 1, avoid: [{ tag: 'filter' }] },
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
      },
      {
        id: 'cut_leaves',
        label: 'Cut sweetleaf from the vines',
        tip: 'A medicinal plant. The vines are tough.',
        needsStage: { id: 'gardens', atLeast: 1 },
        req: { need: [{ tag: 'cut' }], hint: 'The vines are too tough to tear by hand. You need a blade.' },
        deposit: { id: 'sweetleaf', total: 3 },
        yields: [{ item: 'sweet_leaf', qty: 2 }],
        hazard: { chance: 0.25, damage: 2, avoid: [{ tag: 'filter' }] },
      },
      {
        id: 'reach_platforms',
        label: 'Reach the high platforms',
        tip: 'Seeds hang above the terraces, well out of reach.',
        needsStage: { id: 'gardens', atLeast: 1 },
        req: { need: [{ tag: 'grapple' }], hint: 'The upper platforms are out of reach of a rope alone. A hook might catch them.' },
        deposit: { id: 'garden_pods', total: 2 },
        yields: [{ item: 'spore_pod', qty: 1 }],
      },
    ],
  },
};

export const ARCHIVE: PoiDef = {
  id: 'archive_door',
  name: 'A tall dark doorway in the water',
  description: 'Black water, and something square standing up out of it.',
  kind: 'site',
  hidden: true,
  site: {
    actions: [
      {
        id: 'wade_in',
        label: 'Wade into the flooded stacks',
        tip: 'Cold, dark and deep. A rope helps you keep your feet.',
        req: { any: DARK, hint: 'It is pitch dark in there.' },
        hazard: { chance: 0.5, damage: 2, avoid: [{ tag: 'climb' }] },
        setsStage: { id: 'archive', to: 1 },
        once: true,
      },
      {
        id: 'force_vault',
        label: 'Force the vault door',
        tip: 'Rusted shut. Needs leverage.',
        needsStage: { id: 'archive', atLeast: 1 },
        req: { need: [{ tag: 'force' }], hint: 'The door is rusted into its frame. It would take leverage.' },
        setsStage: { id: 'archive', to: 2 },
        once: true,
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
      },
    ],
  },
};

export const BURIED_BONES: PoiDef = {
  id: 'gut_bones',
  name: 'Something pale in the floor',
  description: 'A curve of stone that is not quite stone.',
  kind: 'site',
  hidden: true,
  site: {
    actions: [
      {
        id: 'dig_fossil',
        label: 'Dig out the fossil',
        tip: 'Buried. Needs something to dig with.',
        req: { need: [{ tag: 'dig' }], hint: 'It is buried under packed grit. You would need something to dig with.' },
        deposit: { id: 'gut_fossils', total: 2 },
        yields: [{ item: 'fossil_plate', qty: 1 }],
        triggers: { poi: 'lurk_bones', chance: 0.25 },
      },
    ],
  },
};


// ---- the five places that used to be scripted scenes: now objects you work with --------------------------------

export const GARDEN_HEART: PoiDef = {
  id: 'garden_heart',
  name: 'The breathing garden',
  description: 'Pale vines, shivering slowly.',
  kind: 'site',
  site: {
    actions: [
      {
        id: 'pick_pod',
        label: 'Pick a spore pod',
        tip: 'Soft, sweet-smelling, closed tight.',
        deposit: { id: 'garden_pods_a', total: 3 },
        yields: [{ item: 'spore_pod', qty: 1 }],
        hazard: { chance: 0.35, damage: 1, avoid: [{ tag: 'filter' }] },
        codex: 'breathing_garden',
      },
      {
        id: 'wet_eyes',
        label: 'Rub the dew in your eyes',
        tip: 'It stings. Some say it lets you see in the dark.',
        grants: 'lantern_eyed',
        once: true,
        codex: 'garden_breath',
      },
    ],
  },
};

export const LIFT: PoiDef = {
  id: 'the_lift',
  name: 'The dead lift',
  description: 'A brass cage in a dead shaft.',
  kind: 'site',
  site: {
    actions: [
      {
        id: 'climb_for_cog',
        label: 'Climb the cage for a cog',
        tip: 'A cog is missing, and another sits in the housing above.',
        req: { need: [{ tag: 'climb' }, { not: { tag: 'no_climb' } }], hint: 'Rope, and good legs' },
        deposit: { id: 'lift_cog', total: 1 },
        yields: [{ item: 'brass_cog', qty: 1 }],
        hazard: { chance: 0.3, damage: 3, injury: 'fracture', avoid: [{ tag: 'grapple' }], interrupts: true },
      },
      {
        id: 'repair_lift',
        label: 'Set the cog and wake the lift',
        tip: 'One gear is missing from the winding drum.',
        req: { any: [{ tag: 'mechanical' }, { tag: 'pry' }], consume: [{ item: 'brass_cog', qty: 1 }], hint: 'A brass cog, and a way to fit it' },
        change: 'lift_repaired',
        once: true,
        codex: 'silent_lift',
      },
    ],
  },
};

export const MACHINE: PoiDef = {
  id: 'the_machine',
  name: 'The sleeping machine',
  description: 'Barn-sized, warm, and ticking.',
  kind: 'site',
  site: {
    actions: [
      {
        id: 'listen',
        label: 'Press an ear to it',
        tip: 'The tick has a pattern.',
        grants: 'hum_in_the_bones',
        once: true,
        codex: 'sleeping_machine',
      },
      {
        id: 'open_panel',
        label: 'Pry open a side panel',
        tip: 'Gears sit loose behind the plate.',
        req: { need: [{ tag: 'pry' }], hint: 'Something to pry with' },
        deposit: { id: 'machine_cogs', total: 2 },
        yields: [{ item: 'brass_cog', qty: 1 }],
        hazard: { chance: 0.3, damage: 2, avoid: [{ tag: 'quiet' }, { tag: 'muffle' }] },
      },
      {
        id: 'take_core',
        label: 'Lift out the core',
        tip: 'It will not like that.',
        req: { need: [{ tag: 'pry' }], hint: 'Something to pry with' },
        yields: [{ item: 'dormant_core', qty: 1 }],
        hazard: { chance: 0.5, damage: 3, injury: 'concussion', avoid: [{ tag: 'muffle' }], interrupts: true },
        once: true,
        codex: 'machine_map',
      },
    ],
  },
};

export const NEST: PoiDef = {
  id: 'the_nest',
  name: 'The empty nest',
  description: 'A bowl of fibre in the angle of the rock.',
  kind: 'site',
  site: {
    actions: [
      { id: 'sift_bedding', label: 'Sift the bedding', tip: 'Pale, impossibly soft fibre.', deposit: { id: 'nest_down_d', total: 2 }, yields: [{ item: 'nest_down', qty: 1 }], codex: 'tenant_sign' },
      { id: 'take_scale', label: 'Take a shed scale', tip: 'Dark and tough as horn.', deposit: { id: 'nest_scale', total: 1 }, yields: [{ item: 'shed_scale', qty: 1 }] },
      { id: 'read_marks', label: 'Read the claw marks', tip: 'Height, spacing, direction.', grants: 'reader_of_signs', once: true, codex: 'the_tenant' },
    ],
  },
};

export const SEALED_GATE: PoiDef = {
  id: 'sealed_gate',
  name: 'A chained gate',
  description: 'Rust-fat chain and a padlock the size of a fist.',
  kind: 'site',
  site: {
    actions: [
      { id: 'cut_chain', label: 'Cut the chain', tip: 'Needs something with an edge.', req: { need: [{ tag: 'cut' }], hint: 'Something to cut with' }, setsStage: { id: 'gate', to: 1 }, once: true },
      { id: 'search_store', label: 'Search the storeroom', tip: 'Supplies, left in a hurry.', needsStage: { id: 'gate', atLeast: 1 }, deposit: { id: 'gate_store', total: 3 }, yields: [{ item: 'bandage', qty: 1 }] },
    ],
  },
};

export const SPORE_HOLLOW: PoiDef = {
  id: 'spore_hollow',
  name: 'The spore-choked hollow',
  description: 'The air is thick and gold.',
  kind: 'site',
  site: {
    actions: [
      {
        id: 'gather_sweetleaf',
        label: 'Gather sweetleaf in the haze',
        tip: 'The spores are the danger. A scarf keeps them out.',
        deposit: { id: 'hollow_leaf', total: 3 },
        yields: [{ item: 'sweet_leaf', qty: 1 }],
        hazard: { chance: 0.6, damage: 2, avoid: [{ tag: 'filter' }, { tag: 'spore_resist' }] },
      },
    ],
  },
};

export const HAIRLINE_CRACK: PoiDef = {
  id: 'hairline_crack',
  name: 'A hairline crack',
  description: 'Easy to miss.',
  kind: 'site',
  hidden: false,
  site: {
    actions: [
      {
        id: 'squeeze_through',
        label: 'Squeeze through the crack',
        tip: 'Only a careful eye finds the way.',
        req: { any: [{ trait: 'keen_eyed' }, { trait: 'reader_of_signs' }], hint: 'A sharp eye' },
        setsStage: { id: 'crack', to: 1 },
        once: true,
      },
      { id: 'cache', label: 'Open the hidden cache', tip: 'Someone hid this on purpose.', needsStage: { id: 'crack', atLeast: 1 }, deposit: { id: 'crack_cache', total: 2 }, yields: [{ item: 'scrap_iron', qty: 1 }] },
    ],
  },
};

/** Things that live here unseen until something disturbs them. */
export const lurker = (id: string, combatId: string): PoiDef => ({ id, name: 'Something lurking', description: 'It was here all along.', kind: 'hostile', combatId, hidden: true });

// ---- ordinary hexes ----------------------------------------------------------------------------------------------

export const clue = (id: string, q: number, r: number, text: string, when?: ClueDef['when']): ClueDef => ({ id, about: { q, r }, text, when });

export const NEW_HEXES: RegionHexDef[] = [
  hex(-1, -1, 'The Collapsed Rotunda', 'A round chamber under a fall of rock. The ceiling was once a perfect dome.', {
    location: { id: 'collapsed_rotunda', pois: [OBSERVATORY, lurker('lurk_rotunda', 'gnawling_den')] },
    salvage: salv(['scrap_iron', 0.4, 1]),
    searchLimit: 2,
    reveals: ['rotunda_dome'],
  }),
  hex(2, -1, 'The Vein Chamber', 'The walls are ribbed with blue light, like the inside of a lantern.', { location: { id: 'vein_chamber', pois: [VEINS, lurker('lurk_veins', 'gnawling_den')] } }),
  hex(1, 1, 'The Hanging Gardens', 'A ledge on the lip of a great shaft, and in the shaft, a garden.', { location: { id: 'hanging_gardens', pois: [GARDEN_DROP] } }),
  hex(-2, 1, 'The Drowned Steps', 'Stairs leading down into black, still water.', {
    location: { id: 'drowned_steps', pois: [ARCHIVE] },
    salvage: salv(['bandage', 0.25, 1], ['scrap_iron', 0.3, 1]),
    searchLimit: 2,
    reveals: ['archive_door'],
  }),
  hex(-2, 0, 'The Dripping Landing', 'A wet ledge under a ceiling that never stops weeping.', { salvage: salv(['scrap_iron', 0.5, 1], ['salvaged_timber', 0.3, 1]), location: { id: 'dripping_landing', pois: [lurker('lurk_m2_0', 'gnawling_den')] }, ambush: { poi: 'lurk_m2_0', chance: 0.2 } }),
  hex(0, -2, 'The Fungus Ledge', 'Pale shelves of fungus climb the wall in tiers.', { salvage: salv(['spore_pod', 0.35, 1]), location: { id: 'fungus_ledge', pois: [lurker('lurk_0_m2', 'gnawling_den')] }, ambush: { poi: 'lurk_0_m2', chance: 0.2 } }),
  hex(1, -2, 'The Broken Stair', 'A staircase that stops in the middle of the air.', { salvage: salv(['salvaged_timber', 0.5, 1], ['scrap_iron', 0.3, 1]) }),
  hex(2, 0, 'The Narrow Gut', 'A tunnel so tight your pack scrapes both walls.', {
    salvage: salv(['scrap_iron', 0.3, 1]),
    reveals: ['gut_bones'],
    searchLimit: 2,
    location: { id: 'narrow_gut', pois: [BURIED_BONES, lurker('lurk_bones', 'gnawling_den')] },
    clues: [clue('gut_gardens', 1, 1, 'Cool, damp air drifts up from the south-west, and it smells sweet. A great hollow, with growing things.', [NOT_DAZED])],
  }),
  hex(0, 2, 'The Low Tunnel', 'You walk it bent double.', { salvage: salv(['salvaged_timber', 0.4, 1], ['bandage', 0.15, 1]), location: { id: 'low_tunnel', pois: [lurker('lurk_0_2', 'gnawling_den')] }, ambush: { poi: 'lurk_0_2', chance: 0.2 } }),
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
