import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createRng } from '../src/core/rng.js';
import { clockOf, isNight, nextNightfall } from '../src/core/time.js';
import {
  callForHelp, cachesHere, dangerOf, dismissReport, initiateEncounter, lootCache, moveTo, poiList, prepareEncounter, setStance, settleEncounters, startEncounter, visitPoi, withdrawFromEncounter,
} from '../src/state/game.js';
import { deserializeGame, loadGame, serializeGame } from '../src/state/persistence.js';
import type { Content, GameState, StepResult } from '../src/state/types.js';
import * as Fight from '../src/systems/combat/encounter.js';
import { assess, evaluate, resolveEncounter } from '../src/systems/combat/resolve.js';
import type { EncounterRecord, Participant, Readied } from '../src/systems/combat/types.js';
import { validateContent } from '../src/content/validate.js';
import { Inv, carries, content as baseContent, fresh, hasCondition } from './helpers.js';

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const MORNING = 10 * HOUR; // well before nightfall (18h)
const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};

/** The shipped content with hostile sites added to the starting hex (the live map has none yet). */
function withHostiles(): Content {
  const c = structuredClone(baseContent);
  const start = c.world.start;
  const region = c.world.regions.find((r) => r.id === start.region)!;
  const hex = region.hexes.find((h) => h.coord.q === start.hex.q && h.coord.r === start.hex.r)!;
  hex.location!.pois.push(
    { id: 'den', kind: 'hostile', name: 'A den', description: '', combatId: 'gnawling_den' },
    { id: 'ledge', kind: 'hostile', name: 'A ledge', description: '', combatId: 'stalker_ledge' },
    { id: 'lair', kind: 'hostile', name: 'A lair', description: '', combatId: 'deep_lair' },
  );
  return c;
}
const c = withHostiles();

const who = (id: string, tags: string[], name = id): Participant => ({ id, kind: 'explorer', name, joinedAt: 0, tags, readied: { ability: null, items: [] }, status: 'ready' });
const GEAR = ['blade', 'cloth', 'lamp', 'quiet'];

function record(defId: string, people: Participant[], at = MORNING, extra: Partial<EncounterRecord> = {}): EncounterRecord {
  return {
    id: `fight:${defId}`, defId, site: { region: 'r', hex: { q: 0, r: 0 }, poiId: defId }, status: 'preparing', createdAt: at, resolveAt: at + 2 * HOUR,
    initiatorId: people[0]!.id, stance: 'fight', seed: 7, call: null, participants: people, outcome: null, ...extra,
  };
}

describe('time of day', () => {
  const cycle = c.combat.dayCycle;
  it('knows when night is', () => {
    assert.equal(isNight(MORNING, cycle), false);
    assert.equal(isNight(19 * HOUR, cycle), true);
    assert.equal(isNight(DAY + MORNING, cycle), false);
  });
  it('shows an in-world clock, with night marked', () => {
    assert.deepEqual(clockOf(MORNING + 30 * 60_000, cycle), { hours: 10, minutes: 30, night: false });
    assert.deepEqual(clockOf(DAY + 19 * HOUR, cycle), { hours: 19, minutes: 0, night: true });
  });
  it('finds the next nightfall', () => {
    assert.equal(nextNightfall(MORNING, cycle), 18 * HOUR);
    assert.equal(nextNightfall(19 * HOUR, cycle), DAY + 18 * HOUR);
    assert.equal(nextNightfall(18 * HOUR, cycle), 18 * HOUR);
  });
});

