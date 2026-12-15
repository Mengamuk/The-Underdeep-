# Combat architecture review: asynchronous, automated combat

Status: **proposal, nothing implemented.** This replaces the "contracts only" combat shape from Milestone 2.
Written against branch `milestone-2` (commit `1d7e723`), 137 passing tests.

Contents: 1 requirements, 2 what exists, 3 proposal, 4 how it works, 5 conflicts, 6 prototype, 7 assumptions and questions.

---

## 1. Requirements and recommendations, kept apart

### 1.1 Confirmed design requirements (from your direction)

| # | Requirement |
|---|---|
| C1 | Combat is **asynchronous and automated**. Not turn-based, not real-time, no simultaneous presence, no tactical grids or initiative, no managing each exchange by hand. |
| C2 | Finding a hostile enemy creates a **persistent encounter** in game state. |
| C3 | Preparation can include: using an ability, using an item or consumable, preparing with current equipment, requesting help by radio, waiting for others. |
| C4 | A player can leave and come back without losing the encounter. |
| C5 | Other explorers find distress calls through the in-game radio/forum and may help. Joining should ideally require travelling to the encounter's location. Nobody has to be online together. |
| C6 | Combat resolves automatically when it is **initiated**, or when the **preparation deadline expires**. |
| C7 | Resolution considers: traits and abilities, equipment and weapons, items and consumables, number of participants, enemy characteristics and behaviour, environment. |
| C8 | Outcomes carry **meaningful consequences**, not just a success percentage. The record holds: victory or defeat, injuries and other consequences, resources consumed, loot and discoveries, changes to the encounter or the world. |
| C9 | A player may **start combat without waiting** for help. Waiting for help must be a **meaningful strategic choice**. |
| C10 | An encounter can **never stay unresolved forever**: there is a timeout and a fallback. |
| C11 | Lightweight, and **deterministic where practical**. No unnecessary complexity before the core loop is proven. |

**Answers given after the first draft:** defeat can be fatal (D1); the radio is flavour only (D2); helping can be for loot or to rescue someone (D3, since narrowed by D6); newcomers must be protected, there is no rescue system, and the deadline is nightfall (D5–D9). Section 8 records them.

Earlier answers that interact with this: real-time clock, six pack places, injuries that heal slowly and bring complications in the field.

### 1.2 Recommendations (mine; each can be overruled)

R1 Replace the turn-shaped combat contracts with one pure `resolveEncounter` function over a frozen record.
R2 Treat the encounter as a **shared record separate from any one player's save**, behind a small store interface.
R3 **Resolve lazily**: whoever next touches an expired encounter triggers resolution; the result is identical no matter who.
R4 **Snapshot** each participant's capabilities when they join, and **lock** an engaged character's loadout and position.
R5 Hand off from exploration with a **new hostile point of interest**, not from the scene engine.
R6 Use **three internal axes** (strike, guard, cunning) driven by hidden tags. Numbers stay internal.
R7 Offer the initiator a **stance** for deadline expiry: fight as prepared, or withdraw if outmatched.
R8 For the solo prototype, simulate responders with **Refuge inhabitants**, through the same join API real players will use.
R9 ~~Downing, then death only if nobody comes.~~ **Withdrawn (D6).** Defeat comes in graded bands, death is rare and tied to enemy tier, and there is no rescue state (section 4.6).

---

## 2. Inspection: what exists today

### 2.1 Combat contracts (`src/systems/combat/`, 119 lines)

| Piece | Shape | Fit with the new direction |
|---|---|---|
| `EnemyDef` | id, name, description, tags, behaviours, codex | **Keep**, extend (section 3.3). |
| `CombatDef` | id, title, `engine`, enemies[], environment[] | **Keep**, drop `engine`, add window, stance defaults, loot. |
| `CombatResult` | outcome, injuries, loot, consumed, discoveries, notes | **Keep**, extend with world changes and per-participant copies. Already matches C8. |
| `CombatOutcome` | victory, defeat, fled, withdrawn, avoided | **Keep** as the base vocabulary; add a "costly victory" band. |
| `CombatContext` | character, tags, enemies | **Keep** idea (tags in, no DOM), reshape to a participant. |
| `CombatState` | round, **turn**, combatants with `cell`, log, `data` | **Retire.** Turn index, rounds and cells are turn-based and grid ideas (C1). |
| `CombatAction` / `legalActions` / `act` | attack, move, defend, retreat... per actor | **Retire.** Players no longer act exchange by exchange. |
| `CombatEngine` + `CombatRegistry` | start / legalActions / act / result | **Retire** in favour of one pure function. The registry's only job was choosing between engines, and there will be one. |

