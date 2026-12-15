# Milestone 2: Architecture proposal

Underdeep is an exploration and settlement RPG with tactical combat, traits, research, crafting and a shared Refuge.
The scene engine (text encounters) is one subsystem among several. This document is the proposal that precedes the changes.

## 1. Audit of the current repository

About 3,200 lines of TypeScript, 78 tests, zero runtime dependencies, strict mode.

### Reusable as is
| Component | Why it stays |
|---|---|
| Seeded RNG (`rng.ts`) | Injectable, state serializable. Every system will use it. |
| Hex geometry (`hex.ts`) | Pure axial maths. Works for world, regional and refuge-adjacent maps. |
| Scene engine (`conditions`, `effects`, `scene`) | Data-driven, pure, tested. It stays the engine for text encounters only. |
| Traits with hidden tags | The central design idea. Extended, not replaced. |
| Content DSL and validator | Pattern extends to every new content type. |
| Codex | Small, persistent. Gets its own module. |
| Test and build tooling | Works with no dependencies. |

### Limitations that block the intended game
1. **Character is a bag.** `Character` holds traits and inventory. No equipment slots, conditions, injuries or relics. Tags are
   computed from "everything carried", so a hatchet in the pack and a hatchet in hand are the same thing.
2. **Injuries are modelled as a trait** (`old_wound` with `fadesAfter`). It works, but traits are identity and injuries are state.
3. **The world is a flat list of hexes.** No regions, no locations containing several points of interest, no discovery states
   beyond `visited`, no persistent world changes other than string flags.
4. **Encounters hang directly off hexes.** A location with several places to explore cannot be expressed.
5. **No settlement.** Nothing models population, rooms, shared storage, production, research or construction.
6. **No combat boundary.** The scene engine would be tempted to absorb tactics. The contract that stops that does not exist yet.
7. **One flat `GameState`, one version number, no migration chain.** Adding a system means breaking old saves.
8. **UI is one 340-line file** that owns state, routing and all rendering.
9. **Stringly typed flags** (`w_*`, `k_*`) carry world state that should be structured.
10. **Folder `engine/` mixes** geometry, RNG, scene machinery, persistence and run-level logic.

## 2. Proposed structure

```
src/
  core/               rng.ts, hex.ts                      pure utilities, no game knowledge
  content/            registries, validation, data        (data only, plus validate.ts)
  systems/
    character/        model, traits, conditions, equipment, tags (the single source of hidden tags)
    inventory/        stacks, equip/unequip, slot rules
    world/            regions, locations, points of interest, discovery, travel
    scene/            conditions, effects, scene       (existing engine, moved, not rewritten)
    combat/           asynchronous combat: encounter records, preparation and help, pure automated resolution
    refuge/           population, facilities, rooms, storage, jobs, clock
    research/         research projects, recipes, crafting checks
    codex/            discoveries
  state/              GameState, new game, persistence, migrations
  ui/
    components/       reusable pieces (dom, tabs, cards, lists, hex map)
    screens/          refuge, world, character, inventory, journal, scene, start
    app.ts            the only module that holds UI state and talks to the engine
```

Rule: a system never imports from `ui/`, and systems depend only on the systems listed in the table below.

## 3. Dependencies between systems (as implemented)

```
core        <-  everything                  (rng, hex, the Cond vocabulary)
inventory   <-  character, refuge, research  (items, equipment, relics, tag derivation for items)
character   ->  inventory                    (traits, conditions, tags; a Character IS a Loadout)
codex       <-  scene, world, state
world       ->  core                         (regions, hexes, locations, POIs; pure state operations)
refuge      ->  inventory                    (people, rooms, storage, jobs; type-only use of research)
research    ->  refuge, inventory            (queues jobs; the Refuge completes them)
combat      ->  character, inventory         (never imports scene)
scene       ->  character, inventory, codex, world   (effects change them; the only system that
                                                      needs the whole run state, type-only)
state       ->  all                          (GameState, Content, orchestration, persistence, migrations)
ui          ->  state, systems (read-only helpers)
```
Combat never imports scene and scene never imports combat. They meet in `state/`, which applies a `CombatResult`
(injuries as conditions, loot as items) exactly as it applies a scene outcome.

## 4. Main data models

