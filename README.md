# Underdeep: exploration prototype

A mobile-first text exploration journal. Choose a starting trait, explore a small hex map and resolve five encounters:
the Glimmerjaw, the Silent Lift, the Breathing Garden, the Sleeping Machine and the Empty Nest.

    npm test             # compile and run all tests (node:test)
    npm run typecheck
    npm run build        # tsc to dist/ and copy static files
    node scripts/bundle-single.mjs   # dist/underdeep.html (standalone) and dist/underdeep.artifact.html
    npm run serve        # http://localhost:8080

See docs/ARCHITECTURE.md.