describe('resolution', () => {
  it('is deterministic: the same record always gives the same outcome', () => {
    const rec = record('stalker_ledge', [who('a', GEAR)]);
    const a = resolveEncounter(rec, c, MORNING);
    const b = resolveEncounter(structuredClone(rec), c, MORNING);
    assert.deepEqual(a, b);
  });

  it('is not changed by who or when it is asked, only by the record', () => {
    const rec = record('stalker_ledge', [who('a', GEAR), who('b', GEAR)]);
    assert.deepEqual(resolveEncounter(rec, c, MORNING), resolveEncounter(rec, c, MORNING));
  });

  it('tier 0 is never lethal, whatever the odds', () => {
    for (let seed = 0; seed < 300; seed++) {
      const rec = record('gnawling_den', [who('a', ['clumsy'])], 20 * HOUR, { seed });
      const out = resolveEncounter(rec, c, 20 * HOUR);
      assert.notEqual(out.results['a']!.fate, 'dead');
    }
  });

  it('a weak solo explorer against a tier 2 enemy can die, and cannot slip away', () => {
    let dead = 0;
    for (let seed = 0; seed < 300; seed++) {
      const rec = record('deep_lair', [who('a', ['clumsy'])], 20 * HOUR, { seed, stance: 'withdraw_if_outmatched' });
      const out = resolveEncounter(rec, c, 20 * HOUR);
      assert.notEqual(out.band, 'withdrawn'); // not escapable
      if (out.results['a']!.fate === 'dead') dead++;
    }
    assert.ok(dead > 0, 'deadly enemies must be able to kill');
  });

  it('tier 1 is lethal only in a disaster', () => {
    for (let seed = 0; seed < 300; seed++) {
      const out = resolveEncounter(record('stalker_ledge', [who('a', ['clumsy'])], 20 * HOUR, { seed }), c, 20 * HOUR);
      if (out.results['a']!.fate === 'dead') assert.equal(out.band, 'disaster');
    }
  });

  it('the default stance withdraws when outmatched, protecting newcomers', () => {
    const out = resolveEncounter(record('stalker_ledge', [who('a', GEAR)], MORNING, { stance: 'withdraw_if_outmatched' }), c, MORNING);
    assert.equal(out.band, 'withdrawn');
    assert.equal(out.results['a']!.fate, 'unharmed');
    assert.deepEqual(out.world, []);
  });

  it('help makes a difference: more people do better against the same enemy', () => {
    let solo = 0;
    let group = 0;
    for (let seed = 0; seed < 200; seed++) {
      const s = resolveEncounter(record('stalker_ledge', [who('a', GEAR)], MORNING, { seed }), c, MORNING);
      const g = resolveEncounter(record('stalker_ledge', [who('a', GEAR), who('b', GEAR), who('c', GEAR)], MORNING, { seed }), c, MORNING);
      if (['rout', 'victory', 'costly_victory'].includes(s.band)) solo++;
      if (['rout', 'victory', 'costly_victory'].includes(g.band)) group++;
    }
    assert.ok(group > solo, `group ${group} should beat solo ${solo}`);
  });

  it('a readied flare matters, and is spent', () => {
    const bare = record('stalker_ledge', [who('a', GEAR)]);
    const lit = record('stalker_ledge', [{ ...who('a', GEAR), readied: { ability: null, items: [{ item: 'flare', qty: 1 }] } }]);
    assert.ok(evaluate(lit, c, MORNING).kill > evaluate(bare, c, MORNING).kill);
    assert.ok(evaluate(lit, c, MORNING).stand > evaluate(bare, c, MORNING).stand);
    assert.deepEqual(resolveEncounter({ ...lit, stance: 'fight' }, c, MORNING).results['a']!.consumed, [{ item: 'flare', qty: 1 }]);
  });

  it('night makes it worse, and says so', () => {
    const rec = record('stalker_ledge', [who('a', GEAR)]);
    const day = evaluate(rec, c, MORNING);
    const night = evaluate(rec, c, 19 * HOUR);
    assert.equal(night.atNight, true);
    assert.ok(night.menace > day.menace);
    assert.equal(resolveEncounter({ ...rec, stance: 'fight' }, c, 19 * HOUR).atNight, true);
  });

  it('narrow places cap how many can help', () => {
    const three = record('stalker_ledge', [who('a', GEAR), who('b', GEAR), who('c', GEAR)]);
    const two = record('stalker_ledge', [who('a', GEAR), who('b', GEAR)]);
    assert.equal(evaluate(three, c, MORNING).kill, evaluate(two, c, MORNING).kill);
  });

  it('victories can loot and clear the site; defeats embolden it', () => {
    const strong = record('gnawling_den', [who('a', ['blade', 'cloth', 'lamp', 'quiet', 'tough'])], MORNING, { seed: 3 });
    const won = resolveEncounter(strong, c, MORNING);
    assert.ok(['rout', 'victory', 'costly_victory'].includes(won.band));
    assert.ok(won.world.some((w) => w.change === 'cleared:gnawling_den' && typeof w.until === 'number'));
    const lost = resolveEncounter(record('deep_lair', [who('a', ['clumsy'])], MORNING, { seed: 3 }), c, MORNING);
    assert.ok(!['rout', 'victory', 'costly_victory'].includes(lost.band));
    assert.ok(lost.world.every((w) => !w.change.startsWith('cleared')));
  });

  it('narrates a lone explorer in the singular, and only blames the place when someone was unprepared', () => {
    let story = '';
    for (let seed = 0; seed < 300 && !story; seed++) {
      const out = resolveEncounter(record('deep_lair', [who('a', ['clumsy'], 'Tamsin')], 20 * HOUR, { seed }), c, 20 * HOUR);
      if (out.band === 'disaster') story = out.story.join(' ');
    }
    assert.match(story, /Tamsin was overrun/);
    assert.doesNotMatch(story, /were overrun/);
    const prepared = resolveEncounter(record('gnawling_den', [who('a', ['lamp', 'blade'])], MORNING, { seed: 1 }), c, MORNING);
    assert.doesNotMatch(prepared.story.join(' '), /unprepared/);
  });

  it('describes danger in words, never numbers', () => {
    const rec = record('deep_lair', [who('a', GEAR)]);
    assert.ok(['manageable', 'risky', 'deadly'].includes(assess(rec, c, MORNING).danger));
    assert.equal(assess(rec, c, MORNING).danger, 'deadly');
    assert.equal(assess(record('gnawling_den', [who('a', GEAR)]), c, MORNING).danger, 'manageable');
  });
});

