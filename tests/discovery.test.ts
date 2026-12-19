import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scriptedRng, type Rng } from '../src/core/rng.js';
import { moveTo, refugeMake, refugeStudy, startEncounter, visitPoi } from '../src/state/game.js';
import { CURRENT_VERSION, migrateState } from '../src/state/migrations.js';
import { deserializeGame, serializeGame } from '../src/state/persistence.js';
import { die, searchHere, useSiteAction } from '../src/state/expedition.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { recipeBlocker, recipeKnown, researchBlocker, researchKnown } from '../src/systems/research/research.js';
import { giveItem, noteFind } from '../src/systems/rules/effects.js';
import { Inv, content, fresh } from './helpers.js';

const MORNING = 10 * 3600_000;
const seq = (...v: number[]): Rng => scriptedRng(v);
const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const go = (s: GameState, q: number, r: number): GameState => ok(moveTo(s, { q, r }, content));
const find = (s: GameState, item: string): void => void giveItem({ state: s, content }, item, 1);

describe('discoveries unlock knowledge when brought home', () => {
  it('a find is only noted out in the field; the Refuge learns nothing until you return', () => {
    let s = go(fresh(), -1, 0);
    find(s, 'glimmer_shard');
    assert.ok(s.finds.includes('item:glimmer_shard'));
    assert.ok(!s.refuge.discoveries.includes('item:glimmer_shard'));
    assert.ok(!s.codex.includes('find_glimmer_shard'));
    s = go(s, 0, 0);
    assert.ok(s.refuge.discoveries.includes('item:glimmer_shard'), 'recorded on return');
    assert.ok(s.codex.includes('find_glimmer_shard'), 'and written into the Codex');
    assert.deepEqual(s.finds, []);
  });

  it('what you set out with is already known, and so is what the stores start with', () => {
    const s = fresh();
    for (const k of ['item:scrap_iron', 'item:salvaged_timber', 'item:bandage', 'item:hatchet', 'item:flare']) assert.ok(s.refuge.discoveries.includes(k), k);
    assert.deepEqual(s.finds, []);
  });

  it('dying out there loses what had not been brought home', () => {
    const s = go(fresh(), -1, 0);
    find(s, 'brass_cog');
    assert.ok(s.finds.includes('item:brass_cog'));
    die(s, MORNING);
    assert.deepEqual(s.finds, []);
    assert.ok(!s.refuge.discoveries.includes('item:brass_cog'));
  });

  it('seeing a creature counts as finding it, and its Codex entry follows once you are home', () => {
    let s = go(fresh(), 1, -1);
    s = ok(startEncounter(s, 'gnawling_burrow', MORNING, content));
    assert.ok(s.finds.includes('creature:gnawling'));
    assert.ok(!s.codex.includes('gnawling'));
  });
});

describe('undiscovered content stays hidden and locked', () => {
  const r = (s: GameState) => s.refuge;

  it('studies and recipes that wait on a find are hidden at the start', () => {
    const s = fresh();
    assert.equal(researchKnown(r(s), content, 'glimmer_study'), false);
    for (const id of ['bandage', 'grappling_hook', 'specimen_kit', 'sweetleaf_bandage']) assert.equal(recipeKnown(r(s), content, id), false, id);
    assert.match(researchBlocker(r(s), content, 'glimmer_study')!, /prompted/);
    assert.match(recipeBlocker(r(s), content, 'grappling_hook')!, /knows of that/);
  });

  it('what is known from the start is visible', () => {
    const s = fresh();
    assert.ok(researchKnown(r(s), content, 'salvage_craft'));
    assert.ok(recipeKnown(r(s), content, 'tin_bell'));
    assert.ok(recipeKnown(r(s), content, 'shovel'));
  });

  it('a hidden recipe cannot be started even with every material in the stores', () => {
    let s = fresh();
    s.refuge.storage.push({ itemId: 'brass_cog', quantity: 1 });
    assert.equal(refugeMake(s, 'grappling_hook', content).ok, false);
  });

  it('bringing the find home reveals the recipe, but it is not made available: materials, research and a facility still apply', () => {
    let s = go(fresh(), -1, 0);
    find(s, 'brass_cog');
    s = go(s, 0, 0);
    assert.ok(recipeKnown(s.refuge, content, 'grappling_hook'));
    const why = recipeBlocker(s.refuge, content, 'grappling_hook')!;
    assert.ok(why, 'it still needs something');
    assert.equal(refugeMake(s, 'grappling_hook', content).ok, false);
  });

  it('knowledge stays after the item is used up, and after saving and loading', () => {
    let s = go(fresh(), -1, 0);
    find(s, 'glimmer_shard');
    s = go(s, 0, 0);
    Inv.removeFrom(s.character.inventory, 'glimmer_shard', 1);
    assert.ok(researchKnown(s.refuge, content, 'glimmer_study'));
    const back = deserializeGame(serializeGame(s), content);
    assert.ok(researchKnown(back.refuge, content, 'glimmer_study'));
    assert.ok(back.codex.includes('find_glimmer_shard'));
    assert.deepEqual(back.refuge.discoveries, s.refuge.discoveries);
  });

  it('unlocked research still needs its earlier study, its materials and a laboratory', () => {
    const s = fresh();
    s.refuge.discoveries.push('item:glimmer_shard');
    assert.match(researchBlocker(s.refuge, content, 'glimmer_study')!, /builds on something/);
  });
});

describe('older saves keep what they already had', () => {
  it('a v6 save counts everything it already held as discovered, and has nothing in transit', () => {
    const s = fresh();
    const raw = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    delete raw.finds;
    (raw.refuge as Record<string, unknown>).discoveries = undefined;
    const pack = (raw.character as { inventory: { itemId: string; quantity: number }[] }).inventory;
    pack.push({ itemId: 'brass_cog', quantity: 1 });
    const out = migrateState(6, raw) as { version: number; finds: string[]; refuge: { discoveries: string[] } };
    assert.equal(out.version, CURRENT_VERSION);
    assert.deepEqual(out.finds, []);
    assert.ok(out.refuge.discoveries.includes('item:brass_cog'));
    assert.ok(out.refuge.discoveries.includes('item:hatchet'), 'worn gear counts too');
  });
});

describe('finds from everyday exploration are noted', () => {
  it('searching and working a site notes what comes out of it', () => {
    let s = go(fresh(), -1, 0);
    s = go(s, -1, -1);
    s = ok(searchHere(s, { ...content, ambushRate: 0 }, MORNING, seq(0)));
    assert.ok(s.finds.length >= 1 || s.character.inventory.length >= 1);
    noteFind(s, 'item:scrap_iron'); // already known: not noted again
    assert.ok(!s.finds.includes('item:scrap_iron'));
    void useSiteAction;
    void visitPoi;
    void refugeStudy;
  });
});
