# Underdeep

An underground-fantasy exploration and settlement RPG, in development. Mobile-first (portrait), plain TypeScript,
no runtime dependencies, no backend yet (everything saves in the browser).

**Play it:** open `standalone/underdeep.html` in any browser (a phone is best). It is one self-contained file.
To run from source: `npm run serve`, then open http://localhost:8080.

**Beta testing:** see [docs/BETA_TESTING.md](docs/BETA_TESTING.md) for what to try, what is known to be unfinished,
and how to report findings.

## What exists

- Five sections: World, Refuge, Character, Inventory, Journal (bottom navigation).
- A hex map across two regions, five trait-driven exploration scenes, three hostile sites.
- Asynchronous automated combat: encounters are persistent, have a preparation window and a nightfall deadline,
  and resolve on their own, including while the page is closed.
- The Refuge: rooms, storage, research and crafting, running on real time.
- Six pack places, a field journal and a field-notes codex.

## Commands

    npm test             # compile and run all tests (node:test)
    npm run typecheck
    npm run build        # tsc to dist/ and copy static files
    npm run bundle       # build, then dist/underdeep.html (standalone) and dist/underdeep.artifact.html
    npm run serve        # http://localhost:8080

After `npm run bundle`, copy `dist/underdeep.html` to `standalone/underdeep.html` to refresh the playable file.

## Docs

- docs/ARCHITECTURE.md: structure, engine rules, the interface
- docs/MILESTONE_2_ARCHITECTURE.md: Milestone 2 decisions
- docs/COMBAT_ARCHITECTURE_REVIEW.md: asynchronous combat design and open questions
- docs/BETA_TESTING.md: tester guide
