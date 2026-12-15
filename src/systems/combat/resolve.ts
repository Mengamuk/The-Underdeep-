// Automated resolution. A pure function of a frozen EncounterRecord: no clock, no save, no ambient randomness.
// The same record gives the same outcome on any machine, whoever triggers it and whenever they do.
import { createRng, type Rng } from '../../core/rng.js';
import { isNight } from '../../core/time.js';
import type { Band, CombatDefs, Danger, EncounterOutcome, EncounterRecord, EnemyDef, Fate, Modifier, Participant, ParticipantResult, Power, Tier, WorldEffect } from './types.js';

const r2 = (n: number): number => Math.round(n * 100) / 100;
const add = (a: Required<Power>, b: Power | undefined): void => {
  a.strike += b?.strike ?? 0;
  a.guard += b?.guard ?? 0;
  a.cunning += b?.cunning ?? 0;
};
const zero = (): Required<Power> => ({ strike: 0, guard: 0, cunning: 0 });

/** What a participant brings that rules can match: hidden tags, readied items and ability. */
export function keysOf(p: Participant): string[] {
  return [...p.tags, ...p.readied.items.map((i) => `item:${i.item}`), ...(p.readied.ability ? [`ability:${p.readied.ability}`] : [])];
}

interface Foe {
  tier: Tier;
  names: string;
  toughness: number;
  menace: number;
  weaknesses: Record<string, number>;
  behaviours: string[];
  loot: EnemyDef['loot'];
  codex: string | undefined;
  escapable: boolean;
}

/** A fight may have several enemies; they act as one pressure. */
function foe(rec: EncounterRecord, defs: CombatDefs): Foe {
  const def = defs.combats[rec.defId];
  const f: Foe = { tier: 0, names: '', toughness: 0, menace: 0, weaknesses: {}, behaviours: [], loot: [], codex: undefined, escapable: true };
  const names: string[] = [];
  for (const e of def?.enemies ?? []) {
    const d = defs.enemies[e.enemy];
    if (!d) continue;
    f.tier = Math.max(f.tier, d.tier) as Tier;
    f.toughness += d.toughness * e.count;
    f.menace += d.menace * e.count;
    for (const [k, v] of Object.entries(d.weaknesses)) f.weaknesses[k] = Math.max(f.weaknesses[k] ?? 0, v);
    for (const b of d.behaviours) if (!f.behaviours.includes(b)) f.behaviours.push(b);
    f.loot.push(...d.loot);
    f.codex ??= d.codex;
    f.escapable &&= d.escapable ?? d.tier < 2;
    names.push(e.count > 1 ? `${d.name} (${e.count})` : d.name);
  }
  f.names = names.join(' and ');
  return f;
}

interface Evaluation {
  active: Participant[];
  /** Each active participant's own power, after the place has had its say. */
  own: Map<string, Required<Power>>;
  kill: number;
  stand: number;
  menace: number;
  toughness: number;
  env: string[];
  foe: Foe;
  atNight: boolean;
}

