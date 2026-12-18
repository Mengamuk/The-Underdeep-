// Validation for the exploration and survival content: injuries, live enemies, searching and sites.
import { isAdjacent } from '../core/hex.js';
import type { Cond } from '../core/cond.js';
import type { Content } from '../state/types.js';
import type { ActionDef } from '../systems/interact/types.js';
import * as World from '../systems/world/world.js';

export function validateSurvival(c: Content): string[] {
  const p: string[] = [];
  const item = (id: string, where: string) => {
    if (!c.items[id]) p.push(`${where}: unknown item "${id}"`);
  };
  const cond = (x: Cond, where: string): void => {
    if ('trait' in x && !c.traits[x.trait]) p.push(`${where}: unknown trait "${x.trait}"`);
    else if ('condition' in x && !c.conditions[x.condition]) p.push(`${where}: unknown condition "${x.condition}"`);
    else if ('item' in x) item(x.item, where);
    else if ('not' in x) cond(x.not, where);
    else if ('any' in x) x.any.forEach((y) => cond(y, where));
  };

  for (const [k, d] of Object.entries(c.injuries)) {
    if (d.id !== k) p.push(`injury "${k}" has mismatched id`);
    for (const cost of d.refuge.cost) item(cost.item, `injury "${k}"`);
    if (d.worsensInto && !c.injuries[d.worsensInto]) p.push(`injury "${k}" worsens into unknown "${d.worsensInto}"`);
    if (d.worsensInto && !(d.worsensAfter && d.worsensAfter > 0)) p.push(`injury "${k}" worsens without a time`);
    if (!(d.refuge.ticks > 0)) p.push(`injury "${k}" needs a recovery time`);
    if (d.field && !Object.values(c.items).some((i) => i.tags.includes(d.field!.tag))) p.push(`injury "${k}" can be treated in the field but no item has the tag "${d.field.tag}"`);
  }

  for (const [k, e] of Object.entries(c.live)) {
    if (!c.enemies[k]) p.push(`live enemy "${k}" has no enemy definition`);
    if (!(e.hp > 0 && e.damage > 0)) p.push(`live enemy "${k}" needs health and damage`);
    if (e.intents.length === 0) p.push(`live enemy "${k}" has no intents`);
    for (const i of e.injuries) if (!c.injuries[i.id]) p.push(`live enemy "${k}" inflicts unknown injury "${i.id}"`);
  }
  for (const d of Object.values(c.combats)) for (const e of d.enemies) if (!c.live[e.enemy]) p.push(`combat "${d.id}" has an enemy with no live behaviour: "${e.enemy}"`);

  const deposits = new Map<string, number>();
  const stagesSet = new Set<string>();
  const stagesNeeded: { id: string; where: string }[] = [];
  const action = (a: ActionDef, where: string): void => {
    for (const y of a.yields ?? []) item(y.item, where);
    for (const x of a.req?.need ?? []) cond(x, where);
    for (const x of a.req?.any ?? []) cond(x, where);
    for (const x of a.req?.consume ?? []) item(x.item, where);
    if (a.req && !a.req.hint) p.push(`${where}: requirement has no hint`);
    if (a.hazard) {
      if (a.hazard.injury && !c.injuries[a.hazard.injury]) p.push(`${where}: hazard causes unknown injury`);
      a.hazard.avoid?.forEach((x) => cond(x, where));
      if (!(a.hazard.chance >= 0 && a.hazard.chance <= 1)) p.push(`${where}: hazard chance out of range`);
    }
    if (a.codex && !c.codex[a.codex]) p.push(`${where}: unknown codex entry "${a.codex}"`);
    if (a.deposit) {
      if (!(a.deposit.total > 0)) p.push(`${where}: deposit needs a size`);
      const known = deposits.get(a.deposit.id);
      if (known !== undefined && known !== a.deposit.total) p.push(`${where}: deposit "${a.deposit.id}" is given two sizes`);
      deposits.set(a.deposit.id, a.deposit.total);
    }
    if (a.setsStage) stagesSet.add(`${a.setsStage.id}:${a.setsStage.to}`);
    if (a.needsStage) stagesNeeded.push({ id: `${a.needsStage.id}:${a.needsStage.atLeast}`, where });
    if (a.grants && !c.traits[a.grants]) p.push(`${where}: grants unknown trait "${a.grants}"`);
    if (a.triggers) {
      const t = World.findPoi(c.world, a.triggers.poi)?.poi;
      if (!t || t.kind !== 'hostile' || !t.hidden) p.push(`${where}: triggers "${a.triggers.poi}", which is not a hidden hostile site`);
      if (!(a.triggers.chance > 0 && a.triggers.chance <= 0.5)) p.push(`${where}: a trigger should be occasional (chance up to 0.5)`);
    }
  };

  for (const region of c.world.regions) {
    for (const hex of region.hexes) {
      const where = `hex "${hex.name}"`;
      for (const s of hex.salvage ?? []) {
        item(s.item, where);
        if (!(s.chance >= 0 && s.chance <= 1) || !(s.qty > 0)) p.push(`${where}: invalid salvage entry for "${s.item}"`);
      }
      for (const id of hex.reveals ?? []) {
        const poi = hex.location?.pois.find((x) => x.id === id);
        if (!poi) p.push(`${where}: reveals unknown point of interest "${id}"`);
        else if (!poi.hidden) p.push(`${where}: reveals "${id}", which is not hidden`);
      }
      if (hex.ambush) {
        const poi = hex.location?.pois.find((x) => x.id === hex.ambush!.poi);
        if (!poi || poi.kind !== 'hostile' || !poi.hidden) p.push(`${where}: ambush names "${hex.ambush.poi}", which is not a hidden hostile site in this hex`);
        if (!(hex.ambush.chance > 0 && hex.ambush.chance <= 0.5)) p.push(`${where}: an ambush should be occasional (chance up to 0.5)`);
      }
      for (const cl of hex.clues ?? []) {
        if (!region.hexes.some((h) => h.coord.q === cl.about.q && h.coord.r === cl.about.r)) p.push(`${where}: clue "${cl.id}" is about a hex that does not exist`);
        else if (!isAdjacent(hex.coord, cl.about)) p.push(`${where}: clue "${cl.id}" is not about a neighbouring hex`);
        cl.when?.forEach((x) => cond(x, `${where} clue "${cl.id}"`));
      }
      for (const poi of hex.location?.pois ?? []) {
        if (poi.kind === 'site') {
          if (!poi.site || poi.site.actions.length === 0) p.push(`site "${poi.id}" has no actions`);
          const ids = new Set<string>();
          for (const a of poi.site?.actions ?? []) {
            if (ids.has(a.id)) p.push(`site "${poi.id}" repeats action "${a.id}"`);
            ids.add(a.id);
            action(a, `site "${poi.id}" action "${a.id}"`);
          }
        }
      }
    }
  }
  for (const n of stagesNeeded) {
    const [id, at] = n.id.split(':') as [string, string];
    const reachable = [...stagesSet].some((s) => s.startsWith(`${id}:`) && Number(s.split(':')[1]) >= Number(at));
    if (!reachable) p.push(`${n.where}: needs stage "${id}" ${at}, which nothing sets`);
  }
  return p;
}
