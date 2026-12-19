// Content validation: malformed data must fail loudly at startup, not mid-game.
import type { Content } from '../state/types.js';
import type { Cond } from '../core/cond.js';
import { EQUIP_SLOTS } from '../systems/inventory/types.js';
import { hexKey, isAdjacent } from '../core/hex.js';

export function validateContent(c: Content): string[] {
  const p: string[] = [];

  const cond = (x: Cond, where: string): void => {
    if ('trait' in x && !c.traits[x.trait]) p.push(`${where}: unknown trait "${x.trait}"`);
    else if ('condition' in x && !c.conditions[x.condition]) p.push(`${where}: unknown condition "${x.condition}"`);
    else if ('item' in x && !c.items[x.item]) p.push(`${where}: unknown item "${x.item}"`);
    else if ('not' in x) cond(x.not, where);
    else if ('any' in x) x.any.forEach((y) => cond(y, where));
    else if (!('tag' in x) && !('flag' in x) && !('var' in x) && !('trait' in x) && !('item' in x) && !('world' in x) && !('condition' in x)) p.push(`${where}: malformed condition`);
  };
  const conds = (xs: Cond[] | undefined, where: string) => xs?.forEach((x) => cond(x, where));

  for (const [k, t] of Object.entries(c.traits)) {
    if (t.id !== k) p.push(`trait "${k}" has mismatched id`);
    if (!t.name || !t.description || !t.note) p.push(`trait "${k}" needs name, description and note`);
    for (const e of t.evolves ?? []) if (!c.traits[e.with] || !c.traits[e.into]) p.push(`trait "${k}" evolves via unknown trait`);
    conds(t.revealWhen, `trait "${k}"`);
    if (!c.codex[`trait_${k}`]) p.push(`trait "${k}" has no codex entry`);
  }
  for (const [k, i] of Object.entries(c.items)) if (i.id !== k) p.push(`item "${k}" has mismatched id`);
  for (const [k, e] of Object.entries(c.codex)) if (e.id !== k || !e.note) p.push(`codex "${k}" is malformed`);
  if (!Number.isInteger(c.carrySlots) || c.carrySlots < 1) p.push('carrySlots must be a positive whole number');
  for (const t of c.startingTraits) if (!c.traits[t]) p.push(`unknown starting trait "${t}"`);
  for (const s of c.startingItems) {
    if (!c.items[s.item]) p.push(`unknown starting item "${s.item}"`);
    else if (s.equip && !c.items[s.item]!.slot) p.push(`starting item "${s.item}" cannot be equipped`);
  }
  for (const [k, i] of Object.entries(c.conditions)) {
    if (i.id !== k) p.push(`condition "${k}" has mismatched id`);
    if (!i.name || !i.description || !i.note) p.push(`condition "${k}" needs name, description and note`);
    conds(i.revealWhen, `condition "${k}"`);
    if (!c.codex[`condition_${k}`]) p.push(`condition "${k}" has no codex entry`);
  }
  for (const [k, i] of Object.entries(c.items)) {
    if (i.slot && !EQUIP_SLOTS.includes(i.slot)) p.push(`item "${k}" has an unknown slot`);
    if (i.relic?.fits?.some((f) => !EQUIP_SLOTS.includes(f))) p.push(`relic "${k}" fits an unknown slot`);
    if ((i.sockets ?? 0) > 0 && !i.slot) p.push(`item "${k}" has sockets but no slot`);
    if (i.category === 'relic' && !i.relic) p.push(`item "${k}" is a relic without relic effects`);
  }

  validateWorld(c, p, cond);
  validateRefuge(c, p);
  validateCombat(c, p);
  // Discoveries: every key a recipe or study waits on must be something that can actually be found.
  const keyOk = (k: string): boolean => (k.startsWith('item:') ? !!c.items[k.slice(5)] : k.startsWith('creature:') ? !!c.enemies[k.slice(9)] : false);
  for (const d of [...Object.values(c.research), ...Object.values(c.recipes)]) if (d.discover && !keyOk(d.discover)) p.push(`${d.id}: unknown discovery "${d.discover}"`);
  for (const [k, entry] of Object.entries(c.discoveryCodex)) {
    if (!keyOk(k)) p.push(`discoveryCodex: unknown discovery "${k}"`);
    if (!c.codex[entry]) p.push(`discoveryCodex: unknown codex entry "${entry}"`);
  }

  return p;
}

type CondFn = (x: Cond, where: string) => void;

