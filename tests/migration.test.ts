import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createRng } from '../src/core/rng.js';
import { capacity } from '../src/systems/refuge/refuge.js';
import { availableLinks, moveTo, useLink } from '../src/state/game.js';
import { CURRENT_VERSION, migrateState } from '../src/state/migrations.js';
import { deserializeGame, loadGame, normalizeCodex, serializeGame } from '../src/state/persistence.js';
import { Inv, at, carries, content, hasCondition, hasTrait } from './helpers.js';

const fixture = (name: string): string => readFileSync(`tests/fixtures/${name}.json`, 'utf8');

describe('migration from the v2 prototype save (real fixtures written by the v2 code)', () => {
  it('fixtures really are version 2 and look like the old format', () => {
    for (const n of ['v2-fresh', 'v2-lift-repaired', 'v2-mid-encounter']) {
      const raw = JSON.parse(fixture(n));
      assert.equal(raw.version, 2);
      assert.ok('position' in raw.state && 'visited' in raw.state && 'mapRevealed' in raw.state);
      assert.ok(!('format' in raw));
    }
  });

  it('a fresh v2 game becomes a valid v4 game with equipment, a world and a Refuge', () => {
    const { state: s, report } = loadGame(fixture('v2-fresh'), content);
    assert.equal(report.migratedFrom, 2);
    assert.deepEqual(report.dropped, []);
    assert.equal(s.version, CURRENT_VERSION);
    assert.equal(s.character.equipment.hand?.itemId, 'hatchet');
    assert.equal(s.character.equipment.head?.itemId, 'scarf');
    assert.equal(s.character.equipment.light?.itemId, 'lamp');
    assert.ok(carries(s, 'crowbar') && carries(s, 'bell'));
    assert.equal(Inv.countOf(s.character, 'bell'), 2);
    assert.ok(hasTrait(s, 'keen_eyed'));
    assert.deepEqual(s.character.conditions, []);
    assert.deepEqual(at(s), { q: 0, r: 0 });
    assert.equal(s.world.position.region, 'lantern_galleries');
    assert.equal(capacity(s.refuge, content.refuge), 20);
    assert.ok(report.repaired.includes('refuge'));
    assert.equal(s.engagement, null);
    assert.deepEqual(s.encounters, {});
    assert.equal(s.dead, null);
    assert.ok(!('position' in s) && !('visited' in s) && !('mapRevealed' in s));
  });

  it('keeps progress: wound becomes a condition, the map and lift survive, the shard is not given twice', () => {
    const { state: s } = loadGame(fixture('v2-lift-repaired'), content);
    assert.ok(hasCondition(s, 'old_wound'));
    assert.ok(!hasTrait(s, 'old_wound'));
    assert.equal(s.character.conditions[0]!.age, 1);
    assert.ok(s.codex.includes('condition_old_wound') && !s.codex.includes('trait_old_wound'));
    assert.ok(s.codex.includes('silent_lift'));
    const keys = Object.entries(s.world.hexes);
    assert.equal(keys.filter(([, v]) => v === 'visited').length, 3);
    assert.equal(keys.filter(([, v]) => v === 'glimpsed').length, 4);
    assert.equal(s.world.changes['lift_repaired'], 1);
    assert.equal(s.flags['w_lift'], 1);
    assert.equal(Inv.countOf(s.character, 'glimmer_shard'), 1);
    const again = moveTo(moveTo(s, { q: 0, r: 0 }, content).state, { q: 1, r: -1 }, content);
    assert.ok(again.ok && Inv.countOf(again.state.character, 'glimmer_shard') === 1);
  });

  it('a repaired lift from the old save still opens the new passage', () => {
    const { state: s } = loadGame(fixture('v2-lift-repaired'), content);
    assert.deepEqual(at(s), { q: -1, r: 0 });
    assert.deepEqual(availableLinks(s, content).map((l) => l.id), ['lift_up']);
    const up = useLink(s, 'lift_up', content);
    assert.ok(up.ok && up.state.world.position.region === 'warm_reaches');
  });

  it('a save that was in the middle of a scripted scene loads, with the scene gone', () => {
    const { state: s } = loadGame(fixture('v2-mid-encounter'), content);
    assert.ok(!('encounter' in s) && !('note' in s));
    assert.equal(s.version, CURRENT_VERSION);
  });

  it('migrated saves re-save as the current version and round-trip exactly', () => {
    for (const n of ['v2-fresh', 'v2-lift-repaired', 'v2-mid-encounter']) {
      const s = deserializeGame(fixture(n), content);
      const text = serializeGame(s);
      assert.equal(JSON.parse(text).version, CURRENT_VERSION);
      assert.equal(JSON.parse(text).format, 'underdeep-save');
      const { state, report } = loadGame(text, content);
      assert.equal(report.migratedFrom, null);
      assert.deepEqual(state, s);
      assert.equal(serializeGame(state), text);
    }
  });

  it('migrations are pure: they do not read content, and do not mutate their input', () => {
    const raw = JSON.parse(fixture('v2-lift-repaired')).state;
    const copy = structuredClone(raw);
    const out = migrateState(2, raw);
    assert.deepEqual(raw, copy);
    assert.equal(out.version, CURRENT_VERSION);
    assert.deepEqual(migrateState(CURRENT_VERSION, out), out);
  });

  it('refuses saves from the future and from versions with no migration path', () => {
    assert.throws(() => migrateState(CURRENT_VERSION + 1, {}), /newer version/);
    assert.throws(() => migrateState(1, {}), /can no longer be opened/);
  });

  it('old codex ids kept between expeditions are renamed, and unknown ones dropped', () => {
    assert.deepEqual(normalizeCodex(['trait_old_wound', 'glimmerjaw', 'ghost', 5, 'glimmerjaw'], content), ['condition_old_wound', 'glimmerjaw']);
    assert.deepEqual(normalizeCodex('nope', content), []);
  });
});

