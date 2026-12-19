// Save migrations. Each one is a pure function from one raw version to the next. They never read live
// content: a migration must keep working after the content it was written against has changed, so the
// few facts they need about older versions are frozen in the tables below.
export const CURRENT_VERSION = 9;
export const SAVE_FORMAT = 'underdeep-save';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;
export type Migration = (state: Raw) => Raw;

// ---- frozen facts about the v2 prototype -------------------------------------------------------
const V2_REGION = 'lantern_galleries';
const V2_HEXES = ['0,0', '1,0', '0,-1', '-1,0', '-1,1', '0,1', '1,-1'];
const V2_EQUIP: Record<string, 'hand' | 'head' | 'light'> = { hatchet: 'hand', scarf: 'head', lamp: 'light', cracked_lamp: 'light' };
/** v2 stored old_wound as a trait; it is a condition now. */
const V2_TRAIT_TO_CONDITION = ['old_wound'];

export const LEGACY_CODEX_IDS: Record<string, string> = { trait_old_wound: 'condition_old_wound' };

/** v2: flat character, `position`/`visited`/`mapRevealed`. v3: equipment, conditions, world, refuge. */
export const migrate2to3: Migration = (s) => {
  const old = s.character ?? {};
  const traits: Raw[] = (old.traits ?? []).filter((t: Raw) => !V2_TRAIT_TO_CONDITION.includes(t.id));
  const conditions = (old.traits ?? [])
    .filter((t: Raw) => V2_TRAIT_TO_CONDITION.includes(t.id))
    .map((t: Raw) => ({ id: t.id, severity: 'minor', revealed: t.revealed !== false, age: t.age ?? 0 }));

  const equipment: Raw = {};
  const inventory: Raw[] = [];
  for (const stack of old.inventory ?? []) {
    const slot = V2_EQUIP[stack.itemId];
    if (slot && !equipment[slot] && stack.quantity >= 1) {
      equipment[slot] = { itemId: stack.itemId, quantity: 1 };
      if (stack.quantity > 1) inventory.push({ itemId: stack.itemId, quantity: stack.quantity - 1 });
    } else inventory.push({ itemId: stack.itemId, quantity: stack.quantity });
  }

  const hexes: Record<string, string> = {};
  for (const key of s.visited ?? []) hexes[`${V2_REGION}:${key}`] = 'visited';
  if (s.mapRevealed) for (const key of V2_HEXES) if (!hexes[`${V2_REGION}:${key}`]) hexes[`${V2_REGION}:${key}`] = 'glimpsed';

  const pois: Raw = {};
  if ((s.visited ?? []).includes('1,-1')) pois.fallen_shard = { found: true, visits: 1, done: true };

  const changes: Record<string, number> = {};
  if ((s.flags ?? {}).w_lift === 1) changes.lift_repaired = 1;

  const { visited: _visited, mapRevealed: _mapRevealed, position, ...rest } = s;
  void _visited;
  void _mapRevealed;
  return {
    ...rest,
    version: 3,
    character: { id: 'player', name: old.name ?? 'Tamsin Vale', traits, conditions, equipment, inventory },
    world: {
      position: { region: V2_REGION, hex: { q: position?.q ?? 0, r: position?.r ?? 0 } },
      regions: { [V2_REGION]: 'entered' },
      hexes,
      pois,
      changes,
    },
    // `refuge` is intentionally absent: it is created from content when the save is loaded.
  };
};

/** v3: a single `combat` slot that was never used. v4: asynchronous encounters, engagement, death and caches. */
export const migrate3to4: Migration = (s) => {
  const { combat: _combat, ...rest } = s;
  void _combat;
  return {
    ...rest,
    version: 4,
    engagement: null,
    encounters: {},
    dead: null,
    world: { ...s.world, caches: s.world?.caches ?? [] },
  };
};

/** v5: persistent health and injuries, finite deposits, searched hexes, multi-stage locations, a live fight slot. */
export const migrate4to5: Migration = (s) => ({
  ...s,
  version: 5,
  fight: null,
  character: { ...s.character, health: s.character?.health ?? { current: 20, max: 20 }, injuries: s.character?.injuries ?? [] },
  world: { ...s.world, deposits: s.world?.deposits ?? {}, searched: s.world?.searched ?? {}, stages: s.world?.stages ?? {} },
});