### 2.2 Everything that touches combat

| File | Dependency | Change |
|---|---|---|
| `state/types.ts` | `GameState.combat: CombatState \| null`, `Content.enemies/combats` | Replace the single slot with an engagement reference (section 5.1). Content maps stay. |
| `state/game.ts` | `startCombat`, `combatAct`, `finishCombat`, plus `state.combat` guards in 7 places (movement, equipment, relics, discard, Refuge actions) | Guards become one `engaged` check. `finishCombat`'s application logic is retained as `applyOutcome`. |
| `state/persistence.ts`, `migrations.ts` | defaults `combat ??= null`, drops unknown fights | Needs a v3 to v4 migration (section 5.1). |
| `content/validate.ts` | `validateCombat` | Retained, extended. |
| `tests/systems.test.ts` | 7 tests with a fake engine | Six replaced by tests for the new loop. The isolation test (scene never mentions combat) **stays**. |
| UI | **none.** No combat screen exists. | New UI is additive. |

No encounter, scene, world, character or Refuge code imports the combat system. The blast radius of the change is small.

### 2.3 Things the new design leans on, already present

- **Hidden tags** from traits, conditions, equipment and relics (`characterTags`). This is the natural input to automated resolution (C7).
- **Real-time clock with injected time** (`syncRefuge(state, nowMs, ...)`). Deadlines use the same idea.
- **Seeded injected RNG** with state saved in the game. Resolution can be reproducible.
- **Conditions with severity and healing**, the right landing place for injuries (C8).
- **World changes** (`world.changes`) and hidden or gated points of interest. These carry "changes to the world" and the hand-off from exploration.
- **Pack of six places**, which now matters for escrow of committed items.

---

## 3. Proposal: the smallest viable asynchronous architecture

### 3.1 The shape

```
 explorer finds a hostile site
        │  (world POI of kind 'hostile')
        ▼
 ┌─────────── EncounterRecord (persistent, shared) ───────────┐
 │ preparing ──► resolved                                     │
 │      │  initiate now / deadline passes (lazy)              │
 │      └──► withdrawn  (everyone left)                       │
 └─────────────────────────────────────────────────────────────┘
        ▲ join (must be at the site)      │ resolve = pure function
        │ radio call                      ▼
   other explorers                 EncounterOutcome (immutable)
                                          │ applied once to each participant
                                          ▼ next time that character syncs
                              injuries · loot · spent items · discoveries · world changes
```

Four pieces, all small:

1. **`EncounterRecord`**: the persistent shared state (section 3.2).
2. **Lifecycle functions** (pure): `createEncounter`, `join`, `ready` (set preparation), `requestHelp`, `leave`, `initiate`.
3. **`resolveEncounter(record, content, rng) → EncounterOutcome`**: pure and deterministic given the record.
4. **`settle`**: applies due resolutions and unapplied results to a character. Like `syncRefuge`, it runs on load, on return to the page and now and then.

### 3.2 Data model

