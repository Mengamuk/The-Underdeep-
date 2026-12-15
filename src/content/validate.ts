// Content validation: malformed data must fail loudly at startup, not mid-game.
import type { Content } from '../state/types.js';
import type { Cond, Effect, EncounterDef, Outcome, Reaction } from '../systems/scene/types.js';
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

  const effects = (xs: Effect[] | undefined, where: string): void => {
    for (const e of xs ?? []) {
      if ((e.op === 'give' || e.op === 'take') && !c.items[e.item]) p.push(`${where}: unknown item "${e.item}"`);
      if (e.op === 'swap' && (!c.items[e.from] || !c.items[e.to])) p.push(`${where}: swap uses unknown item`);
      if ((e.op === 'trait' || e.op === 'dropTrait' || e.op === 'reveal') && !c.traits[e.id]) p.push(`${where}: unknown trait "${e.id}"`);
      if ((e.op === 'condition' || e.op === 'cure') && !c.conditions[e.id]) p.push(`${where}: unknown condition "${e.id}"`);
      if (e.op === 'codex' && !c.codex[e.id]) p.push(`${where}: unknown codex entry "${e.id}"`);
    }
  };

  const outcomes = (list: Outcome[], d: EncounterDef, where: string): void => {
    if (list.length === 0) p.push(`${where}: no outcomes`);
    list.forEach((o, i) => {
      conds(o.when, where);
      o.chance?.mods?.forEach((m) => cond(m.when, where));
      effects(o.fx, where);
      if (o.goto && !d.nodes[o.goto]) p.push(`${where}: goes to unknown node "${o.goto}"`);
      if (!o.text) p.push(`${where}: outcome ${i} has no text`);
      if (o.chance && (o.chance.base < 0 || o.chance.base > 1)) p.push(`${where}: chance base out of range`);
    });
    const last = list[list.length - 1];
    if (last && (last.when || last.chance)) p.push(`${where}: last outcome must be unconditional`);
  };

  const reactions = (rs: Reaction[] | undefined, d: EncounterDef, where: string, needsFallback: boolean): void => {
    rs?.forEach((r, i) => {
      conds(r.when, `${where}[${i}]`);
      if (needsFallback) outcomes(r.outcomes, d, `${where}[${i}]`);
    });
  };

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

  for (const [k, d] of Object.entries(c.encounters)) {
    if (d.id !== k) p.push(`encounter "${k}" has mismatched id`);
    if (d.starts.length === 0) p.push(`encounter "${k}" has no starts`);
    else if (d.starts[d.starts.length - 1]!.when) p.push(`encounter "${k}": last start must be unconditional`);
    for (const s of d.starts) {
      if (!d.nodes[s.node]) p.push(`encounter "${k}": start uses unknown node "${s.node}"`);
      conds(s.when, `encounter "${k}" start`);
      effects(s.fx, `encounter "${k}" start`);
    }
    for (const [nid, n] of Object.entries(d.nodes)) {
      if (n.id !== nid) p.push(`encounter "${k}": node "${nid}" has mismatched id`);
      if (n.options.length === 0) p.push(`encounter "${k}": node "${nid}" has no options`);
      const seen = new Set<string>();
      for (const o of n.options) {
        const where = `encounter "${k}" / ${nid} / ${o.id}`;
        if (seen.has(o.id)) p.push(`${where}: duplicate option id`);
        seen.add(o.id);
        conds(o.when, where);
        outcomes(o.outcomes, d, where);
      }
      n.state?.forEach((s) => conds(s.when, `encounter "${k}" / ${nid} state`));
    }
    reactions(d.guards, d, `encounter "${k}" guards`, true);
    reactions(d.reactions, d, `encounter "${k}" reactions`, true);
    effects(d.endOfRound, `encounter "${k}" endOfRound`);
  }

  validateWorld(c, p, cond);
  validateRefuge(c, p);
  validateCombat(c, p);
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
      if (loc.autoPoi && !loc.pois.some((x) => x.id === loc.autoPoi)) p.push(`location "${loc.id}": unknown autoPoi`);
      for (const poi of loc.pois) {
        const where = `poi "${poi.id}"`;
        if (poiIds.has(poi.id)) p.push(`duplicate poi "${poi.id}"`);
        poiIds.add(poi.id);
        poi.requires?.forEach((x) => cond(x, where));
        if (poi.kind === 'encounter' && (!poi.encounterId || !c.encounters[poi.encounterId])) p.push(`${where}: unknown encounter`);
        if (poi.kind === 'resource' && (!poi.yields?.length || poi.yields.some((y) => !c.items[y.item] || y.qty < 1))) p.push(`${where}: resource needs valid yields`);
        if (poi.kind === 'lore' && (!poi.codex || !c.codex[poi.codex])) p.push(`${where}: lore needs a codex entry`);
        if ((poi.kind === 'resource' || poi.kind === 'lore') && !poi.text) p.push(`${where}: needs text`);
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
  if (r.capacity < 1) p.push('refuge capacity must be positive');
  if (r.inhabitants.length > r.capacity) p.push('refuge starts over capacity');
  const cells = new Set<string>();
  const roomIds = new Set<string>();
  for (const x of r.rooms) {
    const k = `${x.cell.x},${x.cell.y}`;
    if (cells.has(k)) p.push(`refuge: two rooms in cell ${k}`);
    cells.add(k);
    if (roomIds.has(x.id)) p.push(`refuge: duplicate room "${x.id}"`);
    roomIds.add(x.id);
    if (x.cell.x < 0 || x.cell.y < 0 || x.cell.x >= r.grid.w || x.cell.y >= r.grid.h) p.push(`refuge: room "${x.id}" is outside the grid`);
    if (x.state === 'built' && (!x.facility || !r.facilities[x.facility])) p.push(`refuge: built room "${x.id}" needs a known facility`);
    if (x.state !== 'built' && x.facility) p.push(`refuge: room "${x.id}" has a facility but is not built`);
  }
  for (const i of r.inhabitants) for (const t of i.traits) if (!c.traits[t]) p.push(`refuge: inhabitant "${i.id}" has unknown trait "${t}"`);
  const cost = (list: { item: string; qty: number }[], where: string) => list.forEach((x) => { if (!c.items[x.item] || x.qty < 1) p.push(`${where}: bad item cost "${x.item}"`); });
  for (const [k, f] of Object.entries(r.facilities)) {
    if (f.id !== k) p.push(`facility "${k}" has mismatched id`);
    cost(f.cost, `facility "${k}"`);
    if (f.requiresResearch && !c.research[f.requiresResearch]) p.push(`facility "${k}" requires unknown research`);
  }
  cost(r.startingStorage, 'refuge storage');
  const categories = new Set(Object.values(r.facilities).map((f) => f.category as string));
  for (const [k, d] of Object.entries(c.research)) {
    if (d.id !== k) p.push(`research "${k}" has mismatched id`);
    cost(d.cost, `research "${k}"`);
    for (const q of d.requires) if (!c.research[q]) p.push(`research "${k}" requires unknown "${q}"`);
    if (d.facility && !categories.has(d.facility)) p.push(`research "${k}" needs unknown facility category "${d.facility}"`);
  }
  for (const [k, d] of Object.entries(c.recipes)) {
    if (d.id !== k) p.push(`recipe "${k}" has mismatched id`);
    cost(d.inputs, `recipe "${k}" inputs`);
    cost(d.outputs, `recipe "${k}" outputs`);
    if (d.facility && !r.facilities[d.facility]) p.push(`recipe "${k}" needs unknown facility "${d.facility}"`);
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