export function evaluate(rec: EncounterRecord, defs: CombatDefs, at: number): Evaluation {
  const rules = defs.combat;
  const def = defs.combats[rec.defId];
  const f = foe(rec, defs);
  const atNight = isNight(at, rules.dayCycle);
  const env = [...(def?.environment ?? []), ...(atNight ? [rules.nightTag] : [])];
  const active = rec.participants.filter((p) => p.status === 'ready').slice(0, def?.maxParticipants ?? 1);

  const own = new Map<string, Required<Power>>();
  for (const p of active) {
    const pw = zero();
    for (const t of p.tags) add(pw, rules.tagPower[t]);
    const ab = p.readied.ability ? rules.abilities[p.readied.ability] : undefined;
    if (ab && ab.requires.every((t) => p.tags.includes(t))) add(pw, ab.edge);
    for (const it of p.readied.items) add(pw, rules.itemPower[it.item]);
    for (const k of keysOf(p)) pw.strike += f.weaknesses[k] ?? 0;
    for (const e of env) {
      const u = rules.environments[e]?.unless;
      if (u && !p.tags.includes(u.tag)) add(pw, u.edge);
    }
    own.set(p.id, pw);
  }

  // Crowding: more people help, with diminishing returns, and some places only hold so many.
  const cap = Math.min(...env.map((e) => rules.environments[e]?.maxEffective ?? Infinity));
  const ranked = [...active].sort((a, b) => {
    const sum = (x: Required<Power>) => x.strike + x.guard + x.cunning;
    return sum(own.get(b.id)!) - sum(own.get(a.id)!);
  });
  const team = zero();
  ranked.forEach((p, i) => {
    if (i >= cap) return;
    const w = rules.crowding[Math.min(i, rules.crowding.length - 1)] ?? 1;
    const o = own.get(p.id)!;
    team.strike += o.strike * w;
    team.guard += o.guard * w;
    team.cunning += o.cunning * w;
  });

  let menace = f.menace;
  let toughness = f.toughness;
  for (const e of env) menace += rules.environments[e]?.menace ?? 0;
  for (const b of f.behaviours) {
    for (const m of (rules.behaviours[b] ?? []) as Modifier[]) {
      const hits = active.filter((p) => keysOf(p).some((k) => m.whenAny.includes(k))).length;
      const times = m.each ? hits : hits > 0 ? 1 : 0;
      menace += (m.menace ?? 0) * times;
      toughness += (m.toughness ?? 0) * times;
      for (let i = 0; i < times; i++) add(team, m.group);
    }
  }
  const kill = r2(team.strike + 0.5 * team.cunning - toughness);
  const stand = r2(team.guard + 0.5 * team.cunning - menace);
  return { active, own, kill, stand, menace: r2(menace), toughness: r2(toughness), env, foe: f, atNight };
}

export function bandOf(kill: number, stand: number, menace: number, defs: CombatDefs): Band {
  const r = defs.combat;
  if (kill >= 0 && stand >= 0) return kill >= r.routAt ? 'rout' : 'victory';
  if (kill >= 0) return 'costly_victory';
  if (stand >= 0) return 'stalemate';
  return -stand >= r.disasterRatio * menace ? 'disaster' : 'retreat';
}

/** What would probably happen if it resolved now, without any luck. Words for the player; never numbers. */
export function assess(rec: EncounterRecord, defs: CombatDefs, at: number): { danger: Danger; likely: Band } {
  const e = evaluate(rec, defs, at);
  const likely = e.active.length === 0 ? 'disaster' : bandOf(e.kill, e.stand, e.menace, defs);
  const danger: Danger = likely === 'rout' || likely === 'victory' ? 'manageable' : likely === 'disaster' && e.foe.tier >= 1 ? 'deadly' : 'risky';
  return { danger, likely };
}

const list = (xs: string[]): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

