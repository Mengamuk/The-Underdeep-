# Exploration, Combat and Survival milestone

This records what was audited, what was built, the decisions taken, and what is still missing.

## 1. Audit (before any change)

**Reused as it was:** hex world and persistent hex state, POIs, the scene engine and `Cond` DSL (tags, traits, items, world changes), the inventory (6 slots, tags, `canCarry`), traits and conditions, the Refuge (storage, jobs, recipes, research, facilities, real-time sync), the save and migration framework, the death cache, and the injected RNG and time.

**Infrastructure only, not gameplay:** the asynchronous combat (`systems/combat`). It creates a shared encounter record with a deadline, lets you ready an ability and items, and calls for help. It then resolves automatically into a report. There was nothing to play.

**Missing:** health, injuries, treatment, live combat, searching, finite deposits, tools, requirement-gated interactions, clues, and any multi-stage location.

**Conflict:** asynchronous automated combat against playable combat. Resolution: the two are layered, not replaced.
* The encounter record stays the shared, persistent object (deadline, help call, preparation, death and aftermath all still go through it).
* A *live fight* (`state.fight`) is how the person standing in the encounter resolves it by playing it. When it ends it writes the same `EncounterOutcome` and uses the same `applyOutcome`.
* While a fight is being played its deadline is parked, so the clock cannot take it out of your hands. An unfinished fight is settled after 3 real hours: you break away and are hurt, never killed.
* "Leave it to chance" still resolves the fight automatically, and expiry at nightfall still does too.

**Catch-up bug.** The reported symptom was that returning to the app synced the Refuge but did not settle combat. The app did call `settleEncounters`, but the logic lived only in the UI shell, so nothing tested it. It is now one pure function, `catchUp` in `state/live.ts`. It syncs the Refuge (and heals), settles expired encounters, and settles abandoned live fights. It is tested, including that settling twice changes nothing.

## 2. What was built

| Area | Where |
|---|---|
| Health, injuries, field and Refuge treatment, recovery | `systems/health`, `content/injuries.ts`, `state/expedition.ts` |
| Live fight engine (pure) | `systems/battle`, `content/live.ts`, `state/live.ts` |
| Reusable requirements and actions | `systems/interact` |
| Searching, finite deposits, stages, clues, sites | `state/expedition.ts`, `content/sites.ts` |
| New items, recipes, infirmary | `content/items.ts`, `research.ts`, `refuge.ts` |
| Screens | `ui/screens/battle.ts`, `world.ts` (search, clues, sites), `character.ts`, `settlement/panels.ts` (care), `components/vitals.ts` |
| Save v5 | `state/migrations.ts` (`migrate4to5`), `persistence.ts` |
| Content validation | `content/validate-survival.ts` |

**Health:** 20 points, shown as a bar with current/max. It goes red and pulses when critical (30% or less). The topbar shows it everywhere.

**Injuries** (data in `content/injuries.ts`; add a new one by adding an entry):
* *Bleeding* drains health each step until bound. Field: bandage. Refuge: a bandage and a little time.
* *Wound* weakens, and becomes *Fever* if left alone for about 12 steps. Refuge: time only.
* *Broken bone* stops climbing and hobbles escape. Field: bandage (a splint). Refuge: bandage, timber and a long rest.
* *Fever* drains health. Refuge: two bandages.
* *Concussion* hides clues. Refuge: rest.

Field treatment (bandage) *stabilises*: it stops it getting worse and does not heal it. Refuge treatment spends supplies from the shared stores, then takes real time. An infirmary halves the time. You only recover while you are at the Refuge.

**Live combat.** You see what the enemy is about to do, choose, and see the result straight away. Actions:
* *Attack* needs the enemy to be within reach. A blade hits harder, and a guarded enemy takes half.
* *Defend* halves the next blow and rebuffs a charge.
* *Back off* and *Close in* change distance, and sidestepping a charge stuns the charger.
* *Item*: a flare blinds light-averse creatures for three rounds, a bell lures sound-reactive ones away, and a bandage binds a wound mid-fight. No other items are accepted.
* *Escape* has contextual odds and can fail. It is refused against creatures that will not let go, unless they are stunned or blinded.