describe('the life of an encounter', () => {
  const site = { region: 'r', hex: { q: 0, r: 0 } };
  const bring = (id: string, tags = GEAR) => ({ id, kind: 'explorer' as const, name: id, tags });
  const make = (defId = 'stalker_ledge', now = MORNING) => Fight.createEncounter({ id: 'f', def: c.combats[defId]!, site: { ...site, poiId: defId }, initiator: bring('a'), now, seed: 5 }, c);

  it('the deadline is nightfall, but never sooner than the minimum window or later than the maximum', () => {
    assert.equal(Fight.deadlineFor(MORNING, c), 18 * HOUR);
    assert.equal(Fight.deadlineFor(17 * HOUR + 30 * 60_000, c), 17.5 * HOUR + 2 * HOUR); // minimum window
    assert.equal(Fight.deadlineFor(19 * HOUR, c), 19 * HOUR + 23 * HOUR); // next nightfall is 23h away
    const tight = structuredClone(c);
    tight.combat.maxWindowMs = 3 * HOUR;
    assert.equal(Fight.deadlineFor(MORNING, tight), MORNING + 3 * HOUR);
  });

  it('others can join only at the site, before the deadline, and while there is room', () => {
    const rec = make();
    assert.equal(Fight.join(rec, bring('b'), { region: 'r', hex: { q: 1, r: 0 } }, MORNING, c).ok, false);
    assert.equal(Fight.join(rec, bring('b'), site, MORNING, c).ok, true);
    assert.equal(Fight.join(rec, bring('b'), site, MORNING, c).ok, false); // already in
    Fight.join(rec, bring('c'), site, MORNING, c);
    Fight.join(rec, bring('d'), site, MORNING, c);
    assert.equal(Fight.join(rec, bring('e'), site, MORNING, c).ok, false); // full (4)
    assert.equal(Fight.join(make(), bring('b'), site, rec.resolveAt, c).ok, false); // too late
  });

  it('readying checks abilities and items', () => {
    const rec = make();
    assert.equal(Fight.ready(rec, 'a', { ability: 'ambush', items: [] }, MORNING, c).ok, true);
    assert.equal(Fight.ready(rec, 'a', { ability: 'nonsense', items: [] }, MORNING, c).ok, false);
    const clumsy = Fight.createEncounter({ id: 'g', def: c.combats['stalker_ledge']!, site: { ...site, poiId: 'x' }, initiator: bring('z', ['clumsy']), now: MORNING, seed: 1 }, c);
    assert.equal(Fight.ready(clumsy, 'z', { ability: 'ambush', items: [] }, MORNING, c).ok, false); // needs quiet
    assert.equal(Fight.ready(rec, 'a', { ability: null, items: [{ item: 'unobtainium', qty: 1 }] }, MORNING, c).ok, false);
    assert.equal(Fight.ready(rec, 'nobody', { ability: null, items: [] }, MORNING, c).ok, false);
  });

  it('a call for help needs a dangerous enemy, and can be made once', () => {
    const vermin = make('gnawling_den');
    assert.equal(Fight.requestHelp(vermin, 'a', 'help!', MORNING, c).ok, false);
    const rec = make();
    assert.equal(Fight.requestHelp(rec, 'a', 'help!', MORNING, c).ok, true);
    assert.equal(rec.call?.text, 'help!');
    assert.equal(Fight.requestHelp(rec, 'a', 'again', MORNING, c).ok, false);
  });

  it('leaving, and an encounter everyone has left', () => {
    const rec = make();
    Fight.join(rec, bring('b'), site, MORNING, c);
    assert.equal(Fight.leave(rec, 'a', MORNING).ok, true);
    assert.equal(rec.status, 'preparing');
    assert.equal(Fight.leave(rec, 'b', MORNING).ok, true);
    assert.equal(rec.status, 'withdrawn');
  });

  it('only the initiator can start it early, and it resolves straight away', () => {
    const rec = make();
    Fight.join(rec, bring('b'), site, MORNING, c);
    assert.equal(Fight.initiate(rec, 'b', MORNING, c).ok, false);
    assert.equal(Fight.initiate(rec, 'a', MORNING, c).ok, true);
    assert.equal(rec.status, 'resolved');
    assert.ok(rec.outcome);
  });

  it('resolves at the deadline, only once, and gives the same answer whenever it is noticed', () => {
    const a = make();
    const b = make();
    assert.equal(Fight.resolveIfDue(a, a.resolveAt - 1, c), false);
    assert.equal(Fight.resolveIfDue(a, a.resolveAt, c), true);
    assert.equal(Fight.resolveIfDue(b, b.resolveAt + 5 * HOUR, c), true); // noticed late
    assert.deepEqual(a.outcome, b.outcome);
    const before = structuredClone(a);
    assert.equal(Fight.resolveIfDue(a, a.resolveAt + DAY, c), false);
    assert.deepEqual(a, before);
  });
});

