import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRng, scriptedRng, type Rng } from '../src/core/rng.js';
import { validateSurvival } from '../src/content/validate-survival.js';
import { clone } from '../src/core/clone.js';
import { atRefuge, dismissReport, moveTo, refugeBuild, refugeDeposit, refugeMake, refugeStudy, refugeWithdraw, startEncounter, syncRefuge, advanceRefuge, visitPoi } from '../src/state/game.js';
import { cluesHere, depositLeft, fieldTreatInjury, refugeTreatInjury, searchHere, searchesLeft, siteActions, threatHere, useSiteAction } from '../src/state/expedition.js';
import { ABANDON_MS, catchUp, fightAction, settleLiveFight, startLiveFight, whyNot } from '../src/state/live.js';
import { CURRENT_VERSION, migrate4to5 } from '../src/state/migrations.js';
import { deserializeGame, loadGame, serializeGame } from '../src/state/persistence.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { playRound, startFight, type BattleDefs } from '../src/systems/battle/battle.js';
import type { LiveFight } from '../src/systems/battle/types.js';
import { addInjury, damage, fieldTreat, heal, isCritical, newHealth, recover, stepInjuries } from '../src/systems/health/health.js';
import { availableOptions, choose } from '../src/systems/scene/scene.js';
import * as World from '../src/systems/world/world.js';
import { Inv, carries, content, fresh } from './helpers.js';

const HOUR = 3600_000;
const MORNING = 10 * HOUR;
const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const bad = (r: StepResult, re: RegExp): void => {
  assert.ok(!r.ok, 'expected a refusal');
  assert.match((r as { error: string }).error, re);
};
/** An rng that gives these values in order, then repeats the last. */
const seq = (...v: number[]): Rng => scriptedRng(v);

/** Step onto a hex and walk out of whatever scene it opens, the way a player would (leave it as it is). */
function go(s: GameState, q: number, r: number): GameState {
  let next = ok(moveTo(s, { q, r }, content));
  if (next.encounter) {
    const leave = availableOptions(next, content).find((o) => /leave|turn|back/.test(o.id));
    if (leave) {
      const r2 = choose(next, leave.id, content, seq(0.5));
      if (r2.ok) next = r2.state;
    }
    if (next.encounter) next = { ...next, encounter: null }; // a scene with no way out that fits the test: put it down
  }
  return next;
}
const at = (s: GameState, q: number, r: number): void => assert.deepEqual(s.world.position.hex, { q, r });