function validateWorld(c: Content, p: string[], cond: CondFn): void {
  const w = c.world;
  const ids = new Set<string>();
  const poiIds = new Set<string>();
  if (!w.regions.some((r) => r.id === w.start.region)) p.push('world start region is unknown');
  for (const r of w.regions) {
    if (ids.has(r.id)) p.push(`duplicate region "${r.id}"`);
    ids.add(r.id);
    const keys = new Set<string>();
    for (const h of r.hexes) {
      if (keys.has(hexKey(h.coord))) p.push(`region "${r.id}" has two hexes at ${hexKey(h.coord)}`);
      keys.add(hexKey(h.coord));
      const loc = h.location;
      if (!loc) continue;
      for (const poi of loc.pois) {
        const where = `poi "${poi.id}"`;
        if (poiIds.has(poi.id)) p.push(`duplicate poi "${poi.id}"`);
        poiIds.add(poi.id);
        poi.requires?.forEach((x) => cond(x, where));
        if (poi.kind === 'resource' && (!poi.yields?.length || poi.yields.some((y) => !c.items[y.item] || y.qty < 1))) p.push(`${where}: resource needs valid yields`);
        if (poi.kind === 'lore' && (!poi.codex || !c.codex[poi.codex])) p.push(`${where}: lore needs a codex entry`);
      }
    }
    if (!keys.has(hexKey(r.entry))) p.push(`region "${r.id}": entry is not one of its hexes`);
    // Every hex must be reachable by walking from the entry.
    const seen = new Set<string>([hexKey(r.entry)]);
    const todo = [r.entry];
    while (todo.length) {
      const cur = todo.pop()!;
      for (const h of r.hexes) if (!seen.has(hexKey(h.coord)) && isAdjacent(cur, h.coord)) { seen.add(hexKey(h.coord)); todo.push(h.coord); }
    }
    for (const h of r.hexes) if (!seen.has(hexKey(h.coord))) p.push(`region "${r.id}": hex ${hexKey(h.coord)} cannot be reached`);
  }
  const hexExists = (region: string, coord: { q: number; r: number }) => w.regions.find((r) => r.id === region)?.hexes.some((h) => hexKey(h.coord) === hexKey(coord));
  const linkIds = new Set<string>();
  for (const l of w.links) {
    if (linkIds.has(l.id)) p.push(`duplicate link "${l.id}"`);
    linkIds.add(l.id);
    if (!hexExists(l.from.region, l.from.hex) || !hexExists(l.to.region, l.to.hex)) p.push(`link "${l.id}" joins a hex that does not exist`);
    l.requires?.forEach((x) => cond(x, `link "${l.id}"`));
  }
}

function validateRefuge(c: Content, p: string[]): void {
  const r = c.refuge;
  if (!(r.tickMs > 0)) p.push('refuge tickMs must be positive');
  const cells = new Set<string>();
  let housing = 0;
  for (const [k, b] of Object.entries(r.buildings)) {
    if (b.id !== k) p.push(`building "${k}" has mismatched id`);
    const cell = `${b.cell.x},${b.cell.y}`;
    if (cells.has(cell)) p.push(`refuge: two buildings in cell ${cell}`);
    cells.add(cell);
    if (b.cell.x < 0 || b.cell.y < 0 || b.cell.x >= r.grid.w || b.cell.y >= r.grid.h) p.push(`refuge: building "${k}" is outside the grid`);
    if (!(b.buildTime >= 0) || (!b.startsBuilt && b.buildTime <= 0)) p.push(`building "${k}" needs a positive build time`);
    if (b.slots < 0) p.push(`building "${k}" has negative slots`);
    if (b.category === 'production') {
      if (!b.produces || !c.items[b.produces.item] || b.produces.qty < 1 || !(b.produces.every > 0)) p.push(`building "${k}" needs a valid product`);
      if (b.slots < 1) p.push(`building "${k}" produces but has no posts`);
    } else if (b.produces) p.push(`building "${k}" produces but is not a production building`);
    if (b.startsBuilt) housing += b.housing ?? 0;
  }
  if (r.inhabitants.length > housing) p.push('refuge starts over its housing');
  if (!Object.values(r.buildings).some((b) => b.category === 'storage' && b.startsBuilt)) p.push('refuge needs a storage building from the start');
  if (r.inhabitants.some((i) => i.healer) && !Object.values(r.buildings).some((b) => b.category === 'infirmary')) p.push('refuge has a healer but no infirmary');
  for (const i of r.inhabitants) for (const t of i.traits) if (!c.traits[t]) p.push(`refuge: inhabitant "${i.id}" has unknown trait "${t}"`);
  if (c.startingItems.length) p.push('nothing is carried at the start');
  const cost = (list: { item: string; qty: number }[], where: string) => list.forEach((x) => { if (!c.items[x.item] || x.qty < 1) p.push(`${where}: bad item cost "${x.item}"`); });
  const categories = new Set(Object.values(r.buildings).map((f) => f.category as string));
  for (const [k, d] of Object.entries(c.research)) {
    if (d.id !== k) p.push(`research "${k}" has mismatched id`);
    cost(d.cost, `research "${k}"`);
    for (const q of d.requires) if (!c.research[q]) p.push(`research "${k}" requires unknown "${q}"`);
    if (d.facility && !categories.has(d.facility)) p.push(`research "${k}" needs unknown building category "${d.facility}"`);
  }
  for (const [k, d] of Object.entries(c.recipes)) {
    if (d.id !== k) p.push(`recipe "${k}" has mismatched id`);
    cost(d.inputs, `recipe "${k}" inputs`);
    cost(d.outputs, `recipe "${k}" outputs`);
    if (d.facility && !r.buildings[d.facility] && !categories.has(d.facility)) p.push(`recipe "${k}" needs unknown building "${d.facility}"`);
    if (d.requiresResearch && !c.research[d.requiresResearch]) p.push(`recipe "${k}" requires unknown research`);
  }
  // Research may not depend on itself.
  const visiting = new Set<string>();
  const cyc = (id: string): boolean => {
    if (visiting.has(id)) return true;
    visiting.add(id);
    const bad = (c.research[id]?.requires ?? []).some(cyc);
    visiting.delete(id);
    return bad;
  };
  for (const id of Object.keys(c.research)) if (cyc(id)) p.push(`research "${id}" depends on itself`);
}

