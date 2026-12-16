# Beta testing guide

Build under test: current `main`. Open `standalone/underdeep.html`, or run `npm run serve`.
Saves live in the browser's local storage; the book icon (tap twice) starts a new journal and keeps field notes.
Add `#debug` to the address to show a "Skip ahead (testing)" button in the Refuge.

## What to try

1. **Start and explore.** Pick a trait, walk the map, enter each scene. Different traits should open different options.
2. **Scenes.** Try more than one approach in the same scene (start a new journal to retry).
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
