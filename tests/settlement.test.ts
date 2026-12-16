// The settlement screen's data layer: what the header, scene and sheet are told, drawn from real state only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advanceRefuge, refugeRepair } from '../src/state/game.js';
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
  const sum = summary(s);
  assert.equal(sum.population, s.refuge.inhabitants.length);
  assert.equal(sum.capacity, s.refuge.capacity);
  assert.equal(sum.jobs, 0);
});

test('a ruined room reads as ruined and a built one as in use', () => {
  const s = fresh();
  const ruined = s.refuge.rooms.find((r) => r.state === 'ruined')!;
  const built = s.refuge.rooms.find((r) => r.state === 'built')!;
  assert.equal(buildingInfo(s, content, ruined).step, 0);
  assert.equal(buildingInfo(s, content, built).step, 2);
  assert.ok(buildingInfo(s, content, built).category);
  assert.equal(buildingInfo(s, content, ruined).job, null);
});

test('starting work on a room shows up as its job and status', () => {
  const s = fresh();
  s.world.position = { region: 'lantern_galleries', hex: { q: 0, r: 0 } } as typeof s.world.position;
  const ruined = s.refuge.rooms.find((r) => r.state === 'ruined')!;
  const r = refugeRepair(s, ruined.id, content);
  assert.ok(r.ok, r.ok ? '' : r.error);
  if (!r.ok) return;
  const info = buildingInfo(r.state, content, r.state.refuge.rooms.find((x) => x.id === ruined.id)!);
  assert.ok(info.job);
  assert.match(info.status, /Clearing/);
});

test('finished work is noticed once, by comparing two states', () => {
  const before = fresh();
  before.world.position = { region: 'lantern_galleries', hex: { q: 0, r: 0 } } as typeof before.world.position;
  const ruined = before.refuge.rooms.find((r) => r.state === 'ruined')!;
  const started = refugeRepair(before, ruined.id, content);
  assert.ok(started.ok);
  if (!started.ok) return;
  assert.deepEqual(diffNotices(before, started.state, content), []);
  const done = advanceRefuge(started.state, 50, content);
  assert.ok(done.ok);
  if (!done.ok) return;
  assert.deepEqual(diffNotices(started.state, done.state, content), ['A room has been cleared.']);
  assert.deepEqual(diffNotices(done.state, done.state, content), []);
});

test('warnings only mention things that are true', () => {
  const s = fresh();
  assert.ok(warnings(s, content).every((w) => w.text.length > 0));
  assert.ok(!warnings(s, content).some((w) => /radio/.test(w.text)), 'no call, no radio warning');
  assert.ok(warnings(s, content).some((w) => /nothing to do/.test(w.text)), 'idle residents are noted');
});