Three enemies behave differently:
* The gnawling lunges and circles, and flees when hurt.
* The ridge stalker stalks, lunges, charges from above and goes into a frenzy when hurt.
* The deep stalker ambushes, charges and guards. You cannot run from it unless it is blinded or reeling.

Enemy numbers are internal; the screen shows its condition in words.

**Exploration.** The Lantern Galleries now have 18 hexes. Seven new ordinary hexes can be searched twice each (finite, persistent). A hostile creature blocks searching until it is beaten, lured off or driven away. Beating it does not use up the hex's finds. Clues name a neighbouring hex vaguely and only to someone who can read them (traits, light, not concussed).

**Four special locations**, each demonstrating a different mechanic:
* **Buried Observatory** (excavation, machinery). Dig the arch (shovel; a scarf spares you dust), pry out brass (crowbar, 2 finite), read the charts (any light), power the orrery (a dormant core) to show the map.
* **Crystal Veins** (hard minerals, alternatives). A crowbar frees one fragment, but a pickaxe works the whole vein (4 finite). A bad cut can collapse a slab and break off the attempt, and a carried shed scale protects you.
* **Hanging Gardens** (vertical traversal, specimens). Rope gets you down, a grappling hook makes it safe, and a broken leg stops you. A specimen kit keeps the moss; by hand it wilts. Sweetleaf needs a blade, and the high platforms need the hook.
* **Sunken Archive** (flooded, power, consumed parts). Wade in with a light (a rope keeps your feet), force the vault (crowbar), restart the pump (a dormant core plus a brass cog, which is used up), and read the dry shelves.

Also: fossils buried in the Narrow Gut need a shovel.

**Requirements** are one reusable shape: required (`need`), alternative (`any`), consumable (`consume`) and bonus (`hazard.avoid`). Tools are tags and are never used up.

**Every original item now has a use:** hatchet (cuts, hits harder), crowbar (pries), rope (climbs, steadies), scarf (filters dust and spores), lamp and cracked lamp (light), glimmer shard (a light of its own), bell and flare (fight items), spore pod (the gardens, specimens), brass cog (repairs the pump, makes the hook), dormant core (power), nest down (bandages), shed scale (protects), timber and iron (tools and building), glimmer tooth and lens (existing scenes and relic fitting). A test checks this.

## 3. Decisions

* Health is 20 and the numbers are first guesses, to be tuned by play. Player-facing enemy numbers stay hidden.
* The pickaxe starts in the stores, the shovel must be crafted, and bandages start at 3. This makes the first expedition possible and the second one a real choice.
* Tools sit in the pack and cost slots, so preparation matters: with 6 slots you cannot carry everything.
* A dormant core is a reusable power source, not a consumable.
* Death from injuries, hazards or fights uses the same cache rule as before: everything you carried is left where you fell.
* Added `rng` injection to the new state operations so tests can script outcomes.

## 4. Tests

`tests/survival.test.ts` has 67 tests across health, the fight engine, searching, sites, the fight played through the game, saves, content and the whole loop. The loop test plays the full acceptance sequence (19 steps) through the real game functions. All 256 tests pass.

## 5. Not done, or known limits

* **Equipment damage and repair** are not built. The Refuge has no repair service yet.
* **Field scanner** was considered and not added. The map reveal at the observatory covers the need for now.
* **Balance** is untested with real players. Damage, hazard chances, deposit sizes and recovery times are first guesses.
* **Specimens** are carried as ordinary items. There is no decay.
* **Only four of the eight** location ideas exist (Fossil Fields is a single dig).
* **Art:** screens are drawn in code (icons, bars). There is no creature art.
* The Warm Reaches region is still a stub, and has no searching.
* Combat is solo. Joining someone else's fight still depends on the shared storage that does not exist yet.