```ts
// systems/combat/types.ts (replaces the turn-based types)

type EncounterStatus = 'preparing' | 'resolved' | 'withdrawn';
type Stance = 'fight' | 'withdraw_if_outmatched';

interface EncounterRecord {
  id: string;
  defId: string;                     // CombatDef
  site: { region: string; hex: HexCoord; poiId: string };
  status: EncounterStatus;
  createdAt: number;                 // ms, injected clock
  resolveAt: number;                 // hard deadline
  initiatorId: string;
  stance: Stance;                    // what happens at the deadline
  seed: number;                      // fixed at creation, drives all variance
  call: { raisedAt: number; text: string } | null;   // the radio request
  participants: Participant[];       // in join order (matters for determinism)
  outcome: EncounterOutcome | null;  // written once, never changed
}

interface Participant {
  id: string;                        // character id, or Refuge inhabitant id
  kind: 'explorer' | 'local';        // a player character, or a simulated helper
  name: string;
  joinedAt: number;
  tags: string[];                    // SNAPSHOT of hidden tags at join time
  readied: { ability: string | null; items: { item: string; qty: number }[] };
  status: 'ready' | 'withdrawn';
}

interface EncounterOutcome {
  resolvedAt: number;
  band: 'rout' | 'victory' | 'costly_victory' | 'stalemate' | 'withdrawn' | 'defeat';
  story: string[];                   // a few lines for the player to read
  results: Record<string, ParticipantResult>;   // keyed by participant id
  world: { change: string; until?: number }[];  // site cleared, enemy weakened, enemy emboldened...
  appliedTo: string[];               // participants whose result has been applied
}

interface ParticipantResult {        // the existing CombatResult, kept
  injuries: { condition: string; severity: Severity }[];
  loot: ItemCost[];
  consumed: ItemCost[];
  discoveries: string[];
}
```

`CombatResult` stays as the per-participant payload, so `applyOutcome` is almost the current `finishCombat`.

### 3.3 Content: what an enemy and a fight need

```ts
interface EnemyDef {                 // extends the current one
  id; name; description; tags; behaviours; codex?;
  toughness: number;                 // how much strike it takes to put down
  menace: number;                    // how much guard it takes to stand against
  weaknesses: Record<string, number>;// readied/equipped tag → extra strike or cunning
  loot: { item: string; qty: number; chance: number }[];
}
interface CombatDef {
  id; title; enemies; environment;   // as now, minus `engine`
  prepWindowMs: number;              // how long help has to arrive
  maxParticipants: number;           // the place is only so big
  respawnMs?: number;                // when a cleared site fills again
}
interface AbilityDef {               // new, tiny: 3 at first
  id; name; description;
  requires: Cond[];                  // usually a tag: only those who can
  edge: { strike?: number; guard?: number; cunning?: number };
}
interface TagPower { strike?: number; guard?: number; cunning?: number }   // content table: tag → contribution
```

Numbers (`toughness`, edges, `TagPower`) are **internal and tunable**. The player never sees them.

### 3.4 Resolution: deterministic, small, not a bare percentage

`resolveEncounter` runs these steps, with no player input and no per-exchange loop:

1. **Gather.** For each participant still `ready`, in join order, sum their contribution on three axes from their tag snapshot via `TagPower`, plus their readied ability and items. Add `enemy.weaknesses` where a readied or equipped tag matches. Apply behaviour rules (below).
2. **Crowd.** Combine participants with diminishing returns (first at 100%, then 70%, 50%, ...), and cap effective participants by `maxParticipants` and the environment (a narrow place helps few). More people help, but not linearly (C7).
3. **Environment.** Environment tags in `CombatDef` shift axes: `dark` hurts anyone without a light tag and helps `quiet` ones, `narrow` caps crowding, and so on. A small content table.
4. **Compare.** Two margins: *can we put it down?* (strike, cunning vs `toughness`) and *can we stand against it?* (guard vs `menace`). The pair of signs gives the band:

   | put it down | stand against it | band |
   |---|---|---|
   | yes, by a lot | yes | `rout` (clean win) |
   | yes | yes | `victory` |
   | yes | no | `costly_victory` |
   | no | yes | `stalemate` (it is driven off, or we withdraw) |
   | no | no | `defeat` |

   One or two seeded draws add a small swing so a near call is not a certainty (C11: deterministic *given the record*).