```ts
// character
Character { id, name, traits: TraitInstance[], conditions: ConditionInstance[],
            equipment: Partial<Record<EquipSlot, ItemInstance>>, inventory: ItemInstance[] }
TraitInstance     { id, origin: 'selected'|'acquired'|'imposed', revealed, age }
ConditionInstance { id, severity: 'minor'|'serious', age, revealed }      // injuries and temporary states
ItemInstance      { itemId, quantity, relicMods?: RelicMod[] }
EquipSlot = 'hand' | 'body' | 'head' | 'light' | 'charm'

// item definitions
ItemDef { id, name, description, category, slot?, tags (hidden), tagsWhen: 'equipped'|'carried', stackable, relic? }
RelicDef { grants: tags, suppresses: tags, drawback?: tags, unknown: boolean }

// world
WorldDef   { regions: RegionDef[], links: RegionLink[] }
RegionDef  { id, name, description, worldCoord, hexes: RegionHexDef[], locations: LocationDef[] }
LocationDef{ id, name, description, hex, pointsOfInterest: PoiDef[], discoveredBy? }
PoiDef     { id, name, description, kind: 'encounter'|'resource'|'refuge', ... }
WorldState { position: {region, hex, location|null}, regions: Record<id, {hexes: Record<key, HexProgress>}>,
             locations: Record<id, {state, pois: Record<id, PoiProgress>}>, changes: Record<string, number> }
HexProgress = 'unknown' | 'glimpsed' | 'visited' | 'explored'

// refuge
RefugeState { clock, capacity: 20, inhabitants: Inhabitant[], rooms: Room[], storage: ItemInstance[],
              jobs: Job[], research: { done: string[], active: string | null } }
Inhabitant  { id, name, traits: string[], assignment: Assignment | null }
Room        { id, cell: {x, y}, facility: string | null, state: 'ruined'|'cleared'|'built' }
Job         { id, kind: 'production'|'research'|'construction'|'repair', ref, assigned: string[], startedAt, completesAt }

// research
ResearchDef { id, requires, cost, unlocks }   RecipeDef { id, inputs, outputs, facility, requiresResearch? }

// combat (contracts)
CombatDef { id, enemies, environment }   CombatResult { outcome, injuries, loot, notes }
interface CombatEngine { start(ctx): CombatState; act(state, action, rng): CombatState; result(state): CombatResult | null }

// state
GameState { version, rngState, character, world, refuge, encounter, combat, flags, codex, note }
```

Inhabitants are deliberately **not** `Character`s. Players are characters. Inhabitants are lighter records with traits and an
assignment, so 20 of them do not carry full equipment and condition machinery. They can be promoted later.

## 5. Persistence and migration

- Save envelope: `{ format: 'underdeep-save', version, state }`.
- A chain of pure migrations `vN -> vN+1`. Loading runs every migration from the stored version to current, then fills
  defaults for sections added since, then validates references.
- Unknown content ids on load are dropped and reported (`LoadReport.dropped`), not fatal, so content can be removed later.
- Newer-than-known saves are refused with a clear message, never downgraded.
- **v2 -> v3** (current prototype to this milestone): the character gains empty `conditions`, `old_wound` becomes a condition,
  hatchet, lamp and vest-like items are equipped, `position/visited/mapRevealed` become `world`, a default `refuge` and
  `combat: null` are added. A real v2 save is kept as a test fixture.

## 6. What this milestone implements

Implemented: the folder moves, character/inventory/equipment/conditions/relics, the world model with the existing map
migrated into one region of locations, a second stub region reachable through the repaired lift, the Refuge data model and
core operations, research and recipe data and checks, combat contracts and result application, persistence v3 with migration,
and the UI split into five sections with reusable components.

Not implemented (by design): tactical combat, production simulation, construction rules beyond the data model,
asynchronous server activity, any multiplayer.

## 7. Implementation notes and decisions

- **Scene engine moved, not rewritten.** It gained three effects (`condition`, `cure`, `world`) and two conditions
  (`{condition}`, `{world}`); everything else is as it was. All 79 earlier tests pass against it, adapted only where
  the data model changed (position, conditions, equipment).