describe('migration from v3 (real fixtures written by the v3 build)', () => {
  it('fixtures really are version 3, with the unused combat slot', () => {
    for (const n of ['v3-fresh', 'v3-midgame']) {
      const raw = JSON.parse(fixture(n));
      assert.equal(raw.version, 3);
      assert.ok('combat' in raw.state);
      assert.ok(!('encounters' in raw.state));
    }
  });

  it('a v3 save becomes current with no encounters, no engagement and an empty cache list', () => {
    for (const n of ['v3-fresh', 'v3-midgame']) {
      const before = JSON.parse(fixture(n)).state;
      const { state: s, report } = loadGame(fixture(n), content);
      assert.equal(report.migratedFrom, 3);
      assert.equal(s.version, CURRENT_VERSION);
      assert.ok(!('combat' in s));
      assert.equal(s.engagement, null);
      assert.deepEqual(s.encounters, {});
      assert.equal(s.dead, null);
      assert.deepEqual(s.world.caches, []);
      // Nothing else changes, except that the character now has a body.
      assert.deepEqual({ ...s.character, health: undefined, injuries: undefined }, { ...before.character, health: undefined, injuries: undefined });
      assert.deepEqual(s.character.health, { current: 20, max: 20 });
      assert.deepEqual(s.character.injuries, []);
      // The Refuge keeps what it held; its rooms become buildings (v9) and discoveries are new (v7).
      assert.deepEqual(s.refuge.storage, before.refuge.storage);
      assert.deepEqual(s.refuge.research, before.refuge.research);
      assert.equal(s.refuge.clock, before.refuge.clock);
      assert.deepEqual(s.refuge.buildings.filter((b) => b.state === 'built').map((b) => b.id).sort(), ['bunks', 'entrepot', 'infirmary']);
      assert.ok(s.refuge.inhabitants.some((p) => p.id === 'ode'), 'the healer joins');
      assert.ok(!('rooms' in s.refuge) && !('capacity' in s.refuge));
      assert.deepEqual(s.bots.list, []);
      assert.deepEqual(s.world.position, before.world.position);
    }
  });

  it('migrated v3 saves re-save as the current version and round-trip exactly', () => {
    const { state: s } = loadGame(fixture('v3-midgame'), content);
    assert.deepEqual(deserializeGame(serializeGame(s), content), s);
  });
});
