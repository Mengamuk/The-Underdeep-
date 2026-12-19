# Refuge buildings, search cooldown, bots and the owner menu

## Buildings replace the room slots
- The Refuge holds six buildings, one of each. **All can be built from the first day**; the Buildings tab lists them with their state.
- **Entrepôt** (the old storeroom, renamed), **Bunks** and **Infirmary** already stand. Recipes and studies are worked at the Entrepôt now that the workshop and study are gone.
- **Lumber camp**, **Foundry** and **Farm** are built by time alone. They make timber, iron and root grain only while people are **garrisoned** there (up to four), at a pace set by how many.
- **Construction costs no materials.** A building goes up at one worker-tick a tick; every person garrisoned there adds one more. The player, residents and bots can all be garrisoned. The player stands down on setting out.
- **Bunks** set housing (20). Nobody sleeps in the open, and the hearth is gone.
- **Infirmary:** one healer (Ode Marrow) treats injuries for **time only**; grave injuries also take supplies. **Four beds**: a patient recovers twice as fast, and leaves the bed when well or on setting out.
- Removed: hearth, workshop, study, the ruined rooms and the room-slot grid. **Nothing is carried or stored at the start.**
- Farm output (root grain) is only stored: nothing consumes food yet.

## Search
First search of a hex is instant; then 2 hours before it can be searched again (per hex). Repeated searches still find less, and that recovers over about 12 hours per search.
The scene has a key under it describing what each object does.

## Bots (simulation only)
`systems/bots`: simulated explorers, not players. They pause 4 to 45 minutes between actions (sometimes 1.5 to 4 hours), garrison (building sites first), set out to search shared-world hexes (respecting the 2-hour cooldown), bring finds to the Entrepôt, get hurt about one trip in seven and compete for the four beds. They never unlock the player's discoveries. Time catch-up interleaves bots and the Refuge clock, so an absence plays out in order.

## Owner menu
Skip 10 min / 1 h / 6 h / 24 h (all wall-clock times shift back, then the normal catch-up runs), add or clear bots, wake bots, and see what they did. Unlock: open the page with `#owner=underdeep-owner`, or tap the top-left corner five times and enter the passphrase. It is a convenience, **not security**: the game runs in the browser, so anyone reading the source can unlock it. Change `OWNER_PASSPHRASE` in `src/ui/admin.ts`; a real lock needs a server.

## Saves
Version 9. Old rooms become buildings (the three starting ones stand), the healer joins, stored items stay, work on old rooms is dropped, and no one keeps a post.