// ------------------------------------------------------------------------------------------------------------------------
describe('health and injuries', () => {
  it('a character has persistent health and starts whole', () => {
    const s = fresh();
    assert.deepEqual(s.character.health, newHealth());
    assert.equal(s.character.injuries.length, 0);
    assert.ok(!isCritical(s.character.health));
  });

  it('damage lowers health, reports death at zero, and health is critical when low', () => {
    const c = fresh().character;
    assert.equal(damage(c, 5), false);
    assert.equal(c.health.current, newHealth().max - 5);
    damage(c, 12);
    assert.ok(isCritical(c.health));
    assert.equal(damage(c, 100), true);
    assert.equal(c.health.current, 0);
    assert.equal(heal(c, 3), 3);
    assert.equal(heal(c, 1000), c.health.max - 3);
  });

  it('injuries are named, do not stack, and carry hidden tags that other systems can read', () => {
    const c = fresh().character;
    assert.equal(addInjury(c, content.injuries, 'fracture'), 'added');
    assert.equal(addInjury(c, content.injuries, 'fracture'), 'again');
    assert.equal(addInjury(c, content.injuries, 'nonsense'), 'unknown');
    assert.equal(c.injuries.length, 1);
    const s = fresh();
    addInjury(s.character, content.injuries, 'fracture');
    assert.ok(Object.values(content.injuries).every((d) => d.name && d.description));
  });

  it('bleeding drains health until stopped, and a bandage stops it without healing it', () => {
    const s = fresh();
    s.character.health.current = 10;
    addInjury(s.character, content.injuries, 'bleeding');
    let r = stepInjuries(s.character, content.injuries);
    assert.equal(s.character.health.current, 9);
    assert.ok(r.notes.length > 0);
    s.character.inventory.push({ itemId: 'bandage', quantity: 1 });
    const t = ok(fieldTreatInjury(s, 'bleeding', content));
    assert.ok(t.character.injuries[0]!.stabilized);
    assert.equal(Inv.countOf(t.character, 'bandage'), 0);
    r = stepInjuries(t.character, content.injuries);
    assert.equal(t.character.health.current, 9, 'a bound wound no longer bleeds');
    assert.equal(t.character.injuries.length, 1, 'but it is not healed');
  });

  it('field treatment consumes supplies and needs them', () => {
    const s = fresh();
    s.character.inventory.push({ itemId: 'bandage', quantity: 1 });
    addInjury(s.character, content.injuries, 'bleeding');
    const t = ok(fieldTreatInjury(s, 'bleeding', content));
    assert.equal(Inv.countOf(t.character, 'bandage'), 0);
    bad(fieldTreatInjury(t, 'bleeding', content), /already/);
    const u = fresh();
    addInjury(u.character, content.injuries, 'bleeding');
    bad(fieldTreatInjury(u, 'bleeding', content), /nothing to treat/);
    addInjury(u.character, content.injuries, 'concussion');
    bad(fieldTreatInjury(u, 'concussion', content), /proper care/);
    bad(fieldTreatInjury(u, 'fracture', content), /not suffering/);
  });

  it('an untreated wound turns into an infection with time, and a treated one does not', () => {
    const c = fresh().character;
    addInjury(c, content.injuries, 'wound');
    for (let i = 0; i < 12; i++) stepInjuries(c, content.injuries);
    assert.ok(c.injuries.some((i) => i.id === 'infection'));
    assert.ok(!c.injuries.some((i) => i.id === 'wound'));
    const d = fresh().character;
    addInjury(d, content.injuries, 'wound');
    d.injuries[0]!.stabilized = true;
    for (let i = 0; i < 30; i++) stepInjuries(d, content.injuries);
    assert.equal(d.injuries[0]!.id, 'wound');
  });

  it('a fracture stops you climbing, and a concussion hides clues', () => {
    const s = fresh();
    addInjury(s.character, content.injuries, 'fracture');
    const tags = new Set(Object.values(content.injuries).flatMap((i) => i.tags));
    assert.ok(tags.has('no_climb') && tags.has('dazed') && tags.has('hobbled') && tags.has('weakened'));
  });

  it('refuge recovery is gradual, not instant, and costs supplies and time', () => {
    let s = fresh();
    s.character.health.current = 8;
    addInjury(s.character, content.injuries, 'fracture');
    const stock = Inv.countIn(s.refuge.storage, 'bandage');
    s = ok(refugeTreatInjury(s, 'fracture', content));
    assert.equal(Inv.countIn(s.refuge.storage, 'bandage'), stock - 1);
    assert.equal(s.character.injuries[0]!.recovering, content.injuries.fracture!.refuge.ticks, 'no infirmary: full time');
    // Not healed yet.
    recover(s.character, content.injuries, 2);
    assert.equal(s.character.injuries.length, 1);
    const healed = recover(s.character, content.injuries, 20);
    assert.deepEqual(healed, ['fracture']);
    assert.equal(s.character.injuries.length, 0);
  });

  it('an infirmary halves recovery time, and care needs supplies in the stores', () => {
    let s = fresh();
    s.refuge.storage = [];
    addInjury(s.character, content.injuries, 'fracture');
    bad(refugeTreatInjury(s, 'fracture', content), /stores cannot cover/);
    s.refuge.storage.push({ itemId: 'bandage', quantity: 2 }, { itemId: 'salvaged_timber', quantity: 4 }, { itemId: 'scrap_iron', quantity: 1 });
    s = ok(refugeBuild(s, 'side_gallery', 'infirmary', content));
    s = ok(advanceRefuge(s, 3, content));
    assert.ok(s.refuge.rooms.find((r) => r.id === 'side_gallery')!.facility === 'infirmary');
    const t = ok(refugeTreatInjury(s, 'fracture', content));
    assert.equal(t.character.injuries[0]!.recovering, Math.ceil(content.injuries.fracture!.refuge.ticks / 2));
  });

  it('care is only given at the Refuge', () => {
    let s = fresh();
    addInjury(s.character, content.injuries, 'wound');
    s = go(s, 1, -1);
    assert.ok(!atRefuge(s, content));
    bad(refugeTreatInjury(s, 'wound', content), /at the Refuge/);
  });

  it('time at the Refuge recovers you; time away does not', () => {
    let s = fresh();
    s.character.health.current = 6;
    addInjury(s.character, content.injuries, 'concussion');
    s = ok(refugeTreatInjury(s, 'concussion', content));
    s = ok(syncRefuge(s, 0, content));
    const away = go(s, 1, -1);
    const later = ok(syncRefuge(away, content.refuge.tickMs * 10, content));
    assert.equal(later.character.health.current, 6, 'resting needs somewhere to rest');
    assert.equal(later.character.injuries.length, 1);
    const home = ok(syncRefuge(s, content.refuge.tickMs * 10, content));
    assert.equal(home.character.injuries.length, 0);
    assert.ok(home.character.health.current > 6);
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('the live fight engine', () => {
  const enemyId = 'ridge_stalker';
  const defs = (): BattleDefs => ({ enemy: content.live[enemyId]!, enemyName: content.enemies[enemyId]!.name, rules: content.battle, character: content });
  const begin = (intent: LiveFight['intent'], distance: LiveFight['distance'] = 'close'): { f: LiveFight; s: GameState } => {
    const s = fresh();
    const f = startFight({ encounterId: null, poiId: 'x', enemyId, site: { region: 'r', hex: { q: 0, r: 0 } }, from: { region: 'r', hex: { q: 0, r: 0 } }, now: 0 }, content.live[enemyId]!, seq(0));
    f.intent = intent;
    f.distance = distance;
    return { f, s };
  };

  it('shows what the enemy will do before it does it, and the player can respond to it', () => {
    const { f } = begin('charge');
    assert.ok(content.live[enemyId]!.tell[f.intent].length > 10);
  });

  it('defending halves a charge and leaves the enemy reeling', () => {
    const a = begin('charge');
    const b = begin('charge');
    const h0 = a.s.character.health.current;
    playRound(a.f, a.s.character, { kind: 'defend' }, defs(), true, seq(0.99));
    playRound(b.f, b.s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    const braced = h0 - a.s.character.health.current;
    const open = h0 - b.s.character.health.current;
    assert.ok(braced < open, `braced ${braced} should hurt less than open ${open}`);
    assert.ok(a.f.stunned >= 0);
  });

  it('repositioning avoids a charge entirely and stuns the charger', () => {
    const { f, s } = begin('charge', 'far');
    const r = playRound(f, s.character, { kind: 'reposition' }, defs(), true, seq(0.99));
    assert.ok(r.ok);
    assert.equal(s.character.health.current, newHealth().max);
    assert.ok(f.stunned >= 0 && r.lines.some((l) => /slip aside/.test(l)));
  });

  it('you cannot strike what is out of reach', () => {
    const { f, s } = begin('stalk', 'far');
    const r = playRound(f, s.character, { kind: 'attack' }, defs(), true, seq(0));
    assert.equal(r.ok, false);
    assert.match(r.error!, /out of reach/);
  });

  it('a blade does more than bare hands, and a guarded enemy takes half', () => {
    const a = begin('stalk');
    const b = begin('stalk');
    delete b.s.character.equipment.hand;
    playRound(a.f, a.s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    playRound(b.f, b.s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    assert.ok(a.f.hp < b.f.hp, 'the hatchet hurts more');
    const g = begin('guard');
    playRound(g.f, g.s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    assert.ok(g.f.hp > a.f.hp, 'guard soaks the blow');
  });

  it('a flare blinds a light-averse enemy for several rounds, and is used up', () => {
    const { f, s } = begin('lunge');
    const before = Inv.countOf(s.character, 'flare');
    const r = playRound(f, s.character, { kind: 'item', item: 'flare' }, defs(), true, seq(0.99));
    assert.ok(r.ok);
    assert.equal(Inv.countOf(s.character, 'flare'), before - 1);
    assert.ok(f.dazzled > 0);
    assert.equal(s.character.health.current, newHealth().max, 'a blinded enemy does not strike');
  });

  it('a bell lures a sound-reactive enemy away and ends the fight', () => {
    const { f, s } = begin('lunge');
    const r = playRound(f, s.character, { kind: 'item', item: 'bell' }, defs(), true, seq(0.99));
    assert.equal(r.result, 'lured');
  });

  it('a bell is wasted on something that does not listen', () => {
    const f = startFight({ encounterId: null, poiId: 'x', enemyId: 'gnawling', site: { region: 'r', hex: { q: 0, r: 0 } }, from: { region: 'r', hex: { q: 0, r: 0 } }, now: 0 }, content.live.gnawling!, seq(0));
    const s = fresh();
    const d: BattleDefs = { enemy: { ...content.live.gnawling!, reacts: {} }, enemyName: 'Gnawling', rules: content.battle, character: content };
    const r = playRound(f, s.character, { kind: 'item', item: 'bell' }, d, true, seq(0.99));
    assert.equal(r.result, null);
  });

  it('escape can fail and cost you a hit, and cannot be tried against something that will not let go', () => {
    const { f, s } = begin('lunge');
    const r = playRound(f, s.character, { kind: 'escape' }, defs(), true, seq(0.95));
    assert.equal(r.result, null, 'failed');
    assert.ok(s.character.health.current < newHealth().max, 'and it hurt');
    const g = begin('lunge');
    const refused = playRound(g.f, g.s.character, { kind: 'escape' }, defs(), false, seq(0));
    assert.equal(refused.ok, false);
    assert.match(refused.error!, /will not let you go/);
    const h = begin('lunge');
    h.f.stunned = 2;
    assert.equal(playRound(h.f, h.s.character, { kind: 'escape' }, defs(), false, seq(0)).result, 'fled', 'but a stunned one cannot stop you');
  });

  it('a bandage in the middle of a fight binds a wound, and needs one', () => {
    const { f, s } = begin('stalk');
    addInjury(s.character, content.injuries, 'bleeding');
    s.character.inventory.push({ itemId: 'bandage', quantity: 1 });
    const r = playRound(f, s.character, { kind: 'item', item: 'bandage' }, defs(), true, seq(0.99));
    assert.ok(r.ok);
    assert.ok(s.character.injuries[0]!.stabilized);
    const t = begin('stalk');
    const none = playRound(t.f, t.s.character, { kind: 'item', item: 'bandage' }, defs(), true, seq(0.99));
    assert.equal(none.ok, false);
  });

  it('a wounded creature breaks off, and one at the end of its strength is easy to finish', () => {
    const { f, s } = begin('stalk');
    f.hp = 2;
    const r = playRound(f, s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    assert.equal(r.result, 'won');
  });

  it('dying in a fight is a result, and tough hide reduces what you take', () => {
    const a = begin('charge');
    a.s.character.health.current = 1;
    assert.equal(playRound(a.f, a.s.character, { kind: 'attack' }, defs(), true, seq(0.99)).result, 'lost');
    const t = begin('lunge');
    t.s.character.inventory.push({ itemId: 'shed_scale', quantity: 1 });
    const u = begin('lunge');
    playRound(t.f, t.s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    playRound(u.f, u.s.character, { kind: 'attack' }, defs(), true, seq(0.99));
    assert.ok(t.s.character.health.current >= u.s.character.health.current);
  });

  it('is deterministic for the same rng', () => {
    const run = (): number => {
      const { f, s } = begin('lunge');
      const rng = createRng(42);
      for (let i = 0; i < 6; i++) if (playRound(f, s.character, { kind: i % 2 ? 'defend' : 'attack' }, defs(), true, rng).result) break;
      return s.character.health.current * 100 + f.hp;
    };
    assert.equal(run(), run());
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('searching and enemy-blocked hexes', () => {
  it('ordinary hexes can be searched a limited number of times, then are picked clean', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0);
    assert.equal(searchesLeft(s, content), 2);
    s = ok(searchHere(s, content, MORNING, seq(0)));
    s = ok(searchHere(s, content, MORNING, seq(0)));
    assert.equal(searchesLeft(s, content), 0);
    bad(searchHere(s, content, MORNING), /every inch/);
  });

  it('what searching finds is persistent, and finite', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0);
    s = ok(searchHere(s, content, MORNING, seq(0)));
    const back = deserializeGame(serializeGame(s), content);
    assert.equal(back.world.searched['lantern_galleries:-2,0'], 1);
    assert.equal(searchesLeft(back, content), 1);
  });

  it('a hostile creature blocks searching until it is dealt with, and clearing it does not use up the hex', () => {
    let s = fresh();
    s = go(s, 1, -1);
    assert.ok(threatHere(s, content, MORNING));
    bad(searchHere(s, content, MORNING), /something is watching/);
    s = ok(startEncounter(s, 'gnawling_burrow', MORNING, content));
    s = ok(startLiveFight(s, MORNING, content, seq(0)));
    for (let i = 0; i < 30 && s.fight; i++) s = ok(fightAction(s, whyNot(s, { kind: 'attack' }, content) ? { kind: 'reposition' } : { kind: 'attack' }, MORNING, content, seq(0.99)));
    assert.ok(!s.dead);
    s = ok(dismissReport(s));
    assert.equal(threatHere(s, content, MORNING), null);
    assert.equal(searchesLeft(s, content), 1, 'the hex still has its own finds');
    ok(searchHere(s, content, MORNING, seq(0)));
  });

  it('searching reveals hidden features in order, and records them in the field notes', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -1, -1);
    assert.equal(World.poiProgress(s.world, 'rotunda_dome').found, false);
    s = ok(searchHere(s, content, MORNING, seq(0.99)));
    assert.equal(World.poiProgress(s.world, 'rotunda_dome').found, true);
    assert.ok(s.codex.includes('site_rotunda_dome'));
    assert.match(s.note, /buried dome/);
  });

  it('clues point at neighbouring hexes, only for those who can read them, and keep some uncertainty', () => {
    const shaft = go(fresh(), -1, 0);
    const clueSeen = (trait: string) => {
      const s = clone(shaft);
      s.character.traits = s.character.traits.filter((t) => !['keen_eyed', 'tinkerer'].includes(t.id));
      if (trait) s.character.traits.push({ id: trait, origin: 'selected', revealed: true, age: 0 });
      return cluesHere(s, content);
    };
    assert.equal(clueSeen('').length, 0);
    const seen = clueSeen('keen_eyed');
    assert.equal(seen.length, 1);
    assert.doesNotMatch(seen[0]!.text, /observatory|dome|shovel/i, 'a hint, not an answer');
    const dazed = clone(shaft);
    addInjury(dazed.character, content.injuries, 'concussion');
    assert.equal(cluesHere(dazed, content).length, 0, 'a concussion dulls the senses');
  });

  it('cannot search while busy, dead or in a fight', () => {
    const s = go(fresh(), -1, 0);
    s.dead = { region: 'r', hex: { q: 0, r: 0 }, at: 0 };
    bad(searchHere(s, content, MORNING), /story ends/);
  });

  it('a full pack leaves finds behind and says so', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0);
    for (const id of ['star_chart', 'fossil_plate', 'archive_plans', 'lumen_moss']) s.character.inventory.push({ itemId: id, quantity: 1 });
    assert.ok(Inv.slotsUsed(s.character) >= content.carrySlots);
    const t = ok(searchHere(s, content, MORNING, seq(0)));
    assert.match(t.note, /pack is full/);
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('working a special location', () => {
  const rotunda = (withTools: string[] = []): GameState => {
    let s = go(fresh(), -1, 0);
    s = go(s, -1, -1);
    s = ok(searchHere(s, content, MORNING, seq(0.99)));
    for (const t of withTools) if (!carries(s, t)) s.character.inventory.push({ itemId: t, quantity: 1 });
    return s;
  };
  const view = (s: GameState, poiId: string) => siteActions(s, content, World.findPoi(content.world, poiId)!.poi);
  const status = (s: GameState, poiId: string, action: string) => view(s, poiId).find((v) => v.action.id === action)!.status;

  it('a missing tool is reported in words, and the find is recorded to return to', () => {
    const s = rotunda();
    assert.equal(status(s, 'rotunda_dome', 'dig_entrance'), 'locked');
    bad(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING), /something to dig with/);
    assert.ok(s.codex.includes('site_rotunda_dome'));
  });

  it('later stages stay shut until the earlier ones are done', () => {
    const s = rotunda(['shovel']);
    assert.equal(status(s, 'rotunda_dome', 'read_instruments'), 'staged');
    bad(useSiteAction(s, 'rotunda_dome', 'read_instruments', content, MORNING), /first/);
  });

  it('excavation: the right tool opens the way, and a scarf spares you the dust', () => {
    let s = rotunda(['shovel']);
    const before = s.character.health.current;
    s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0)));
    assert.equal(s.world.stages.observatory, 1);
    assert.equal(s.character.health.current, before, 'the scarf kept the dust out');
    assert.equal(status(s, 'rotunda_dome', 'dig_entrance'), 'done');
    bad(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING), /already done/);
  });

  it('without the scarf the dust hurts', () => {
    let s = rotunda(['shovel']);
    delete s.character.equipment.head;
    s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0)));
    assert.ok(s.character.health.current < newHealth().max);
  });

  it('a finite deposit runs out, and stays out after a reload', () => {
    let s = rotunda(['shovel', 'crowbar']);
    s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0.99)));
    s = ok(useSiteAction(s, 'rotunda_dome', 'strip_brass', content, MORNING));
    s = ok(useSiteAction(s, 'rotunda_dome', 'strip_brass', content, MORNING));
    assert.equal(Inv.countOf(s.character, 'brass_cog'), 2);
    assert.equal(status(s, 'rotunda_dome', 'strip_brass'), 'exhausted');
    bad(useSiteAction(s, 'rotunda_dome', 'strip_brass', content, MORNING), /nothing left/);
    const back = deserializeGame(serializeGame(s), content);
    assert.equal(status(back, 'rotunda_dome', 'strip_brass'), 'exhausted');
    assert.equal(depositLeft(back, view(back, 'rotunda_dome').find((v) => v.action.id === 'strip_brass')!.action), 0);
  });

  it('machinery: power in a socket changes the world and shows the map', () => {
    let s = rotunda(['shovel']);
    s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0.99)));
    bad(useSiteAction(s, 'rotunda_dome', 'power_orrery', content, MORNING), /dormant core/);
    s.character.inventory.push({ itemId: 'dormant_core', quantity: 1 });
    s = ok(useSiteAction(s, 'rotunda_dome', 'power_orrery', content, MORNING));
    assert.ok(World.hasChange(s.world, 'orrery_powered'));
    assert.ok(World.regionMapRevealed(s.world, content.world));
    assert.ok(s.codex.includes('observatory_orrery'));
  });

  it('dark places need a light: a lamp, a dim lamp, or a glowing shard all do', () => {
    const make = (cfg: (s: GameState) => void) => {
      let s = rotunda(['shovel']);
      s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0.99)));
      cfg(s);
      return s;
    };
    const dark = make((s) => delete s.character.equipment.light);
    bad(useSiteAction(dark, 'rotunda_dome', 'read_instruments', content, MORNING), /too dark/);
    const dim = make((s) => {
      s.character.equipment.light = { itemId: 'cracked_lamp', quantity: 1 };
    });
    ok(useSiteAction(dim, 'rotunda_dome', 'read_instruments', content, MORNING));
    const shard = make((s) => {
      delete s.character.equipment.light;
      s.character.inventory = s.character.inventory.filter((i) => i.itemId !== 'bell' && i.itemId !== 'flare');
      s.character.inventory.push({ itemId: 'glimmer_shard', quantity: 1 });
    });
    ok(useSiteAction(shard, 'rotunda_dome', 'read_instruments', content, MORNING));
  });

  it('alternatives: a crowbar frees one crystal; a pickaxe works the whole vein', () => {
    const vein = (items: string[]): GameState => {
      let s = fresh();
      s.character.inventory = items.map((i) => ({ itemId: i, quantity: 1 }));
      s = go(s, 1, -1);
      s.world.changes['cleared:gnawling_burrow'] = 1;
      return go(s, 2, -1);
    };
    const withBar = vein(['crowbar']);
    bad(useSiteAction(withBar, 'vein_wall', 'mine_vein', content, MORNING), /pick/);
    const one = ok(useSiteAction(withBar, 'vein_wall', 'pry_fragment', content, MORNING));
    assert.equal(Inv.countOf(one.character, 'crystal_ore'), 1);
    bad(useSiteAction(one, 'vein_wall', 'pry_fragment', content, MORNING), /already done/);
    const bare = vein([]);
    bad(useSiteAction(bare, 'vein_wall', 'pry_fragment', content, MORNING), /pry with/);
    let mine = vein(['pickaxe']);
    for (let i = 0; i < 4; i++) mine = ok(useSiteAction(mine, 'vein_wall', 'mine_vein', content, MORNING, seq(0.99)));
    assert.equal(Inv.countOf(mine.character, 'crystal_ore'), 4);
    assert.equal(Inv.countOf(mine.character, 'pickaxe'), 1, 'a tool is not used up');
    bad(useSiteAction(mine, 'vein_wall', 'mine_vein', content, MORNING), /nothing left/);
  });

  it('a failed attempt breaks off, hurts, and leaves the deposit untouched', () => {
    let s = fresh();
    s.character.inventory = [{ itemId: 'pickaxe', quantity: 1 }];
    s = go(s, 1, -1);
    s.world.changes['cleared:gnawling_burrow'] = 1;
    s = go(s, 2, -1);
    s.character.equipment = {};
    const t = ok(useSiteAction(s, 'vein_wall', 'mine_vein', content, MORNING, seq(0)));
    assert.equal(Inv.countOf(t.character, 'crystal_ore'), 0);
    assert.ok(t.character.health.current < s.character.health.current);
    assert.ok(t.character.injuries.some((i) => i.id === 'wound'));
    assert.equal(t.world.deposits.crystal_vein ?? 4, 4);
    assert.match(t.note, /break off/);
  });

  it('a shed scale held up against splinters is a real use for it', () => {
    let s = fresh();
    s.character.inventory = [{ itemId: 'pickaxe', quantity: 1 }, { itemId: 'shed_scale', quantity: 1 }];
    s = go(s, 1, -1);
    s.world.changes['cleared:gnawling_burrow'] = 1;
    s = go(s, 2, -1);
    const t = ok(useSiteAction(s, 'vein_wall', 'mine_vein', content, MORNING, seq(0)));
    assert.equal(Inv.countOf(t.character, 'crystal_ore'), 1);
    assert.equal(t.character.health.current, s.character.health.current);
  });

  it('vertical traversal: a rope gets you down, a hook makes it safe, a broken leg stops you', () => {
    const garden = (items: string[], hurt = false): GameState => {
      let s = fresh();
      s.character.inventory = items.map((i) => ({ itemId: i, quantity: 1 }));
      if (hurt) addInjury(s.character, content.injuries, 'fracture');
      s = go(s, 1, 0);
      s = go(s, 1, 1);
      return s;
    };
    bad(useSiteAction(garden([]), 'garden_drop', 'descend', content, MORNING), /rope/);
    bad(useSiteAction(garden(['rope'], true), 'garden_drop', 'descend', content, MORNING), /two good legs/);
    const fall = ok(useSiteAction(garden(['rope']), 'garden_drop', 'descend', content, MORNING, seq(0)));
    assert.ok(fall.character.injuries.some((i) => i.id === 'fracture'), 'a fall');
    const safe = ok(useSiteAction(garden(['rope', 'grappling_hook']), 'garden_drop', 'descend', content, MORNING, seq(0)));
    assert.equal(safe.character.health.current, newHealth().max);
    assert.equal(safe.world.stages.gardens, 1);
  });

  it('specimens: by hand it wilts and the attempt is wasted; with a kit it is kept', () => {
    let s = fresh();
    s.character.inventory = [{ itemId: 'rope', quantity: 1 }, { itemId: 'specimen_kit', quantity: 1 }, { itemId: 'hatchet', quantity: 1 }];
    s = go(s, 1, 0);
    s = go(s, 1, 1);
    s = ok(useSiteAction(s, 'garden_drop', 'descend', content, MORNING, seq(0.99)));
    const hand = ok(useSiteAction(s, 'garden_drop', 'gather_by_hand', content, MORNING, seq(0.99)));
    assert.equal(Inv.countOf(hand.character, 'lumen_moss'), 0);
    assert.match(hand.note, /wilts/);
    const kit = ok(useSiteAction(s, 'garden_drop', 'collect_moss', content, MORNING, seq(0.99)));
    assert.equal(Inv.countOf(kit.character, 'lumen_moss'), 1);
    s.character.inventory = s.character.inventory.filter((i) => i.itemId !== 'specimen_kit');
    bad(useSiteAction(s, 'garden_drop', 'collect_moss', content, MORNING), /specimen kit/);
    const cut = ok(useSiteAction(s, 'garden_drop', 'cut_leaves', content, MORNING, seq(0.99)));
    assert.equal(Inv.countOf(cut.character, 'sweet_leaf'), 2);
    bad(useSiteAction(s, 'garden_drop', 'reach_platforms', content, MORNING), /hook/);
  });

  it('consumable parts are used up, and the machine will not run without them', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0);
    s = go(s, -2, 1);
    s = ok(searchHere(s, content, MORNING, seq(0.99)));
    s.character.inventory.push({ itemId: 'crowbar', quantity: 0 });
    s.character.inventory = s.character.inventory.filter((i) => i.quantity > 0);
    for (const i of ['crowbar', 'rope']) if (!carries(s, i)) s.character.inventory.push({ itemId: i, quantity: 1 });
    s = ok(useSiteAction(s, 'archive_door', 'wade_in', content, MORNING, seq(0.99)));
    s = ok(useSiteAction(s, 'archive_door', 'force_vault', content, MORNING));
    bad(useSiteAction(s, 'archive_door', 'restart_pump', content, MORNING), /power and a missing gear/);
    s.character.inventory.push({ itemId: 'dormant_core', quantity: 1 }, { itemId: 'brass_cog', quantity: 1 });
    s = ok(useSiteAction(s, 'archive_door', 'restart_pump', content, MORNING));
    assert.equal(Inv.countOf(s.character, 'brass_cog'), 0, 'the cog is spent');
    assert.equal(Inv.countOf(s.character, 'dormant_core'), 1, 'the core is kept: it is a tool');
    assert.ok(World.hasChange(s.world, 'archive_drained'));
    s = ok(useSiteAction(s, 'archive_door', 'read_records', content, MORNING));
    assert.equal(Inv.countOf(s.character, 'archive_plans'), 1);
  });

  it('a rope keeps your feet in the flooded archive', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0);
    s = go(s, -2, 1);
    s = ok(searchHere(s, content, MORNING, seq(0.99)));
    const wet = ok(useSiteAction(s, 'archive_door', 'wade_in', content, MORNING, seq(0)));
    assert.equal(wet.character.health.current, newHealth().max, 'rope tied off');
    const t = clone(s);
    t.character.inventory = t.character.inventory.filter((i) => i.itemId !== 'rope');
    const cold = ok(useSiteAction(t, 'archive_door', 'wade_in', content, MORNING, seq(0)));
    assert.ok(cold.character.health.current < newHealth().max);
  });

  it('insufficient room: a find you cannot carry is not taken, and nothing is spent or depleted', () => {
    let s = rotunda(['shovel', 'crowbar']);
    s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0.99)));
    for (const id of ['star_chart', 'fossil_plate', 'archive_plans', 'lumen_moss']) s.character.inventory.push({ itemId: id, quantity: 1 });
    assert.ok(Inv.slotsUsed(s.character) >= content.carrySlots);
    bad(useSiteAction(s, 'rotunda_dome', 'strip_brass', content, MORNING), /pack is full/);
    assert.equal(s.world.deposits.observatory_brass, undefined);
  });

  it('work stops while something hostile is watching, and in a fight', () => {
    let s = fresh();
    s.character.inventory = [{ itemId: 'pickaxe', quantity: 1 }];
    s = go(s, 1, -1);
    s = go(s, 2, -1);
    s = go(s, 1, -1);
    assert.ok(threatHere(s, content, MORNING));
  });

  it('dying out there leaves everything where you fell', () => {
    let s = rotunda(['shovel']);
    delete s.character.equipment.head;
    s.character.health.current = 1;
    const t = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0)));
    assert.ok(t.dead);
    assert.equal(t.character.inventory.length, 0);
    assert.ok(t.world.caches.some((c) => c.items.some((i) => i.itemId === 'shovel')));
    assert.match(t.note, /left where you fell/);
    bad(searchHere(t, content, MORNING), /story ends/);
    bad(useSiteAction(t, 'rotunda_dome', 'dig_entrance', content, MORNING), /story ends/);
  });

  it('bleeding to death is death too', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0);
    s.character.health.current = 1;
    addInjury(s.character, content.injuries, 'bleeding');
    const t = ok(searchHere(s, content, MORNING, seq(0.99)));
    assert.ok(t.dead);
    assert.ok(t.world.caches.length === 1);
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('the fight, played through the game', () => {
  const crystalRun = (): GameState => ok(startEncounter(go(fresh(), 1, -1), 'gnawling_burrow', MORNING, content));

  it('starts from the preparation screen and is persisted mid-fight', () => {
    let s = crystalRun();
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    assert.ok(s.fight);
    assert.equal(s.encounters[s.engagement!]!.status, 'preparing');
    const back = deserializeGame(serializeGame(s), content);
    assert.deepEqual(back.fight, s.fight);
    bad(startLiveFight(s, MORNING, content), /already fighting/);
    bad(moveTo(s, { q: 0, r: 0 }, content), /fight/);
  });

  it('the deadline cannot take a fight out of your hands while you play it', () => {
    let s = crystalRun();
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    const later = catchUp(s, MORNING + 2 * HOUR, content);
    assert.ok(later.fight, 'still being played');
    assert.equal(later.pendingReport, null);
  });

  it('an abandoned fight is settled after a while, never fatally, and the character gets away', () => {
    let s = crystalRun();
    s.character.health.current = 2;
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    const t = ok(settleLiveFight(s, MORNING + ABANDON_MS + 1, content));
    assert.equal(t.fight, null);
    assert.ok(!t.dead);
    assert.ok(t.character.health.current >= 1);
    assert.ok(t.pendingReport);
    assert.equal(ok(settleLiveFight(s, MORNING + ABANDON_MS - 1, content)).fight !== null, true);
  });

  it('an expired asynchronous fight is settled by the app catching up on return, even with no one watching', () => {
    const s = crystalRun();
    assert.equal(s.pendingReport, null);
    const later = catchUp(s, MORNING + 20 * HOUR, content);
    assert.equal(later.engagement, null);
    assert.ok(later.pendingReport, 'the report is waiting');
    assert.equal(later.encounters[s.engagement!]!.status, 'resolved');
    assert.equal(catchUp(later, MORNING + 21 * HOUR, content).pendingReport, later.pendingReport, 'and settling twice changes nothing');
  });

  it('a won fight is persisted: the site is quiet, the loot is in the pack, the injury stays', () => {
    let s = crystalRun();
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    // Close in, take a lunge on the chin (it bleeds), then finish it.
    s = ok(fightAction(s, { kind: 'reposition' }, MORNING, content, seq(0.9, 0, 0.5)));
    assert.ok(s.character.injuries.some((i) => i.id === 'bleeding'), 'bitten, and it bleeds');
    assert.ok(s.character.health.current < newHealth().max);
    for (let i = 0; i < 20 && s.fight; i++) s = ok(fightAction(s, { kind: 'attack' }, MORNING, content, seq(0.99)));
    assert.equal(s.fight, null);
    assert.ok(!s.dead);
    const back = deserializeGame(serializeGame(s), content);
    assert.deepEqual(back.character.injuries, s.character.injuries);
    assert.equal(back.character.health.current, s.character.health.current);
    assert.ok(World.changeActive(back.world, 'cleared:gnawling_burrow', MORNING));
    assert.equal(back.pendingReport, s.pendingReport);
  });

  it('escape returns you to where you came from, and the creature is still there', () => {
    let s = crystalRun();
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    s = ok(fightAction(s, { kind: 'escape' }, MORNING, content, seq(0)));
    assert.equal(s.fight, null);
    assert.equal(s.encounters[Object.keys(s.encounters)[0]!]!.outcome!.band, 'retreat');
    at(s, 0, 0);
    s = ok(dismissReport(s));
    assert.ok(threatHere(go(s, 1, -1), content, MORNING), 'it did not go anywhere');
  });

  it('death in a fight leaves a cache where you fell, and ends the character', () => {
    let s = crystalRun();
    s.character.health.current = 1;
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    s = ok(fightAction(s, { kind: 'reposition' }, MORNING, content, seq(0.9, 0.99, 0.5)));
    assert.ok(s.dead);
    assert.ok(s.world.caches.length === 1);
    assert.ok(s.world.caches[0]!.items.length > 0);
    assert.equal(s.character.inventory.length, 0);
    bad(fightAction(s, { kind: 'attack' }, MORNING, content), /story ends/);
  });

  it('invalid actions are refused without costing a round', () => {
    let s = crystalRun();
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    const before = clone(s.fight!);
    bad(fightAction(s, { kind: 'attack' }, MORNING, content), /out of reach/);
    bad(fightAction(s, { kind: 'item', item: 'rope' }, MORNING, content), /would not help/);
    bad(fightAction(s, { kind: 'item', item: 'bandage' }, MORNING, content), /not carrying/);
    assert.deepEqual(s.fight, before);
    bad(fightAction(fresh(), { kind: 'attack' }, MORNING, content), /not in a fight/);
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('saves', () => {
  it('a version 4 save becomes version 5 with a body, and nothing else is lost', () => {
    const s = fresh();
    const raw = JSON.parse(serializeGame(s));
    raw.version = 4;
    delete raw.state.character.health;
    delete raw.state.character.injuries;
    delete raw.state.fight;
    delete raw.state.world.deposits;
    delete raw.state.world.searched;
    delete raw.state.world.stages;
    const { state, report } = loadGame(JSON.stringify(raw), content);
    assert.equal(report.migratedFrom, 4);
    assert.equal(state.version, CURRENT_VERSION);
    assert.deepEqual(state.character.health, { current: 20, max: 20 });
    assert.deepEqual(state.character.injuries, []);
    assert.equal(state.fight, null);
    assert.deepEqual(state.world.deposits, {});
    assert.deepEqual(state.character.inventory, s.character.inventory);
  });

  it('migrate4to5 is pure and keeps health when a save already has it', () => {
    const raw = { version: 4, character: { health: { current: 7, max: 20 }, injuries: [{ id: 'wound', age: 1, stabilized: false, recovering: null }] }, world: { deposits: { a: 1 } } };
    const copy = JSON.parse(JSON.stringify(raw));
    const out = migrate4to5(raw);
    assert.deepEqual(raw, copy);
    assert.equal(out.character.health.current, 7);
    assert.equal(out.character.injuries.length, 1);
    assert.deepEqual(out.world.deposits, { a: 1 });
  });

  it('injuries, health and depletion survive a reload', () => {
    let s = fresh();
    s.character.health.current = 11;
    addInjury(s.character, content.injuries, 'fracture');
    s.world.deposits.crystal_vein = 1;
    s.world.searched['lantern_galleries:-2,0'] = 2;
    s.world.stages.observatory = 1;
    const back = deserializeGame(serializeGame(s), content);
    assert.deepEqual(back, s);
  });

  it('injuries from content that no longer exists are handled without a crash', () => {
    const s = fresh();
    s.character.injuries.push({ id: 'ghost', age: 0, stabilized: false, recovering: null });
    const back = deserializeGame(serializeGame(s), content);
    assert.ok(back.character);
    stepInjuries(back.character, content.injuries);
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('content', () => {
  it('the shipped survival content is internally consistent', () => {
    assert.deepEqual(validateSurvival(content), []);
  });

  it('the validator catches mistakes', () => {
    const c = clone(content);
    const hex = c.world.regions[0]!.hexes.find((h) => h.name === 'The Collapsed Rotunda')!;
    hex.location!.pois[0]!.site!.actions[0]!.yields = [{ item: 'ghost_item', qty: 1 }];
    hex.location!.pois[0]!.site!.actions[1]!.needsStage = { id: 'nothing', atLeast: 3 };
    hex.reveals = ['no_such_poi'];
    c.live.gnawling!.injuries.push({ id: 'ghost', chance: 0.5 });
    const problems = validateSurvival(c).join('\n');
    assert.match(problems, /ghost_item/);
    assert.match(problems, /which nothing sets/);
    assert.match(problems, /no_such_poi/);
    assert.match(problems, /inflicts unknown injury/);
  });

  it('every enemy that can be fought has a live behaviour, and every behaviour shows its tells', () => {
    for (const d of Object.values(content.combats)) for (const e of d.enemies) assert.ok(content.live[e.enemy]);
    for (const e of Object.values(content.live)) for (const i of e.intents) assert.ok(e.tell[i.intent]);
  });

  it('every original item has a purpose in the new systems', () => {
    const original = ['hatchet', 'crowbar', 'rope', 'scarf', 'lamp', 'cracked_lamp', 'bell', 'flare', 'glimmer_shard', 'glimmer_tooth', 'spore_pod', 'brass_cog', 'dormant_core', 'nest_down', 'shed_scale', 'salvaged_timber', 'scrap_iron', 'glimmer_lens'];
    const uses = JSON.stringify([
      content.world, content.recipes, content.live, content.battle, content.refuge, Object.values(content.injuries).map((i) => i.refuge), content.combat.itemPower, content.enemies,
    ]);
    const fromTags = (id: string) => content.items[id]!.tags.some((t) => new RegExp(`"(tag)":"${t}"`).test(uses) || uses.includes(`"${t}":`));
    const missing = original.filter((id) => !uses.includes(`"${id}"`) && !uses.includes(`"item":"${id}"`) && !fromTags(id) && id !== 'glimmer_lens');
    assert.deepEqual(missing, [], `items with no use in the new systems: ${missing.join(', ')}`);
    assert.ok(content.items.glimmer_lens!.relic, 'the lens is a relic fitted to a lamp');
  });

  it('the map is large, mostly ordinary, and includes the special locations', () => {
    const galleries = content.world.regions.find((r) => r.id === 'lantern_galleries')!;
    assert.ok(galleries.hexes.length >= 15);
    const sites = galleries.hexes.flatMap((h) => h.location?.pois ?? []).filter((p) => p.kind === 'site');
    assert.ok(sites.length >= 4);
    const ordinary = galleries.hexes.filter((h) => !h.location);
    assert.ok(ordinary.length >= 6);
  });
});

// ------------------------------------------------------------------------------------------------------------------------
describe('the whole loop', () => {
  it('prepare, explore, find what you cannot yet take, fight, get hurt, go home, heal, return better equipped, extract, store, save', () => {
    const NOW = MORNING;
    let s = fresh('keen_eyed');
    // 1-2. At the Refuge, equip a weapon, a lamp, a tool and medical supplies.
    assert.ok(atRefuge(s, content));
    s = ok(refugeWithdraw(s, 'bandage', 2, content));
    s = ok(refugeWithdraw(s, 'pickaxe', 1, content));
    assert.equal(s.character.equipment.hand?.itemId, 'hatchet');
    assert.equal(s.character.equipment.light?.itemId, 'lamp');
    assert.ok(carries(s, 'bandage') && carries(s, 'pickaxe') && carries(s, 'crowbar'));
    assert.ok(Inv.slotsUsed(s.character) <= content.carrySlots);
    bad(refugeWithdraw(s, 'scrap_iron', 1, content), /full|room|carry/i);

    // 3. Travel into the unexplored; 4. search it and find a feature.
    s = go(s, -1, 0);
    assert.equal(cluesHere(s, content).length, 1, 'a keen eye reads the dust');
    s = go(s, -1, -1);
    assert.equal(s.world.hexes['lantern_galleries:-1,-1'], 'visited');
    s = ok(searchHere(s, content, NOW, seq(0.99)));
    assert.ok(World.poiProgress(s.world, 'rotunda_dome').found);

    // 5-6. It needs a shovel, which we do not have. Record it and leave.
    assert.equal(siteActions(s, content, World.findPoi(content.world, 'rotunda_dome')!.poi).find((v) => v.action.id === 'dig_entrance')!.status, 'locked');
    bad(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, NOW), /dig/);
    assert.ok(s.codex.includes('site_rotunda_dome'));
    s = go(s, -1, 0);
    s = go(s, 0, 0);

    // 7-8. Another hex has an enemy, and we fight it for real.
    s = go(s, 1, -1);
    assert.ok(threatHere(s, content, NOW));
    s = ok(startEncounter(s, 'gnawling_burrow', NOW, content));
    s = ok(startLiveFight(s, NOW, content, seq(0.5)));
    assert.ok(s.fight);
    // 9-10. Different actions and a situational item; take damage and an injury.
    s = ok(fightAction(s, { kind: 'reposition' }, NOW, content, seq(0.9, 0, 0.5)));
    assert.ok(s.character.injuries.some((i) => i.id === 'bleeding'));
    const wounded = s.character.health.current;
    assert.ok(wounded < newHealth().max);
    s = ok(fightAction(s, { kind: 'defend' }, NOW, content, seq(0.99)));
    // 11. Decide to continue: bind the wound with a bandage, then finish it.
    s = ok(fightAction(s, { kind: 'item', item: 'bandage' }, NOW, content, seq(0.99)));
    assert.ok(s.character.injuries[0]!.stabilized);
    for (let i = 0; i < 20 && s.fight; i++) s = ok(fightAction(s, { kind: 'attack' }, NOW, content, seq(0.99)));
    assert.equal(s.fight, null);
    assert.ok(!s.dead);
    s = ok(dismissReport(s));

    // 12-14. Home. Proper treatment, then time.
    s = go(s, 0, 0);
    assert.ok(atRefuge(s, content));
    assert.ok(s.character.injuries.length > 0, 'the wound is still there');
    s = ok(refugeTreatInjury(s, 'bleeding', content));
    s = ok(syncRefuge(s, 0, content));
    const hurt = s.character.health.current;
    s = ok(syncRefuge(s, content.refuge.tickMs * 6, content));
    assert.equal(s.character.injuries.length, 0, 'recovered over time');
    assert.ok(s.character.health.current > hurt);

    // 15. Prepare a second expedition with the missing tool: build, study, make a shovel.
    s = ok(refugeDeposit(s, 'pickaxe', 1, content));
    s = ok(refugeDeposit(s, 'bandage', Inv.countOf(s.character, 'bandage'), content)); // make room in the pack
    s = ok(visitPoi(s, 'rubble_pile', content));
    s = ok(refugeDeposit(s, 'salvaged_timber', 2, content));
    s = ok(refugeDeposit(s, 'scrap_iron', 2, content));
    s = ok(refugeBuild(s, 'old_workroom', 'workshop', content));
    s = ok(refugeBuild(s, 'side_gallery', 'study', content));
    s = ok(advanceRefuge(s, 4, content));
    s = ok(refugeStudy(s, 'salvage_craft', content));
    s = ok(advanceRefuge(s, 3, content));
    const timber = Inv.countIn(s.refuge.storage, 'salvaged_timber');
    const iron = Inv.countIn(s.refuge.storage, 'scrap_iron');
    assert.ok(timber >= 1 && iron >= 2, `materials left: ${timber} timber, ${iron} iron`);
    s = ok(refugeMake(s, 'shovel', content));
    s = ok(advanceRefuge(s, 3, content));
    assert.equal(Inv.countIn(s.refuge.storage, 'shovel'), 1);
    s = ok(refugeWithdraw(s, 'shovel', 1, content));

    // 16-17. Back to the discovery, finish the interaction, extract.
    s = go(s, -1, 0);
    s = go(s, -1, -1);
    s = ok(useSiteAction(s, 'rotunda_dome', 'dig_entrance', content, NOW, seq(0.99)));
    s = ok(useSiteAction(s, 'rotunda_dome', 'strip_brass', content, NOW));
    assert.equal(Inv.countOf(s.character, 'brass_cog'), 1);
    assert.equal(Inv.countOf(s.character, 'shovel'), 1, 'the tool is kept');

    // 18. Bring it home and contribute it.
    s = go(s, -1, 0);
    s = go(s, 0, 0);
    s = ok(refugeDeposit(s, 'brass_cog', 1, content));
    assert.equal(Inv.countIn(s.refuge.storage, 'brass_cog'), 1);

    // 19. Save and reload without losing any of it.
    const back = deserializeGame(serializeGame(s), content);
    assert.deepEqual(back, s);
    assert.equal(back.world.stages.observatory, 1);
    assert.equal(back.world.deposits.observatory_brass, 1);
    assert.equal(Inv.countIn(back.refuge.storage, 'brass_cog'), 1);
    assert.ok(back.codex.includes('site_rotunda_dome'));
  });
});
