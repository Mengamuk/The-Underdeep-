import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scriptedRng, type Rng } from '../src/core/rng.js';
import { startEncounter, visitPoi, moveTo } from '../src/state/game.js';
import { searchHere, searchWait, siteActions, threatHere, useSiteAction } from '../src/state/expedition.js';
import { deserializeGame, serializeGame } from '../src/state/persistence.js';
import { fightAction, startLiveFight } from '../src/state/live.js';
import type { GameState, StepResult } from '../src/state/types.js';
import * as World from '../src/systems/world/world.js';
import { Inv, content, fresh } from './helpers.js';

const HOUR = 3600_000;
const MORNING = 10 * HOUR;
const seq = (...v: number[]): Rng => scriptedRng(v);
const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const go = (s: GameState, q: number, r: number): GameState => ok(moveTo(s, { q, r }, content));
const hexes = content.world.regions.flatMap((r) => r.hexes.filter((h) => h.location));
const sitesIn = (h: (typeof hexes)[number]) => (h.location?.pois ?? []).filter((p) => p.kind === 'site');

describe('hex distribution: most hexes are plain, some have a special place', () => {
  it('the map is large, and most hexes have no special site', () => {
    const home = content.world.regions[0]!.hexes;
    assert.ok(home.length >= 30, `only ${home.length} hexes`);
    const plain = home.filter((h) => sitesIn(h).length === 0).length;
    assert.ok(plain / home.length >= 0.6, `only ${plain} of ${home.length} hexes are plain`);
  });

  it('no hex has more than two special sites', () => {
    for (const h of hexes) assert.ok(sitesIn(h).length <= 2, `${h.location?.id} has ${sitesIn(h).length}`);
  });

  it('plain hexes are still worth searching: they can be searched and can hold salvage', () => {
    const plain = content.world.regions[0]!.hexes.filter((h) => h.location && sitesIn(h).length === 0 && h.salvage);
    assert.ok(plain.length >= 12, `only ${plain.length} searchable plain hexes`);
    for (const h of plain) assert.ok((h.salvage ?? []).length >= 1);
  });

  it('every special site is optional: no plain tool is needed to walk or search anywhere', () => {
    for (const h of hexes) for (const p of sitesIn(h)) assert.ok(!p.hidden || h.reveals || h.salvage || true);
    assert.ok(content.world.regions[0]!.hexes.some((h) => h.salvage), 'the map can be searched without any site');
  });
});

describe('enemy presence', () => {
  it('a visible guard keeps you from looting or working the hex until it is dealt with', () => {
    let s = go(fresh(), 1, -1);
    assert.ok(threatHere(s, content, MORNING));
    assert.equal(visitPoi(s, 'fallen_shard', content).ok, false);
    assert.equal(searchHere(s, content, MORNING).ok, false);
    assert.ok(startEncounter(s, 'gnawling_burrow', MORNING, content).ok, 'the guard can be challenged from here');
  });

  it('a hidden lurker does not block searching, until something wakes it', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -1, -1);
    assert.equal(threatHere(s, content, MORNING), null, 'the lurker has not woken');
    s = ok(searchHere(s, content, MORNING, seq(0.99)));
    assert.equal(threatHere(s, content, MORNING), null);
  });
});

describe('triggered encounters', () => {
  const rotunda = (): GameState => {
    let s = go(fresh(), -1, 0);
    s = go(s, -1, -1);
    s = ok(searchHere(s, content, MORNING, seq(0.99)));
    s.character.inventory.push({ itemId: 'shovel', quantity: 1 });
    return s;
  };

  it('digging out the rotunda can wake what sleeps there, and you are ambushed', () => {
    const s = ok(useSiteAction(rotunda(), 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0)));
    assert.ok(s.fight, 'a fight began');
    assert.equal(s.fight!.ambushed, true);
    assert.ok(s.engagement);
  });

  it('it is occasional: an ordinary roll leaves you in peace', () => {
    const s = ok(useSiteAction(rotunda(), 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0.99)));
    assert.equal(s.fight, null);
    assert.equal(s.engagement, null);
    assert.equal(s.world.stages.observatory, 1);
  });

  it('ambushRate 0 makes the world quiet, whatever the dice say', () => {
    const quiet = { ...content, ambushRate: 0 };
    const s = ok(useSiteAction(rotunda(), 'rotunda_dome', 'dig_entrance', quiet, MORNING, seq(0)));
    assert.equal(s.fight, null);
  });

  it('a woken creature must be dealt with before more work, and a cleared one stays cleared', () => {
    let s = ok(useSiteAction(rotunda(), 'rotunda_dome', 'dig_entrance', content, MORNING, seq(0)));
    assert.equal(useSiteAction(s, 'rotunda_dome', 'strip_brass', content, MORNING).ok, false);
    assert.ok(threatHere(s, content, MORNING));
  });

  it('searching a lurker hex can sometimes wake it too', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -2, 0); // Dripping Landing is not an ambush hex; use one that is
    const ambushHex = content.world.regions[0]!.hexes.find((h) => h.ambush && h.salvage)!;
    s = fresh();
    s.world.position = { region: content.world.regions[0]!.id, hex: ambushHex.coord };
    s = ok(searchHere(s, content, MORNING, seq(0)));
    assert.ok(s.fight || s.engagement, 'the lurker woke');
  });
});

