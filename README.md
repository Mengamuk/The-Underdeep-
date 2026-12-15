# Underdeep

An underground-fantasy exploration and settlement RPG, in development. Mobile-first, no runtime dependencies.

Currently playable: choose a starting trait, explore two regions of hexes, resolve five encounters (the Glimmerjaw,
the Silent Lift, the Breathing Garden, the Sleeping Machine, the Empty Nest), manage equipment and relics, keep a field
journal, and tend the Refuge (rooms, shared storage, research, crafting). Tactical combat has contracts but no engine yet.

    npm test             # compile and run all tests (node:test)
    npm run typecheck
    npm run build        # tsc to dist/ and copy static files
    npm run bundle       # build, then dist/underdeep.html (standalone) and dist/underdeep.artifact.html
    npm run serve        # http://localhost:8080

See docs/ARCHITECTURE.md and docs/MILESTONE_2_ARCHITECTURE.md.