describe('in the game', () => {
  const at0 = (s = fresh()) => s;
  const ready = (state: GameState, r: Readied, now = MORNING) => ok(prepareEncounter(state, r, now, c));

  it('hostile sites are listed, open, and not something to simply walk into', () => {
    const s = at0();
    const den = poiList(s, c, MORNING).find((v) => v.poi.id === 'den')!;
    assert.equal(den.open, true);
    assert.equal(visitPoi(s, 'den', c).ok, false);
  });

  it('starting an encounter commits you, snapshots your tags and locks travel and gear', () => {
    const s = ok(startEncounter(at0(), 'den', MORNING, c));
    assert.equal(s.engagement, 'fight:den');
    const rec = s.encounters['fight:den']!;
    assert.equal(rec.status, 'preparing');
    assert.ok(rec.participants[0]!.tags.includes('blade'));
    assert.equal(rec.resolveAt, 18 * HOUR);
    assert.equal(moveTo(s, { q: 1, r: 0 }, c).ok, false);
    assert.equal(startEncounter(s, 'ledge', MORNING, c).ok, false);
    assert.equal(poiList(s, c, MORNING).some((v) => v.open), false);
  });

  it('preparing checks you actually carry what you bring', () => {
    const s = ok(startEncounter(at0(), 'ledge', MORNING, c));
    assert.equal(prepareEncounter(s, { ability: null, items: [{ item: 'flare', qty: 5 }] }, MORNING, c).ok, false);
    const r = ready(s, { ability: 'ambush', items: [{ item: 'flare', qty: 1 }] });
    assert.deepEqual(r.encounters['fight:ledge']!.participants[0]!.readied.items, [{ item: 'flare', qty: 1 }]);
  });

  it('calls for help only against dangerous enemies', () => {
    assert.equal(callForHelp(ok(startEncounter(at0(), 'den', MORNING, c)), 'help', MORNING, c).ok, false);
    const s = ok(callForHelp(ok(startEncounter(at0(), 'ledge', MORNING, c)), 'Stalker on the ledge', MORNING, c));
    assert.equal(s.encounters['fight:ledge']!.call?.text, 'Stalker on the ledge');
  });

  it('reports danger in words', () => {
    const s = ok(startEncounter(at0(), 'lair', MORNING, c));
    assert.equal(dangerOf(s, MORNING, c), 'deadly');
  });

  it('withdrawing releases you, and the site is untouched', () => {
    const s = ok(withdrawFromEncounter(ok(startEncounter(at0(), 'den', MORNING, c)), MORNING, c));
    assert.equal(s.engagement, null);
    assert.equal(s.encounters['fight:den']!.status, 'withdrawn');
    assert.equal(poiList(s, c, MORNING).find((v) => v.poi.id === 'den')!.open, true);
  });

  it('a victory applies loot, spent items, codex and clears the site, exactly once', () => {
    let s = at0();
    s.character.traits.push({ id: 'tough_skin', origin: 'acquired', revealed: true, age: 0 });
    s = ok(startEncounter(s, 'den', MORNING, c, 'fight'));
    s = ready(s, { ability: 'brace', items: [{ item: 'bell', qty: 1 }] });
    const bells = Inv.countOf(s.character, 'bell');
    const done = ok(initiateEncounter(s, MORNING, c));
    assert.equal(done.engagement, null);
    assert.equal(done.encounters['fight:den']!.status, 'resolved');
    assert.equal(Inv.countOf(done.character, 'bell'), bells - 1);
    assert.ok(done.codex.includes('gnawling'));
    assert.ok(done.note.length > 0);
    assert.deepEqual(done.encounters['fight:den']!.outcome!.appliedTo, ['player']);
    // Settling again changes nothing.
    assert.deepEqual(ok(settleEncounters(done, MORNING + HOUR, c)), done);
    if (['rout', 'victory', 'costly_victory'].includes(done.encounters['fight:den']!.outcome!.band)) {
      assert.equal(poiList(done, c, MORNING).find((v) => v.poi.id === 'den')!.open, false);
      assert.equal(poiList(done, c, MORNING + 13 * HOUR).find((v) => v.poi.id === 'den')!.open, true); // respawned
    }
  });

  it('leaving the game and returning after the deadline: the fight happened while you were away', () => {
    const s = ok(startEncounter(at0(), 'den', MORNING, c));
    assert.equal(ok(settleEncounters(s, 17 * HOUR, c)).engagement, 'fight:den'); // not yet
    const back = ok(settleEncounters(s, 2 * DAY, c));
    assert.equal(back.engagement, null);
    assert.equal(back.encounters['fight:den']!.status, 'resolved');
    assert.equal(back.encounters['fight:den']!.outcome!.resolvedAt, 18 * HOUR); // at the deadline, not when you came back
  });

  it('an unprepared newcomer facing a dangerous enemy slips away alive when time runs out', () => {
    const s = ok(startEncounter(at0(), 'ledge', MORNING, c)); // default stance
    const back = ok(settleEncounters(s, 2 * DAY, c));
    assert.equal(back.dead, null);
    assert.equal(back.encounters['fight:ledge']!.outcome!.band, 'withdrawn');
    assert.ok(back.character.inventory.length > 0);
  });

  it('death leaves everything carried in a cache on that hex, and ends the run', () => {
    let died: GameState | null = null;
    for (let seed = 1; seed < 400 && !died; seed++) {
      let s = fresh('soft_footed', seed);
      s.character.conditions.push({ id: 'old_wound', severity: 'minor', revealed: true, age: 0 });
      s = ok(startEncounter(s, 'lair', MORNING, c, 'fight'));
      const after = ok(settleEncounters(s, 2 * DAY, c));
      if (after.dead) died = after;
    }
    assert.ok(died, 'someone should die at the deep lair');
    const d = died!;
    assert.deepEqual(d.dead!.hex, d.world.position.hex);
    assert.deepEqual(d.character.inventory, []);
    assert.deepEqual(d.character.equipment, {});
    assert.equal(d.engagement, null);
    const cache = d.world.caches[0]!;
    assert.ok(cache.items.some((i) => i.itemId === 'hatchet'));
    assert.ok(cache.items.some((i) => i.itemId === 'lamp'));
    assert.ok(d.note.includes('left where you fell'));
    assert.equal(moveTo(d, { q: 1, r: 0 }, c).ok, false);
    assert.equal(startEncounter(d, 'den', 2 * DAY, c).ok, false);
    assert.deepEqual(cachesHere(d).map((k) => k.id), [cache.id]);
  });

  it('anyone standing there can take what a fallen explorer left, as far as their pack allows', () => {
    const s = fresh();
    s.world.caches.push({
      id: 'k', region: s.world.position.region, hex: { ...s.world.position.hex }, from: 'Someone',
      items: [{ itemId: 'hatchet', quantity: 1 }, { itemId: 'glimmer_tooth', quantity: 1 }, { itemId: 'shed_scale', quantity: 1 }, { itemId: 'nest_down', quantity: 1 }, { itemId: 'rope_coil', quantity: 1 }],
    });
    const full = structuredClone(s);
    full.character.inventory = ['bell', 'flare', 'rope', 'crowbar', 'a1', 'a2'].map((itemId) => ({ itemId, quantity: 1 }));
    const r = ok(lootCache(full, 'k', c));
    assert.equal(r.note, 'Your pack is full. The rest stays where it lies.');
    assert.equal(r.world.caches.length, 1);
    const empty = structuredClone(s);
    empty.character.inventory = [];
    const r2 = ok(lootCache(empty, 'k', c));
    assert.ok(carries(r2, 'hatchet') && carries(r2, 'glimmer_tooth'));
    assert.ok(r2.world.caches.length === 0 || r2.world.caches[0]!.items.length < 5);
    assert.equal(lootCache(s, 'nothing', c).ok, false);
  });

  it('a full pack leaves loot behind and says so', () => {
    let hit: GameState | null = null;
    for (let seed = 1; seed < 200 && !hit; seed++) {
      let s = fresh('soft_footed', seed);
      s.character.traits.push({ id: 'soft_footed', origin: 'selected', revealed: true, age: 0 });
      s.character.inventory = ['bell', 'flare', 'rope', 'crowbar', 'cracked_lamp', 'shed_scale'].map((itemId) => ({ itemId, quantity: 1 }));
      s = ok(startEncounter(s, 'den', MORNING, c, 'fight'));
      const done = ok(initiateEncounter(s, MORNING, c));
      if (done.note.includes('stayed behind')) hit = done;
    }
    assert.ok(hit, 'a won fight with a full pack should leave loot behind');
    assert.ok(!carries(hit!, 'nest_down'));
  });

  it('the initiator can change what happens if time runs out, until it resolves', () => {
    let s = ok(startEncounter(at0(), 'ledge', MORNING, c));
    assert.equal(s.encounters['fight:ledge']!.stance, 'withdraw_if_outmatched');
    s = ok(setStance(s, 'fight', MORNING, c));
    assert.equal(s.encounters['fight:ledge']!.stance, 'fight');
    assert.equal(setStance(s, 'withdraw_if_outmatched', 18 * HOUR, c).ok, false); // it has resolved by then: nothing left to change
  });

  it('knows whether a call for help is possible, for the interface', () => {
    const vermin = ok(startEncounter(at0(), 'den', MORNING, c)).encounters['fight:den']!;
    const stalker = ok(startEncounter(at0(), 'ledge', MORNING, c)).encounters['fight:ledge']!;
    assert.equal(Fight.canCallForHelp(vermin, c), false);
    assert.equal(Fight.canCallForHelp(stalker, c), true);
    const called = ok(callForHelp(ok(startEncounter(at0(), 'ledge', MORNING, c)), 'x', MORNING, c)).encounters['fight:ledge']!;
    assert.equal(Fight.canCallForHelp(called, c), false);
  });

  it('what happened is kept until the player has read it', () => {
    const s = ok(startEncounter(at0(), 'den', MORNING, c));
    assert.equal(s.pendingReport, null);
    const back = ok(settleEncounters(s, 2 * DAY, c));
    assert.equal(back.pendingReport, 'fight:den');
    assert.deepEqual(ok(deserializeGame(serializeGame(back), c) ? { ok: true, state: deserializeGame(serializeGame(back), c) } : { ok: false, state: back, error: '' }).pendingReport, 'fight:den');
    const read = ok(dismissReport(back));
    assert.equal(read.pendingReport, null);
    assert.equal(read.note, '');
    assert.equal(dismissReport(read).state, read);
  });

  it('survives saving and loading mid-fight and after it', () => {
    const mid = ok(startEncounter(fresh(), 'ledge', MORNING, c));
    assert.deepEqual(deserializeGame(serializeGame(mid), c), mid);
    const done = ok(settleEncounters(mid, 2 * DAY, c));
    assert.deepEqual(deserializeGame(serializeGame(done), c), done);
  });

  it('is still deterministic across a save and load', () => {
    const run = (s: GameState) => ok(settleEncounters(s, 2 * DAY, c)).encounters['fight:ledge']!.outcome;
    const s = ok(startEncounter(fresh(), 'ledge', MORNING, c, 'fight'));
    assert.deepEqual(run(s), run(deserializeGame(serializeGame(s), c)));
  });

  it('drops encounters whose content no longer exists, and the engagement with them', () => {
    const s = ok(startEncounter(fresh(), 'den', MORNING, c));
    const gone = structuredClone(c);
    delete gone.combats['gnawling_den'];
    const out = loadGame(serializeGame(s), gone);
    assert.equal(out.state.engagement, null);
    assert.deepEqual(out.state.encounters, {});
    assert.ok(out.report.dropped.some((d: string) => d.includes('gnawling_den')));
  });
});