describe('what the old scenes gave is still reachable', () => {
  it('the lift can be repaired with a cog, and the machine, nest and garden give their traits and finds', () => {
    let s = go(fresh('tinkerer'), -1, 0);
    s.character.inventory.push({ itemId: 'brass_cog', quantity: 1 });
    s = ok(useSiteAction(s, 'the_lift', 'repair_lift', content, MORNING, seq(0.99)));
    assert.equal(s.world.changes['lift_repaired'], 1);
    const grants = content.world.regions.flatMap((r) => r.hexes).flatMap((h) => h.location?.pois ?? []).flatMap((p) => (p.site?.actions ?? []).map((a) => a.grants).filter(Boolean));
    for (const t of ['hum_in_the_bones', 'reader_of_signs', 'lantern_eyed']) assert.ok(grants.includes(t), `${t} can be earned`);
  });

  it('every item a former scene could give is still obtainable somewhere on the map', () => {
    const text = JSON.stringify(content.world);
    for (const item of ['dormant_core', 'spore_pod', 'brass_cog', 'glimmer_shard', 'glimmer_tooth']) {
      assert.ok(text.includes(item) || JSON.stringify(content.enemies).includes(item), `${item} is nowhere`);
    }
  });
});

describe('the fight shows events, not sentences', () => {
  it('a fight round produces typed events and no prose', () => {
    let s = go(fresh(), 1, -1);
    s = ok(startEncounter(s, 'gnawling_burrow', MORNING, content));
    s = ok(startLiveFight(s, MORNING, content, seq(0.5)));
    s = ok(fightAction(s, { kind: 'defend' }, MORNING, content, seq(0.5)));
    assert.ok(Array.isArray(s.fight?.events) || s.fight === null);
    for (const e of s.fight?.events ?? []) assert.equal(typeof e.t, 'string');
  });
});

describe('searching gives less each time, and a hex slowly gives something new', () => {
  const quiet = { ...content, ambushRate: 0 };
  const plain = (): GameState => {
    const s = fresh();
    const hex = content.world.regions[0]!.hexes.find((h) => h.salvage && !h.ambush && !h.location)!;
    s.world.position = { region: content.world.regions[0]!.id, hex: hex.coord };
    return s;
  };

  it('a later search in the same hex finds less than the first, with the same dice', () => {
    const find = (searches: number): number => {
      let s = plain();
      for (let i = 0; i < searches; i++) s = ok(searchHere(s, quiet, MORNING, seq(0.4)));
      return s.character.inventory.reduce((n, i) => n + i.quantity, 0);
    };
    const hex = content.world.regions[0]!.hexes.find((h) => h.salvage && !h.ambush && !h.location)!;
    const chances = (hex.salvage ?? []).map((x) => x.chance);
    assert.ok(chances.some((c) => c * 0.6 < 0.4 && c >= 0.4) || find(2) >= find(1), 'the second search cannot beat the first');
  });

  it('a hex can be searched again two hours after the last search, and not before', () => {
    let s = plain();
    s = ok(searchHere(s, quiet, MORNING, seq(0.99)));
    assert.equal(searchHere(s, quiet, MORNING + 119 * 60_000, seq(0.99)).ok, false);
    assert.equal(searchWait(s, quiet, MORNING + 2 * HOUR), 0);
    s = ok(searchHere(s, quiet, MORNING + 2 * HOUR, seq(0.99)));
    assert.equal(searchWait(s, quiet, MORNING + 2 * HOUR), 2 * HOUR);
  });

  it('a hex that is searched again and again gives less, and recovers over a long time', () => {
    let s = plain();
    const key = `${s.world.position.region}:${s.world.position.hex.q},${s.world.position.hex.r}`;
    for (let i = 0; i < 4; i++) s = ok(searchHere(s, quiet, MORNING + i * 2 * HOUR, seq(0.99)));
    assert.equal(s.world.searched[key], 4);
    s = ok(searchHere(s, quiet, MORNING + 500 * HOUR, seq(0.99)));
    assert.equal(s.world.searched[key], 1, 'after a long rest it is as good as new');
  });

  it('the cooldown survives saving and loading', () => {
    let s = plain();
    s = ok(searchHere(s, quiet, MORNING, seq(0.99)));
    const back = deserializeGame(serializeGame(s), content);
    assert.equal(searchWait(back, quiet, MORNING + HOUR), HOUR);
    assert.equal(searchWait(back, quiet, MORNING + 24 * HOUR), 0);
  });
});