5. **Consequences** (this is where it stops being a percentage, C8):
   - **Injuries.** The shortfall on the guard margin is handed out starting with the participants whose guard was lowest. Severity follows the size of the shortfall. Existing `addCondition` takes them.
   - **Consumed.** Every readied item is spent, whatever the band. That is the cost of preparing.
   - **Loot and discoveries.** On a win, the enemy's loot table is rolled per participant, scaled by band. The enemy's codex entry and the behaviours that mattered are recorded as discoveries.
   - **World.** `rout`/`victory`: the site is *cleared* until `respawnMs`. `stalemate`: the enemy is *weakened* for the next encounter. `defeat`: the enemy is *emboldened* (higher menace next time). These are `world.changes` entries that the next `createEncounter` reads.
6. **Story.** Three to five generated lines, built from what actually decided it ("the lamp drove it back from the left; Mossa took the worst of it"), so the result reads as consequence, not as a roll.

**Behaviours are small rule tweaks, not a new engine.** First set, matching the Glimmerjaw's existing character: `hunts_sound` (noisy tags add menace; a readied lure subtracts it), `light_averse` (a readied flare or lamp adds cunning and can halve menace), `flees_when_hurt` (a near win can become `stalemate` with the enemy alive), `frenzies_when_wounded` (a narrow win costs more).

**Determinism contract.** `resolveEncounter` reads only the frozen record, `content`, and `createRng(record.seed)`. It never reads a clock, a player's save, or `Math.random` (the architecture test already forbids that). The same record gives the same outcome on any machine and for any triggering player.

---

## 4. How the phases work

### 4.1 Persistent encounters (C2, C4)

- An encounter is created when a player uses a **hostile point of interest** (`PoiDef.kind: 'hostile'`, `combatId`). It records `site`, a `seed`, `resolveAt = now + prepWindowMs`, and the initiator as first participant.
- **One live encounter per site.** If one is `preparing` there, using the POI **joins it** instead of creating another. Distress calls and walk-ups meet in the same record.
- The record lives in an `EncounterStore`, not inside any one save (section 5.1). The initiator's save holds only `engagement: { encounterId }`, so leaving and returning loses nothing (C4).
- **Engaged = locked.** While engaged, a character cannot travel, change equipment, discard, or use storage. That freezes the snapshot, so what was promised is what resolves, and it makes the item reservation below trivial.

### 4.2 Preparation (C3)

While `preparing`, a participant can: **ready an ability** (from those their tags allow), **ready items** (reserved, see below), **request help** (once; posts a radio call), **initiate now** (initiator only), **withdraw** (leave before resolution, no penalty beyond the lost time, though the committed items return).

- **Equipment** needs no action: the snapshot already contains it ("prepare with current equipment").
- **Items.** Readied items stay in the pack but are **reserved**: they cannot be moved, and are spent when the result is applied. Nothing is duplicated or lost, and the six-place limit is never exceeded by a refund. This works because an engaged character is locked.

### 4.3 Assistance (C5)

- **Radio.** `requestHelp` sets `call`. The radio board is a query over the store: preparing encounters with a call, newest first, showing location, enemy kind (what the caller has seen), time left and who is committed. It is the in-game radio/forum surface (section 6).
- **Joining requires being there.** `join` checks that the helper's `world.position` equals the site. Travel is the existing movement. Players do not need to be online together: a helper arrives whenever they play, as long as the deadline has not passed.
- **Joining snapshots** the helper's tags and takes their preparation, then locks them like the initiator.
- **Why waiting is a real choice (C9):** more participants raise the outcome, but the window runs on real time, the enemy can be one that punishes delay (a hunting creature that gets `emboldened` or **flees**), and every waiting hour is an hour the initiator is locked in place.

### 4.4 Deadlines, fallback and "never unresolved" (C6, C10)

- **At `resolveAt` the encounter resolves with whoever has joined.** That is the confirmed rule.
- **Stance (R7).** At creation the initiator chooses a fallback for expiry: `fight` (resolve as prepared) or `withdraw_if_outmatched` (if the pre-computed margin says defeat, nobody fights: band `withdrawn`, no injuries, readied items kept). It gives a cautious player a safe way to leave and still makes help worth finding. Default: `withdraw_if_outmatched`. This is an assumption; if you want pure auto-fight, drop the stance.
- **Lazy resolution (R3).** There is no timer. `settle(now)` resolves any `preparing` encounter whose `resolveAt <= now` before doing anything else, and the store can run the same call as a periodic sweep later. Because the record is frozen at `resolveAt`, a player who comes back a week later gets the same outcome as one who came back a minute after.
- **Initiated early.** `initiate` sets `resolveAt = now` and resolves immediately. Nobody can be added afterwards.
- **Floor.** If every participant withdrew, the record becomes `withdrawn`. There is no state in which a record waits on a human.
- **Orphans.** A record is always resolved by the clock alone; even if every participant's account is dormant, the result sits in `outcome` until each next syncs (`appliedTo`).

