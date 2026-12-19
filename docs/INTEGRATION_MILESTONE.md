# Gameplay integration milestone

## The loop
Explore (tools and traits open extras) -> find materials, creatures and places -> deal with danger -> **return to the Refuge**:
finds are recorded as discoveries and written to the Codex -> research and recipes they unlock appear -> facilities turn
materials into tools and care -> better tools open places that were closed.

## Discoveries
- `item:<id>` and `creature:<id>` keys. Out in the world a find is only noted (`state.finds`). Reaching the Refuge
  (`bringHome`) moves it to `refuge.discoveries` and writes the mapped Codex entry (`content.discoveryCodex`).
- Dying loses what had not been brought home. What you set out with, and what the stores start with, is known from day one.
- Research and recipes have an optional `discover` key and stay hidden and unstartable until it is known. Knowing is not
  being able: research chains, materials and facilities still apply. Knowledge stays after the item is used up.

## Treatment (injury `tier`)
minor: free from the first day; serious: supplies from the stores; grave: needs an infirmary too.
An infirmary halves care time and doubles what rest restores. Health is shown as a condition (Sound, Shaken, Hurt, Barely standing), never a number.

## Combat
No distance. Actions: Strike, Brace, Flee, items. Turn order comes from speed (`speed` per creature; a broken leg slows
you), shown as the initiative bar; a tie goes to you; an ambush acts first. Each creature action pops up its intent.

## Exploration
Searching finds less each time in a row (x0.6) and one search comes back for every 12 hours since the last.

## Saves
Version 8. v7 added discoveries; v8 drops the fight's distance and adds turn clocks. Older saves convert.

## Not done
- No new research tied to creatures (the Codex entry unlocks, but there is no biology study yet).
- No farming or gathering facility. Deposits do not regenerate.
- Hearts CSS and a few old helper styles are still in the stylesheet unused.