/**
 * v6: the narrative scene engine is gone (no `encounter`, no `note`), fights carry events instead of a text log,
 * and the places that used to be scripted scenes are ordinary sites. A save that was mid-scene is simply no longer in one.
 */
export const migrate5to6: Migration = (s) => {
  const { encounter: _scene, note: _note, ...rest } = s;
  void _scene;
  void _note;
  const fight = s.fight ? (() => { const { log: _log, ...f } = s.fight; void _log; return { ...f, ambushed: false, events: [] }; })() : null;
  return { ...rest, version: 6, fight };
};

/**
 * v7: discoveries. What an older save already holds (in the pack, worn, or in the stores) counts as discovered,
 * so nobody loses sight of a recipe they could already use. Nothing is read from content.
 */
export const migrate6to7: Migration = (s) => {
  const keys = new Set<string>();
  const items = [...(s.character?.inventory ?? []), ...(s.refuge?.storage ?? [])];
  for (const i of items) if (i?.itemId) keys.add(`item:${i.itemId}`);
  for (const inst of Object.values(s.character?.equipment ?? {})) { const id = (inst as { itemId?: string } | null)?.itemId; if (id) keys.add(`item:${id}`); }
  for (const k of s.refuge?.discoveries ?? []) keys.add(k);
  // A save with no Refuge at all is repaired when it loads, and gets its discoveries then.
  return { ...s, version: 7, finds: [], ...(s.refuge ? { refuge: { ...s.refuge, discoveries: [...keys] } } : {}) };
};

/** v8: no distance in a fight. A fight in progress keeps going, with turn order from speed instead. */
export const migrate7to8: Migration = (s) => {
  const fight = s.fight ? (() => { const { distance: _d, ...f } = s.fight; void _d; return { ...f, clock: { you: 0, foe: 0 } }; })() : null;
  return { ...s, version: 8, fight };
};

/**
 * v9: buildings replace the room slots. The three starting buildings stand, the three new ones are open to build,
 * and a healer joins the residents. Whatever was stored stays. Work on old rooms is dropped, and nobody keeps a post.
 */
export const migrate8to9: Migration = (s) => {
  const bots = { rngState: ((s.rngState ?? 1) ^ 0x9e3779b9) >>> 0, list: [], log: [] };
  if (!s.refuge) return { ...s, version: 9, bots };
  const { rooms: _rooms, capacity: _cap, ...rest } = s.refuge;
  void _rooms; void _cap;
  const stand = (id: string, built: boolean) => ({ id, state: built ? 'built' : 'planned', progress: 0, garrison: [] as string[] });
  const people = (rest.inhabitants ?? []).map((p: { assignment?: { kind?: string } | null }) => ({ ...p, assignment: p.assignment?.kind === 'job' ? p.assignment : null }));
  if (!people.some((p: { id: string }) => p.id === 'ode')) people.unshift({ id: 'ode', name: 'Ode Marrow', traits: [], assignment: null });
  const jobs = (rest.jobs ?? []).filter((j: { kind: string }) => j.kind === 'production' || j.kind === 'research').map(({ roomId: _r, ...j }: { roomId?: string }) => { void _r; return j; });
  return { ...s, version: 9, bots, refuge: { ...rest, inhabitants: people, jobs, beds: [], buildings: [stand('entrepot', true), stand('bunks', true), stand('infirmary', true), stand('lumber_camp', false), stand('foundry', false), stand('farm', false)] } };
};

export const MIGRATIONS: Record<number, Migration> = { 2: migrate2to3, 3: migrate3to4, 4: migrate4to5, 5: migrate5to6, 6: migrate6to7, 7: migrate7to8, 8: migrate8to9 };

export class MigrationError extends Error {}

/** Runs every migration from `version` up to the current one. */
export function migrateState(version: number, state: Raw): Raw {
  if (version > CURRENT_VERSION) throw new MigrationError('This save was written by a newer version of the game.');
  let v = version;
  let s = state;
  while (v < CURRENT_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) throw new MigrationError(`Saves from version ${version} can no longer be opened.`);
    s = step(s);
    v += 1;
  }
  return s;
}
