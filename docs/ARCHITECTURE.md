# Architecture (exploration prototype)

One generic scene engine runs every encounter from data. Content never contains engine logic;
the engine never contains encounter-specific rules.

| Layer | Files | Rule |
|---|---|---|
| Vocabulary | `engine/types.ts` | Conditions, effects, outcomes, nodes, reactions. Plain JSON data. |
| Rules | `engine/conditions.ts`, `effects.ts`, `scene.ts` | Pure: state in, new state out. Randomness only via an injected seeded RNG. |
| Run | `engine/game.ts`, `hex.ts`, `persistence.ts` | Expedition start, movement, save/load. |
| Content | `content/*` | Traits, items, codex, map, five encounters. Validated at startup (`validate.ts`). |
| Presentation | `ui/*` | Renders state; forwards choices; shows no numbers. |

## Scene step (`choose`)
option outcome -> guards -> world reaction -> guards -> end-of-round -> next node.
Outcomes are an ordered list: the first whose `when` holds (and whose `chance` passes) is used; the last is unconditional.

## Traits and hidden rules
Traits and carried items grant *tags*. Rules respond to tags (`quiet`, `mechanical`, `observant`, `light_sensitive`, ...), so
traits and equipment change what is possible and how likely it is, without any numbers being shown.
Imposed traits may be unrevealed (`revealWhen`); they act immediately and the player learns of them later.
Two traits can evolve into a third (`evolves`). Some traits fade (`fadesAfter`).

## State
Encounter variables (`vars`) are per visit. Run `flags` hold knowledge (`k_*`), world changes (`w_*`) and bookkeeping.
The codex is a list of ids that survives new expeditions.

## Replaced from Milestone 1
The attribute and combat engine (STR/AGI, health, rules, behaviour, player-actions) was removed. Kept: RNG, hex geometry,
build/test tooling, persistence approach, UI shell. The earlier version is archived outside the project.