### 4.5 Results (C8)

`settle` applies an outcome to a character exactly once (`appliedTo`): injuries through `addCondition`, loot through `tryGive` (loot that does not fit is **left behind**, the existing rule), spent items removed, discoveries into the codex, world changes into the shared world. The player sees the `story` and a plain list ("you came away hurt: Old Wound", "you used a flare", "you found a Glimmerjaw tooth"). Applying is idempotent, so syncing twice is harmless.

---

### 4.6 Defeat and death (as built; follows D1, D5-D9)

There is **no rescue system** and no downed state. Defeat is graded, and death is deliberately hard to reach.

- **Bands.** Resolution ends in one of: `rout`, `victory`, `costly_victory`, `stalemate`, `retreat`, `disaster`, or `withdrawn`. Only `disaster` can kill.
- **Tiers protect newcomers.** Tier 0 enemies (vermin) are never lethal. Tier 1 is lethal only in a disaster. Tier 2 is lethal sooner and cannot be escaped. The shipped placeholders are a gnawling, a ridge stalker and a deep stalker.
- **The default stance withdraws.** An initiator who has not chosen otherwise slips away if the fight is predicted to end in `retreat` or `disaster` and the enemy can be escaped. An unprepared newcomer who runs out the clock against a tier 1 enemy walks away alive.
- **No flooding.** A call for help is only allowed against tier 1 or higher, and once per encounter. Vermin are not worth anyone's trouble.
- **The deadline is nightfall.** Preparation lasts until the next nightfall, never shorter than the minimum window (2 h) and never longer than the maximum (24 h). If nothing has been decided by then, the encounter resolves on its own, at night, which adds to the enemy's menace.
- **Death.** A character who dies drops their pack and everything equipped as a **cache** on the hex where they fell. Anyone standing there can take from it as far as their own pack allows. The character is marked `dead`, and the game accepts no further actions for them.
- **Deferred.** "Their items in town become available for looting" needs a per-character locker, and today deposits go into shared Refuge storage, so there is nothing of a character's own to open up. Death consequences generally (a new character, inheritance, what the Refuge remembers) are still to be designed. The `dead` flag and caches are the only parts built.

**Interpretation to confirm.** "Players die if the encounter isn't resolved before the night" is built as: the encounter is *resolved* at nightfall, with night working against the party, and defeat at that point can be fatal only against a strong enough enemy. The stricter reading, that an unresolved encounter is automatically fatal, is not built (Q10).

## 5. Conflicts with current systems

### 5.1 Game state: the largest conflict

`GameState` is one player's save (`localStorage`). `state.combat: CombatState | null` is a single private slot. **Asynchronous help from other players cannot live in one player's save.** There is also no backend today, and this needs a decision (question Q1).

Recommendation: keep the combat logic storage-agnostic.

```ts
interface EncounterStore {                    // the only thing a backend has to provide
  get(id): EncounterRecord | undefined;
  atSite(site): EncounterRecord | undefined;
  openCalls(): EncounterRecord[];              // the radio board
  put(record): void;                           // optimistic version check on a server
}
```

- **Prototype:** a local store living inside the save (`GameState.encounters: Record<string, EncounterRecord>`), so everything works offline and in tests.
- **Later:** a server-backed store. The pure functions do not change.
- **Save migration v3 to v4.** Remove `combat`, add `engagement: { encounterId } | null` and `encounters`. No v3 save contains a live `combat` (it was never populated), so migration is trivial, but it still gets a fixture test.
- **Trust.** With real players, tag snapshots must be computed from the server's copy of the character, not sent by the client. Out of scope now, but the snapshot-at-join design makes it a one-line change later.