function validateCombat(c: Content, p: string[]): void {
  const r = c.combat;
  const knownKey = (k: string): boolean => {
    if (k.startsWith('item:')) return !!c.items[k.slice(5)];
    if (k.startsWith('ability:')) return !!r.abilities[k.slice(8)];
    return true; // plain tags are an open vocabulary
  };
  for (const [k, e] of Object.entries(c.enemies)) {
    if (e.id !== k) p.push(`enemy "${k}" has mismatched id`);
    if (![0, 1, 2].includes(e.tier)) p.push(`enemy "${k}" has an invalid tier`);
    if (!(e.toughness >= 0) || !(e.menace >= 0)) p.push(`enemy "${k}" has invalid toughness or menace`);
    if (e.codex && !c.codex[e.codex]) p.push(`enemy "${k}" has unknown codex entry`);
    for (const b of e.behaviours) if (!r.behaviours[b]) p.push(`enemy "${k}" uses unknown behaviour "${b}"`);
    for (const w of Object.keys(e.weaknesses)) if (!knownKey(w)) p.push(`enemy "${k}" has weakness on unknown "${w}"`);
    for (const l of e.loot) {
      if (!c.items[l.item]) p.push(`enemy "${k}" drops unknown item "${l.item}"`);
      if (!(l.chance >= 0 && l.chance <= 1) || !(l.qty > 0)) p.push(`enemy "${k}" has an invalid loot entry for "${l.item}"`);
    }
  }
  for (const [k, d] of Object.entries(c.combats)) {
    if (d.id !== k) p.push(`combat "${k}" has mismatched id`);
    if (d.enemies.length === 0) p.push(`combat "${k}" has no enemies`);
    if (!(d.maxParticipants >= 1)) p.push(`combat "${k}" must allow at least one participant`);
    for (const e of d.enemies) if (!c.enemies[e.enemy] || e.count < 1) p.push(`combat "${k}" uses unknown enemy "${e.enemy}"`);
    for (const e of d.environment) if (!r.environments[e]) p.push(`combat "${k}" uses unknown environment "${e}"`);
  }
  for (const [k, a] of Object.entries(r.abilities)) if (a.id !== k) p.push(`ability "${k}" has mismatched id`);
  for (const k of Object.keys(r.itemPower)) if (!c.items[k]) p.push(`combat rules give power to unknown item "${k}"`);
  for (const [b, mods] of Object.entries(r.behaviours)) for (const m of mods) for (const k of m.whenAny) if (!knownKey(k)) p.push(`behaviour "${b}" refers to unknown "${k}"`);
  if (!c.conditions[r.injury]) p.push(`combat injury "${r.injury}" is not a condition`);
  if (!r.environments[r.nightTag]) p.push(`night tag "${r.nightTag}" is not an environment`);
  const dc = r.dayCycle;
  if (!(dc.lengthMs > 0 && dc.nightStartMs >= 0 && dc.nightStartMs < dc.nightEndMs && dc.nightEndMs <= dc.lengthMs)) p.push('combat day cycle is not sensible');
  if (!(r.minWindowMs > 0 && r.minWindowMs <= r.maxWindowMs)) p.push('combat windows are not sensible');
  if (r.crowding.length === 0) p.push('combat crowding is empty');
  for (const w of c.world.regions.flatMap((reg) => reg.hexes)) {
    for (const poi of w.location?.pois ?? []) {
      if (poi.kind === 'hostile' && (!poi.combatId || !c.combats[poi.combatId])) p.push(`poi "${poi.id}" is hostile without a valid combat`);
    }
  }
}
