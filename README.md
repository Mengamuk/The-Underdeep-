# Underdeep

An underground-fantasy exploration and settlement RPG, in development. Mobile-first (portrait), plain TypeScript,
no runtime dependencies, no backend yet (everything saves in the browser).

**Play it:** open `standalone/underdeep.html` in any browser (a phone is best). It is one self-contained file.
To run from source: `npm run serve`, then open http://localhost:8080.

**Beta testing:** see [docs/BETA_TESTING.md](docs/BETA_TESTING.md) for what to try, what is known to be unfinished,
and how to report findings.

## What exists

- Four sections: Refuge, Character (which now holds the pack too), World, Journal (bottom navigation).
- Discoveries: what you find only becomes knowledge when you bring it home. Research and recipes stay hidden until then.
- Treatment: the infirmary's healer treats injuries for time alone; grave ones also need supplies. Four beds speed recovery.
- A visual, tap-to-interact world: each hex is an illustrated scene with objects you tap (a locked dome, a vein, a
  rubble heap to search, a creature standing guard). No menus of actions and no narration.
- About 37 hexes in the home region. Most are plain and can be searched; about a third hold one special place that
  needs a tool or a trait. Hostile creatures guard some hexes, and others hide something that may wake when you work.
- A tactical fight screen (arena, hearts, injuries, four action icons, items) that shows what happened instead of
  writing it down.
- Asynchronous automated combat: encounters are persistent, have a preparation window and a nightfall deadline,
  and resolve on their own, including while the page is closed.
- The Refuge: six buildings (Entrepôt, Bunks, Infirmary, lumber camp, foundry, farm), garrisons, storage, research and crafting, running on real time.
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