- **`old_wound` is now a condition.** Traits are identity; injuries heal. Conditions have severity, and a serious one
  lasts twice as long. The codex entry is `condition_old_wound`; the old id is renamed on load.
- **Equipment drives tags.** Slotted items grant tags only while equipped; tools in the pack grant theirs while carried.
  Relics fit into sockets on items and can grant, suppress and bring drawbacks. All of it stays hidden from the player.
- **Hex map is per region.** A location holds several points of interest (encounter, resource, lore, Refuge). Entering
  a hex for the first time auto-enters a location's `autoPoi`, which preserves the old behaviour. "Explored" is derived
  from points of interest used up, not stored.
- **World changes** are recorded in `world.changes` and gate passages between regions. Encounters keep using run-level
  flags for their own bookkeeping; the repaired lift records both.
- **The Refuge** has a clock, rooms on a grid, shared storage, people with assignments, and a job queue. It completes
  repair, construction, research and production when the clock advances. Nothing decides what drives the clock yet.
- **Combat is contracts only.** `CombatEngine`, `CombatDef`, `EnemyDef`, `CombatState`, `CombatResult`, a registry,
  and `startCombat` / `combatAct` / `finishCombat` in `state/`, tested with a fake engine. A test fails if the scene
  engine ever mentions combat.
- **Saves.** Envelope `{format, version, state}`, migration chain, tolerant loading with a report, content ids that
  no longer exist are dropped. Frozen v2 facts live in `migrations.ts`; real v2 saves (written by the v2 code at commit
  `35ffb22`) are kept as fixtures in `tests/fixtures/`.
- **UI.** `app.ts` (state, storage, routing), `screens/*` (one module per section plus start and scene),
  `components/*` (tab bar, hex map, room grid, rows). No screen contains a rule.

## 8. Decisions made after the proposal

| # | Question | Decision | Status |
|---|---|---|---|
| 1 | Refuge clock | **Real time.** `syncRefuge(state, nowMs, content)` advances the clock by whole ticks since the last sync; the time is injected, never read inside a system. `RefugeDef.tickMs` is a placeholder pace (10 minutes). | Implemented, tested |
| 5 | Carry limit | **A fixed number of pack places, starting at 6.** One place per kind of item however many are held; equipped gear takes none. Items with no room are left behind (scenes say so); resources and storage withdrawals refuse rather than lose anything. `Content.carrySlots`. | Implemented, tested |
| 2 | Housing | Newcomers begin in a shared dorm; later a player can buy their own house. | Designed, not built (below) |
| 3 | Relic identification | A relic must be identified the first time it is met. Time spent studying archives in town removes the need for later identifications. | Designed, not built (below) |
| 4 | Injuries | Heal slowly inside the Refuge, depending on the wound. In the field, complications arise, and the party may send someone back to carry the wounded home or abandon the expedition. | Designed, not built (below) |

### What 2, 3 and 4 will need (no code yet)

- **Housing.** `Room.facility = 'dorm'` with a bed count, and `Inhabitant`/player `homeId: 'dorm' | houseId`. A `HouseDef` (cost, location in the settlement grid) and `ownedHouses` on the player. Population capacity (20) stays the dorm-plus-houses total.
- **Identification.** `ItemInstance.identified?: boolean` (or knowledge keyed by relic id); unidentified relics show a generic name and contribute no tags. A `knowledge.archives: string[]` list of studied relic families, filled by a research or study job in the Refuge, makes later relics of that family identified on pickup. Fits the existing job queue.
- **Injuries.** `ConditionDef` gains `healing: { inRefuge: ticks; elsewhere?: 'never' | ticks }` and `complications: Cond-gated events`; the scene engine or a future expedition layer applies complications as time passes in the field. "Send someone back" and "cancel the expedition" need the expedition/party concept, which does not exist yet: that is the main prerequisite.

## 9. Still open

1. Real-time pace: how long is one tick, and should offline catch-up be capped?
2. How is the dorm priced and shared between players, and what does a house cost?
3. Do stacks have a size limit (for example, six bells to a place)?
4. What is the unit of an "expedition", and who can be in a party?

> **Update:** the turn-shaped combat contracts described above were replaced by asynchronous, automated combat (saves are now v4). See `COMBAT_ARCHITECTURE_REVIEW.md` and `ARCHITECTURE.md`.