### 5.2 Exploration and the scene engine

- The scene engine is personal, interactive, and blocks walking. Combat is shared, automatic, and locks only engaged characters. They do not interact.
- **Hand-off without coupling.** A new POI kind `hostile` creates or joins the encounter. A scene that should *lead to* combat (an alerted creature) records an ordinary world change (`world('alerted:x')`), and a `hostile` POI gated by that change appears. The scene never names combat, so the existing isolation test stays green.
- Existing puzzle-style encounters (Glimmerjaw, lift, garden, machine, nest) are **untouched**. They are a different kind of situation. A creature may appear in both forms, as a solo stealth scene and as a fightable hostile.
- `moveTo`, equipment and storage guards change from `state.combat` to `engaged`. A character cannot walk off while their help is on the way, but they can **withdraw** explicitly.

### 5.3 The Refuge

- **Radio.** It belongs with the Refuge UI (home base). Open question Q4: must a radio room be built to *answer* calls?
- **Inhabitants** are lighter than characters (traits only). They make good **simulated responders** for the solo prototype: they join with their trait tags plus a fixed basic kit. After a fight they are marked unavailable for a few Refuge ticks (`Inhabitant.unavailableUntil`), which uses the existing clock.
- **Clock units.** The Refuge counts abstract ticks, encounters count milliseconds. Both come from the injected real-time source and need no conversion except for the "unavailable" marker, which stores ticks.
- **Injuries** from a fight use the conditions already in the character model. The injuries-heal-slowly rule from your earlier answer is a future change to `ConditionDef`, not to combat.

### 5.4 Other

- **Inventory.** Item reservation reuses the engaged lock. Loot overflow reuses "left behind".
- **Codex.** Discoveries (the enemy and what mattered) reuse `addEntry`.
- **Persistence.** Records in saves are plain JSON. Unknown `defId` on load is dropped and reported, like today.
- **Tests.** The scene-isolation and injected-RNG tests stay. Six of the seven fake-engine tests are replaced; the isolation one stays.

---

## 6. Minimal playable prototype

**Goal:** prove the loop: *find, prepare, optionally call and wait, resolve, live with the consequences*, in one browser tab, with no backend.

### In scope

1. **Core (pure):** record types, lifecycle functions, `resolveEncounter` (section 3.4), `applyOutcome`. Content: **one enemy**, **two environments**, **three abilities**, a `TagPower` table small enough to read in one screen. The enemy is a placeholder (a Glimmerjaw-class creature in a new "gallery" hex), so the five existing scenes remain untouched.
2. **State integration:** `engagement`, local `EncounterStore`, the `engaged` lock, `settle(state, nowMs)`, v3 to v4 migration, `hostile` POI kind.
3. **Simulated responders:** on a radio call, Refuge inhabitants who are free answer after a seeded delay and "arrive" within the window or not, then join through the same `join` function real players will use.
4. **UI** (three additions, no new tab): a preparation panel in World (ability choice, readable list of items to ready, *Fight now* / *Call for help* / *Withdraw*, time left in words, who has joined); a radio list in Refuge; a result screen showing the story and consequences.

### Out of scope

A backend, accounts, trading loot, party chat, a radio-room facility rule, multiple enemies in one fight, scripted boss phases, anything on a grid, and balancing beyond "the choices matter".

### Test plan

- **Determinism:** same record, same outcome, regardless of who triggers it or when.
- **Lazy deadline:** an expired record resolves on first touch, once; a second sync changes nothing.
- **Early start** versus **expiry**; **stance** `withdraw_if_outmatched` withdraws only when outmatched.
- **Help matters:** across many seeds, outcomes with two helpers beat solo on average, but not always.
- **Preparation matters:** a readied flare changes the result against a light-averse enemy; items are spent either way.
- **Engaged lock:** no movement, equipment, discard or storage while engaged; withdraw frees the character and returns committed items.
- **Join rules:** only at the site, only while `preparing`, never above `maxParticipants`.
- **Apply once:** results land on a returning character a single time; full pack leaves loot behind.
- **Persistence:** round trip, a v3 fixture migrating to v4, unknown content dropped.
- **Architecture:** scene and combat still isolated; no clock or `Math.random` inside systems.

