// Content validation: malformed data must fail loudly at startup, not mid-game.
import type { Cond, Content, Effect, EncounterDef, Outcome, Reaction } from '../engine/types.js';

export function validateContent(c: Content): string[] {
  const p: string[] = [];

  const cond = (x: Cond, where: string): void => {
    if ('trait' in x && !c.traits[x.trait]) p.push(`${where}: unknown trait "${x.trait}"`);
    else if ('item' in x && !c.items[x.item]) p.push(`${where}: unknown item "${x.item}"`);
    else if ('not' in x) cond(x.not, where);
    else if ('any' in x) x.any.forEach((y) => cond(y, where));
    else if (!('tag' in x) && !('flag' in x) && !('var' in x) && !('trait' in x) && !('item' in x)) p.push(`${where}: malformed condition`);
  };
  const conds = (xs: Cond[] | undefined, where: string) => xs?.forEach((x) => cond(x, where));

  const effects = (xs: Effect[] | undefined, where: string): void => {
    for (const e of xs ?? []) {
      if ((e.op === 'give' || e.op === 'take') && !c.items[e.item]) p.push(`${where}: unknown item "${e.item}"`);
      if (e.op === 'swap' && (!c.items[e.from] || !c.items[e.to])) p.push(`${where}: swap uses unknown item`);
      if ((e.op === 'trait' || e.op === 'dropTrait' || e.op === 'reveal') && !c.traits[e.id]) p.push(`${where}: unknown trait "${e.id}"`);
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
  for (const t of c.startingTraits) if (!c.traits[t]) p.push(`unknown starting trait "${t}"`);
  for (const s of c.startingItems) if (!c.items[s.item]) p.push(`unknown starting item "${s.item}"`);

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

  for (const h of c.map) {
    if (h.encounterId && !c.encounters[h.encounterId]) p.push(`hex "${h.name}" uses unknown encounter "${h.encounterId}"`);
    if (h.find && !c.items[h.find.item]) p.push(`hex "${h.name}" finds unknown item`);
  }
  return p;
}