export function resolveEncounter(rec: EncounterRecord, defs: CombatDefs, resolvedAt: number, rng: Rng = createRng(rec.seed)): EncounterOutcome {
  const rules = defs.combat;
  const def = defs.combats[rec.defId]!;
  const ev = evaluate(rec, defs, resolvedAt);
  const nameOf = (id: string) => rec.participants.find((p) => p.id === id)?.name ?? id;
  const results: Record<string, ParticipantResult> = {};
  for (const p of rec.participants) results[p.id] = { fate: 'unharmed', injuries: [], loot: [], consumed: [], discoveries: [] };
  const base = { resolvedAt, atNight: ev.atNight, appliedTo: [] as string[] };
  const names = list(ev.active.map((p) => p.name));
  const place = ev.atNight ? ' Night had come to the place.' : '';

  // The initiator's stance: slip away rather than fight a fight that is already lost.
  const predicted = ev.active.length === 0 ? 'disaster' : bandOf(ev.kill, ev.stand, ev.menace, defs);
  if (ev.active.length === 0 || (rec.stance === 'withdraw_if_outmatched' && (predicted === 'retreat' || predicted === 'disaster') && ev.foe.escapable)) {
    return { ...base, band: 'withdrawn', story: [`${names || 'Nobody'} took the measure of the ${ev.foe.names} and judged it too much.${place}`, 'They slipped away before it came to a fight. The creature is still there.'], results, world: [] };
  }

  // Luck: two draws, then one per participant and one per loot entry, always in the same order.
  const killM = r2(ev.kill + (rng.next() * 2 - 1) * rules.swing);
  const standM = r2(ev.stand + (rng.next() * 2 - 1) * rules.swing);
  const band = bandOf(killM, standM, ev.menace, defs);
  const won = band === 'rout' || band === 'victory' || band === 'costly_victory';

  // Harm falls on the weakest guard first.
  const harm = band === 'costly_victory' || band === 'retreat' || band === 'disaster' ? Math.max(0, -standM) : 0;
  const weight = (p: Participant) => 1 / (1 + Math.max(0, ev.own.get(p.id)!.guard + 0.5 * ev.own.get(p.id)!.cunning));
  const totalW = ev.active.reduce((n, p) => n + weight(p), 0) || 1;
  const lethal = rules.lethalHarm[ev.foe.tier];
  const hurt: string[] = [];
  const dead: string[] = [];
  for (const p of ev.active) {
    const res = results[p.id]!;
    const h = (harm * weight(p)) / totalW;
    const jitter = (rng.next() * 2 - 1) * 0.5;
    let fate: Fate = 'unharmed';
    if (band === 'disaster' && lethal !== null && h + jitter >= lethal) fate = 'dead';
    else if (h >= rules.seriousHarm) fate = 'badly_hurt';
    else if (h >= rules.hurtHarm) fate = 'hurt';
    res.fate = fate;
    if (fate === 'hurt') res.injuries.push({ condition: rules.injury, severity: 'minor' });
    if (fate === 'badly_hurt') res.injuries.push({ condition: rules.injury, severity: 'serious' });
    if (fate === 'dead') dead.push(p.name);
    else if (fate !== 'unharmed') hurt.push(p.name);
    // Whatever was readied is spent, win or lose.
    res.consumed = p.readied.items.map((i) => ({ ...i }));
  }

  for (const p of ev.active) {
    const res = results[p.id]!;
    for (const l of ev.foe.loot) {
      const roll = rng.next();
      if (won && res.fate !== 'dead' && roll < Math.min(0.95, l.chance + (band === 'rout' ? 0.2 : 0))) res.loot.push({ item: l.item, qty: l.qty });
    }
    if (ev.foe.codex) res.discoveries.push(ev.foe.codex);
  }

  const site = rec.site.poiId;
  const world: WorldEffect[] = [];
  if (won) world.push({ change: `cleared:${site}`, ...(def.respawnMs ? { until: resolvedAt + def.respawnMs } : {}) });
  else if (band === 'stalemate' || band === 'retreat') world.push({ change: `weakened:${site}`, ...(def.respawnMs ? { until: resolvedAt + def.respawnMs } : {}) });
  else world.push({ change: `emboldened:${site}`, ...(def.respawnMs ? { until: resolvedAt + def.respawnMs } : {}) });

  // A few lines built from what actually decided it.
  const story: string[] = [];
  const foe = ev.foe.names;
  const brought = ev.active.flatMap((p) => [...(p.readied.ability && rules.abilities[p.readied.ability] ? [rules.abilities[p.readied.ability]!.name.toLowerCase()] : []), ...p.readied.items.map((i) => defs.items[i.item]?.name.toLowerCase() ?? i.item)]);
  const opening: Record<Band, string> = {
    rout: `${names} met the ${foe} and broke it almost at once.`,
    victory: `${names} met the ${foe} and brought it down.`,
    costly_victory: `${names} brought the ${foe} down, and paid for it.`,
    stalemate: `${names} could not put the ${foe} down, and it could not get through them. It gave up the ground.`,
    retreat: `${names} could not hold against the ${foe} and fell back.`,
    disaster: `${names} ${ev.active.length > 1 ? 'were' : 'was'} overrun by the ${foe}.`,
    withdrawn: '',
  };
  story.push(opening[band] + place);
  if (brought.length) story.push(`They had ${list(brought)} ready, and it was all spent.`);
  const caughtOut = ev.active.some((p) => ev.env.some((e) => { const u = rules.environments[e]?.unless; return u && !p.tags.includes(u.tag); }));
  if (caughtOut) story.push('The place worked against anyone who came unprepared for it.');
  if (hurt.length) story.push(`${list(hurt)} came away hurt.`);
  if (dead.length) story.push(`${list(dead)} did not come back.`);
  void nameOf;

  return { ...base, band, story, results, world };
}