### Suggested order

1. Core types, `resolveEncounter`, lifecycle and tests (no UI, no state). Review the *feel* of results here, with a script that prints stories for a few setups.
2. State integration, lock, `settle`, migration.
3. UI.
4. Simulated responders.

---

## 7. Assumptions and open questions

### Assumptions I am making (change any)

| # | Assumption |
|---|---|
| A1 | The prototype is single-player with a local store; real multiplayer needs a backend that is not decided. |
| A2 | Joining means being at the site (position equality). Travel stays instant for now; the deadline is the real cost. |
| A3 | An engaged character is locked (no travel, equipment, discard, storage) until resolution or withdrawal. |
| A4 | Readied items are reserved, and always spent, whatever the outcome. |
| A5 | Default stance is `withdraw_if_outmatched`, chosen by the initiator at creation. |
| A6 | A site has at most one live encounter; later arrivals join it. |
| A7 | Numbers (toughness, edges, windows) are internal, in content, and placeholders. A one-hour window is a starting guess. |
| A8 | Loot is rolled per participant. There is no pooling or splitting, to avoid arguments about shares. |
| A9 | ~~Death is not part of this design.~~ **Superseded by D1 and D6**: defeat can be fatal, through graded bands and tiers (section 4.6). |
| A10 | Every enemy is placeholder content; the world and lore are yours. |

### Questions that change the design (none blocks step 1)

1. **Backend.** Where will shared state live? See D4 for what this means and what I'm assuming.
2. ~~Death~~ Answered, D1. New follow-up: **Q8, what does death cost?** A new character, with or without inheritance? Does the Refuge remember them?
3. ~~Radio~~ Answered, D2.
4. ~~Rewards for helpers~~ Answered, D3.
5. **Window length.** Fixed per enemy type, chosen by the initiator, or tied to danger?
6. **Late helpers.** Should a helper who arrives after the deadline still get anything, or nothing?
7. **Spam.** Do we cap open calls per player, or let the board's age and distance sort it out?
9. ~~Rescue window.~~ Dropped: there is no rescue system (D6).
10. **Literal reading of the night rule.** Should an encounter left unresolved at nightfall be automatically fatal, or resolved with a night penalty as built? (Section 4.6.)
11. **Personal lockers.** Looting "items in town" after a death needs each character to own a locker, as the Refuge storage is shared today. What does a locker hold, and who may open a dead character's?

---

## 8. Decisions recorded after the first draft

| # | Decision | Effect on the design |
|---|---|---|
| D1 | Defeat can be fatal. | Graded bands and enemy tiers decide when (4.6). Replaces assumption A9. |
| D2 | The radio is flavour for now. | No radio facility rule. Anyone can read and answer calls. Calls are just records, so the radio can become a real facility later without changing combat. |
| D3 | People help for loot **or to rescue someone**. | Loot remains a reason to help. Rescue is **postponed by D6**. |
| D4 | Where shared state lives: not decided. | **My working decision:** build against the `EncounterStore` interface with a local stand-in, and choose a real backend later. Nothing in the first four steps needs one. |
| D5 | Newcomers must not go down all the time or flood others with requests. | Enemy tiers (tier 0 never lethal), a default withdraw stance, and calls for help only against tier 1 or higher, once per encounter. |
| D6 | No rescue system for now. Keep it simple. | The downed state, rescue deadline and carrying the wounded out are removed. Supersedes R9 and the rescue half of D3. |
| D7 | The deadline is nightfall. | `deadlineFor` = next nightfall, clamped between a minimum and a maximum window. Resolution at night adds a night modifier. |
| D8 | On death, the backpack is left on the hex. | The dead character's pack and equipment become a cache anyone there can loot (`world.caches`). |
| D9 | Items in town become lootable after death. | **Deferred**: it needs per-character lockers. Recorded as Q11. |
