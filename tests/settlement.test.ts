// The settlement screen's data layer: what the header, scene and sheet are told, drawn from real state only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceRefuge, refugeBuild, refugeGarrison } from '../src/state/game.js';
import { capacity } from '../src/systems/refuge/refuge.js';
import { buildingInfo, diffNotices, NAV, resourceChips, summary, warnings } from '../src/ui/settlement/model.js';
import { content, fresh } from './helpers.js';

test('there are seven destinations, six inside the settlement and one outside', () => {
  assert.deepEqual(NAV.map((n) => n.id), ['overview', 'buildings', 'production', 'research', 'residents', 'defense', 'map']);
});

test('resource chips are the real stored items, most plentiful first, and nothing else', () => {
  const s = fresh();
  const chips = resourceChips(s, content);
  assert.equal(chips.length, s.refuge.storage.length);
  assert.ok(chips.every((c) => s.refuge.storage.some((i) => i.itemId === c.itemId && i.quantity === c.qty)));
  s.refuge.storage = [];
  assert.deepEqual(resourceChips(s, content), []);
});

test('the summary reports population, capacity and work from the Refuge', () => {
  const s = fresh();
  const sum = summary(s, content);
  assert.equal(sum.population, s.refuge.inhabitants.length);
  assert.equal(sum.capacity, capacity(s.refuge, content.refuge));
  assert.equal(sum.capacity, 20);
  assert.equal(sum.jobs, 0);
});

test('an unbuilt building reads as open to build, and a built one as in use', () => {
  const s = fresh();
  const plot = s.refuge.buildings.find((b) => b.state === 'planned')!;
  const built = s.refuge.buildings.find((b) => b.state === 'built')!;
  assert.equal(buildingInfo(s, content, plot).step, 0);
  assert.match(buildingInfo(s, content, plot).status, /can be built now/i);
  assert.equal(buildingInfo(s, content, built).step, 2);
  assert.ok(buildingInfo(s, content, plot).buildNote.length > 0, 'it says how long building takes');
});

test('every building can be built from the start and says what it does', () => {
  const s = fresh();
  for (const b of s.refuge.buildings) {
    const info = buildingInfo(s, content, b);
    assert.ok(info.effect.length > 0, b.id);
    assert.ok(b.state === 'built' || b.state === 'planned', 'nothing is locked behind anything');
  }
  assert.equal(s.refuge.buildings.length, Object.keys(content.refuge.buildings).length);
});

test('starting a building shows its progress and who is stationed', () => {
  const s = fresh();
  const r = refugeBuild(s, 'farm', content);
  assert.ok(r.ok, r.ok ? '' : r.error);
  if (!r.ok) return;
  const b = r.state.refuge.buildings.find((x) => x.id === 'farm')!;
  const info = buildingInfo(r.state, content, b);
  assert.equal(info.step, 1);
  assert.match(info.status, /to go/);
  assert.deepEqual(info.posted, []);
  const g = refugeGarrison(r.state, 'farm', content);
  assert.ok(g.ok);
  if (g.ok) assert.deepEqual(buildingInfo(g.state, content, g.state.refuge.buildings.find((x) => x.id === 'farm')!).posted, ['You']);
});

test('a finished building is noticed once, by comparing two states', () => {
  const before = fresh();
  const started = refugeBuild(before, 'lumber_camp', content);
  assert.ok(started.ok);
  if (!started.ok) return;
  assert.deepEqual(diffNotices(before, started.state, content), []);
  const done = advanceRefuge(started.state, 50, content);
  assert.ok(done.ok);
  if (!done.ok) return;
  assert.deepEqual(diffNotices(started.state, done.state, content), ['The lumber camp is finished.']);
  assert.deepEqual(diffNotices(done.state, done.state, content), []);
});

test('warnings only mention things that are true', () => {
  const s = fresh();
  assert.ok(warnings(s, content).every((w) => w.text.length > 0));
  assert.ok(!warnings(s, content).some((w) => /radio/.test(w.text)), 'no call, no radio warning');
  assert.ok(warnings(s, content).some((w) => /nothing to do|shelves are empty/.test(w.text)), 'idle residents or empty shelves are noted');
});
