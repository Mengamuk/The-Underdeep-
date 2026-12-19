# Underdeep architecture

Underdeep is an exploration and settlement RPG. Text encounters are one subsystem; so are asynchronous, automated
combat, the Refuge, research and crafting. See `MILESTONE_2_ARCHITECTURE.md` for the reasoning and decisions.

```
src/
  core/        rng.ts (seeded, injected), hex.ts (axial geometry), cond.ts (shared condition vocabulary), time.ts (real-time day and night)
  systems/
    character/ identity, traits, conditions, hidden-tag derivation. No numeric attributes.
    inventory/ item definitions, stacks, equipment slots, relics, item tags
    world/     regions, regional hex maps, locations, points of interest, passages, discovery
    scene/     the text-encounter engine: node -> option -> outcome -> guards -> reaction -> next node
    combat/    asynchronous combat: persistent encounter records, preparation and help (encounter.ts), pure automated
               resolution into graded outcomes (resolve.ts). No turns, no rounds, no grid.
    refuge/    population, buildings and garrisons, infirmary beds, shared storage, jobs and the clock
    research/  research projects and production recipes (they queue Refuge jobs)
    codex/     persistent field-journal entries
  state/       GameState and Content types, orchestration (game.ts), persistence, migrations
  content/     data only: items, traits, conditions, codex, world, refuge, research, encounters, + validation
  ui/          app.ts (shell, real-time catch-up), screens/ (Refuge, World, Character, Inventory, Journal, fight, aftermath,
               scene, start), components/ (icons, ui kit, dock, hex map, room grid), styles.css (the design system)
tests/         one file per layer; fixtures/ holds real saves from the v2 prototype and the v3 build
```

## Rules

- Systems are pure: state in, state out (callers clone first); randomness only through the injected RNG.
- No system touches the DOM or storage. A test enforces it, and that no system imports `state/` except for types.
- Combat and the scene engine never import each other. They meet in `state/`.
- Content is data and is validated at startup. Content errors fail loudly; stale content in a save does not.
- The UI shows no numbers for character ability, no probabilities and no internal tags.

## Saves

`{"format":"underdeep-save","version":3,"state":{...}}`. To change the state shape: bump `CURRENT_VERSION`, add a
`vN -> vN+1` function to `MIGRATIONS` (pure, no live content), add a fixture of the old shape, and add a test.

## Commands

`npm test` (compile, then Node's built-in runner), `npm run typecheck`, `npm run build`, `npm run bundle` for the
single-file HTML, `npm start` to serve `dist/`.

## Combat in one paragraph

A hostile point of interest becomes an `EncounterRecord` (a seed, a deadline, participants, an optional call for
help). The record is shared state: it lives in `GameState.encounters` today and can move behind a store interface
when there is a server. People prepare (one ability, some items), may be joined by others who travel to the site,
and the fight is resolved by a pure function when the initiator starts it or at the deadline (next nightfall).
Settling is lazy and idempotent, so it gives the same result whoever notices it, whenever. Outcomes are graded
(rout, victory, costly victory, stalemate, retreat, disaster, withdrawn) and carry injuries, spent items, loot,
discoveries and changes to the site. Enemies come in tiers: vermin are never lethal. Death drops the pack as a cache
on the hex. Saves are version 4. See `COMBAT_ARCHITECTURE_REVIEW.md`.

## The interface

Mobile-only, portrait-first. One design language (warm stone, aged brass, living green, turquoise crystal, electric
blue, amber) shared through CSS tokens and a small component kit in `ui/components/ui.ts`; each of the five sections
tints it with its own colour through `data-section`. A bottom dock holds the five sections; the top bar shows the
in-world clock, pack places and Refuge population. Screens render state and forward choices; they never decide
whether anything succeeds. The app reads the clock and hands it to the rules (`ctx.now()`).

Real time is settled in one place, `catchUp` in `ui/app.ts`: on load, when the page becomes visible again, and every
15 seconds it syncs the Refuge and settles any encounter that has come due. A fight decided while the player was away
is shown as an aftermath ("While you were away") the next time the World screen opens, and the dock marks it.

Beta-testing controls (skip time, bots) live in the owner's menu, see `docs/REFUGE_BUILDINGS.md`. Nothing for testing appears in the normal interface.

## The settlement screen (Refuge section)

The Refuge section is a settlement, built from modules in `src/ui/settlement/`:

- `model.ts`: pure view-models drawn from real state (resource chips, building info, warnings, notices from comparing
  two states, the seven navigation destinations). No DOM, no invented data, covered by `tests/settlement.test.ts`.
- `header.ts`: the resource header (shared stores, work under way, population, settings).
- `scene.ts`: the illustrated scene. Each building is a separate tappable object, placed from its cell in the real layout.
- `sheet.ts`: the contextual bottom sheet. Unbuilt buildings offer Build; ones under construction or producing offer garrison; built ones offer what they do.
- `nav.ts` and `panels.ts`: the navigation strip and the Buildings, Production, Research, Residents and Defense panels.
- `screens/refuge.ts` only arranges these and forwards taps. Every action calls the same game functions as before.

Placeholders: building art (CSS shapes in the Underdeep palette) and the backdrop picture. Not built, because the game has
no such systems: production rates, upgrades, defences, building assignment of residents. The Defense view says so and shows
the radio, which is real.

**Architectural conflict, and how it was resolved.** The brief asks for seven navigation destinations; the project has five
sections (World, Refuge, Character, Inventory, Journal) and a dock for them. Replacing the dock would have removed access to
Character, Inventory and Journal from the settlement. The settlement's seven destinations therefore sit in their own strip
above the dock, inside the Refuge section; "Map" leaves for the World section. Alternative if the two bars feel heavy:
replace the dock while in the Refuge and move Character, Inventory and Journal behind the header's settings button.
The Refuge section is only reachable from the Refuge itself, so the general top bar steps aside there.
