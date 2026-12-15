# Underdeep architecture

Underdeep is an exploration and settlement RPG. Text encounters are one subsystem; so are tactical combat (contracts
only so far), the Refuge, research and crafting. See `MILESTONE_2_ARCHITECTURE.md` for the reasoning and decisions.

```
src/
  core/        rng.ts (seeded, injected), hex.ts (axial geometry), cond.ts (shared condition vocabulary)
  systems/
    character/ identity, traits, conditions, hidden-tag derivation. No numeric attributes.
    inventory/ item definitions, stacks, equipment slots, relics, item tags
    world/     regions, regional hex maps, locations, points of interest, passages, discovery
    scene/     the text-encounter engine: node -> option -> outcome -> guards -> reaction -> next node
    combat/    contracts: enemy/combat definitions, state, actions, results, engine interface, registry
    refuge/    population, rooms, shared storage, jobs and the clock
    research/  research projects and production recipes (they queue Refuge jobs)
    codex/     persistent field-journal entries
  state/       GameState and Content types, orchestration (game.ts), persistence, migrations
  content/     data only: items, traits, conditions, codex, world, refuge, research, encounters, + validation
  ui/          app.ts (shell), screens/ (Refuge, World, Character, Inventory, Journal, scene, start), components/
tests/         one file per layer; fixtures/ holds real saves from the v2 prototype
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
