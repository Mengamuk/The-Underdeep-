# Beta testing guide

Build under test: current `main`. Open `standalone/underdeep.html`, or run `npm run serve`.
Saves live in the browser's local storage; the book icon (tap twice) starts a new journal and keeps field notes.
Nothing for testing is shown to normal players. The owner's simulation menu is described in `docs/REFUGE_BUILDINGS.md`.

## What to try

1. **Explore.** Pick a trait and tap hexes on the little map. In each scene tap objects: a padlock or a tool badge
   means you are missing something and can come back. Tap the rubble to search: the first search of a hex is instant, then it needs two hours before it can be searched again. The key under the scene says what each option does.
2. **Guards and ambushes.** A creature standing in a hex blocks searching and looting until you deal with it.
   A hidden one can wake while you dig or search (occasionally). Check that the rules hold and that the odds feel fair.
3. **Combat.** Visit the three hostile sites (Crystal Run burrow, The Ridge ledge, the Warm Gallery lair).
   Prepare (ability, item, stance), try Call for help (only against stronger enemies, once), then Fight or wait.
   Leave the page and come back after the deadline: the aftermath should be waiting.
4. **Death.** The deep lair can kill an unprepared explorer. Check the death screen and that a new journal starts cleanly.
5. **Refuge.** Build, store, research, craft. Time runs in real time (a tick is 10 minutes), also while away.
6. **Pack.** Six places. Picking up when full should be refused or the item left behind, with a clear message.
7. **Layout.** Portrait phones from 320 to 430 px wide. Report overflow, clipped text or tiny tap targets.

## Design rules worth checking

- No numbers (no HP bars, levels or percentages) should be shown to the player.
- Combat must never require another player to be online.
- A beginner should not die to the easy enemy.

## Known unfinished (do not report as bugs)

- No other players: the radio only shows your own calls; helpers are not simulated yet.
- Death restarts the game; the dead explorer's pack cache is not lootable by others yet.
- Items left in town are not yet lootable after death (needs per-character lockers).
- The world clock is shared (nightfall 18:00, UTC-based), not the player's local time.
- No character art; balance numbers are first guesses; nothing is saved to a server.

## Reporting

For each finding give: what you did, what you expected, what happened, device and browser. Suggestions for the open
questions in docs/COMBAT_ARCHITECTURE_REVIEW.md (night rule, death cost, rescue) are welcome.

## Exploration, combat and survival (latest build)

Please try this loop, and report where it feels wrong, unfair or confusing:

1. You start with an empty pack and empty shelves. Search hexes (instant the first time) and bring what you find back to the Entrepôt. Build the **lumber camp** and **foundry** (time only) and station yourself and residents there to produce timber and iron.
2. Go to the **Silent Shaft**, then north-west to **The Collapsed Rotunda**. Tap **Search this place**. Something buried turns up that you cannot work without a shovel. Leave it.
3. Go to **Crystal Run** (east of camp). A creature blocks searching. Tap its entry, then **Fight**, and play the fight: watch its tell, then attack, defend, back off, use a flare or bell, or escape. Check whether getting hurt feels fair.
4. Go home. The infirmary stands from the start: in **Residents**, treat injuries (the healer only costs time, grave ones also need supplies) and take a **bed** (four) to recover twice as fast.
5. Research *Working with salvage* at the Entrepôt, craft a **shovel**, then return to the rotunda and dig.
6. Try the other locations: **Vein Chamber** (pickaxe), **Hanging Gardens** (rope, a hook, a specimen kit), **Drowned Steps** and the archive (a light, a crowbar, a core and a cog).

Known gaps: no equipment repair, balance is a first guess, only four special locations. See `docs/SURVIVAL_MILESTONE.md`.