describe('combat content', () => {
  it('is valid', () => assert.deepEqual(validateContent(c), []));

  it('rejects bad enemies, fights, rules and hostile sites', () => {
    const bad = structuredClone(c);
    bad.enemies['gnawling']!.tier = 3 as never;
    bad.enemies['gnawling']!.loot = [{ item: 'nothing', qty: 1, chance: 2 }];
    bad.enemies['ridge_stalker']!.behaviours = ['unknown'];
    bad.combats['gnawling_den']!.environment = ['sunny'];
    bad.combat.injury = 'nope';
    bad.combat.minWindowMs = bad.combat.maxWindowMs + 1;
    const text = validateContent(bad).join('\n');
    for (const m of [/invalid tier/, /unknown item "nothing"/, /invalid loot/, /unknown behaviour "unknown"/, /unknown environment "sunny"/, /not a condition/, /windows are not sensible/]) assert.match(text, m);
    const orphan = structuredClone(c);
    orphan.world.regions[0]!.hexes.flatMap((h) => h.location?.pois ?? []).find((p) => p.id === 'den')!.combatId = 'missing';
    assert.match(validateContent(orphan).join('\n'), /hostile without a valid combat/);
  });

  it('the shipped map has hostile sites you can actually reach, from vermin to deadly', () => {
    const tiers = new Set<number>();
    for (const r of baseContent.world.regions) {
      for (const h of r.hexes) {
        for (const p of h.location?.pois ?? []) {
          if (p.kind !== 'hostile') continue;
          const def = baseContent.combats[p.combatId!]!;
          for (const e of def.enemies) tiers.add(baseContent.enemies[e.enemy]!.tier);
        }
      }
    }
    assert.deepEqual([...tiers].sort(), [0, 1, 2]);
  });

  it('a hostile site on the shipped map can be approached, and left again', () => {
    let s = ok(moveTo(fresh(), { q: 1, r: -1 }, baseContent)); // Crystal Run
    const burrow = poiList(s, baseContent, MORNING).find((v) => v.poi.id === 'gnawling_burrow')!;
    assert.equal(burrow.open, true);
    s = ok(startEncounter(s, 'gnawling_burrow', MORNING, baseContent));
    assert.equal(s.engagement, 'fight:gnawling_burrow');
    s = ok(withdrawFromEncounter(s, MORNING, baseContent));
    assert.equal(s.engagement, null);
  });

  it('shows the player no numbers: enemy and ability text has no digits or stat words', () => {
    for (const e of Object.values(c.enemies)) assert.ok(!/\d|toughness|menace|tier/i.test(`${e.name} ${e.description}`));
    for (const a of Object.values(c.combat.abilities)) assert.ok(!/\d/.test(`${a.name} ${a.description}`));
  });

  it('keeps the combat code pure: no clock, no randomness of its own, no UI', () => {
    for (const f of ['resolve', 'encounter']) {
      const src = readFileSync(`src/systems/combat/${f}.ts`, 'utf8').replace(/\/\/.*$/gm, '');
      assert.ok(!/Date\.now|new Date|Math\.random|document|window|localStorage/.test(src), `${f}.ts is not pure`);
    }
  });

  it('is deterministic with a seeded generator', () => {
    const a = createRng(42);
    const b = createRng(42);
    assert.equal(a.next(), b.next());
  });
});
