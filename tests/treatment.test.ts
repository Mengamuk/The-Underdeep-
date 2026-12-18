import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { advanceRefuge, refugeBuild } from '../src/state/game.js';
import { refugeTreatInjury } from '../src/state/expedition.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { addInjury, recover } from '../src/systems/health/health.js';
import { Inv, content, fresh } from './helpers.js';

const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const withInfirmary = (s: GameState): GameState => {
  s.refuge.storage.push({ itemId: 'bandage', quantity: 6 }, { itemId: 'salvaged_timber', quantity: 4 });
  s = ok(refugeBuild(s, 'side_gallery', 'infirmary', content));
  return ok(advanceRefuge(s, 4, content));
};

describe('care tiers', () => {
  it('every injury has a tier, and the tiers are minor, serious or grave', () => {
    for (const d of Object.values(content.injuries)) assert.ok(['minor', 'serious', 'grave'].includes(d.tier), d.id);
  });

  it('basic care is there from the first day, and minor injuries cost nothing, even with empty stores', () => {
    for (const id of ['bleeding', 'concussion']) {
      let s = fresh();
      s.refuge.storage = [];
      addInjury(s.character, content.injuries, id);
      s = ok(refugeTreatInjury(s, id, content));
      assert.notEqual(s.character.injuries[0]!.recovering, null, id);
      assert.deepEqual(s.refuge.storage, [], 'nothing was spent');
    }
  });

  it('serious injuries need supplies from the stores', () => {
    const s = fresh();
    s.refuge.storage = [];
    addInjury(s.character, content.injuries, 'fracture');
    const r = refugeTreatInjury(s, 'fracture', content);
    assert.equal(r.ok, false);
    s.refuge.storage.push({ itemId: 'bandage', quantity: 1 }, { itemId: 'salvaged_timber', quantity: 1 });
    const t = ok(refugeTreatInjury(s, 'fracture', content));
    assert.equal(Inv.countIn(t.refuge.storage, 'bandage'), 0);
  });

  it('grave injuries cannot be treated without an infirmary, whatever the stores hold', () => {
    const s = fresh();
    s.refuge.storage.push({ itemId: 'bandage', quantity: 4 });
    addInjury(s.character, content.injuries, 'infection');
    const r = refugeTreatInjury(s, 'infection', content);
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /infirmary/i);
  });

  it('with an infirmary a grave injury can be treated, and care takes half the time', () => {
    let s = withInfirmary(fresh());
    addInjury(s.character, content.injuries, 'infection');
    s = ok(refugeTreatInjury(s, 'infection', content));
    assert.equal(s.character.injuries[0]!.recovering, Math.ceil(content.injuries.infection!.refuge.ticks / 2));
  });

  it('an infirmary doubles what rest restores, an ordinary bed does not', () => {
    const plain = fresh();
    plain.character.health.current = 4;
    recover(plain.character, content.injuries, 2, false);
    const bed = fresh();
    bed.character.health.current = 4;
    recover(bed.character, content.injuries, 2, true);
    assert.equal(plain.character.health.current, 8);
    assert.equal(bed.character.health.current, 12);
  });

  it('a bleeding body does not recover health, whatever the bed', () => {
    const s = fresh();
    s.character.health.current = 4;
    addInjury(s.character, content.injuries, 'bleeding');
    recover(s.character, content.injuries, 3, true);
    assert.equal(s.character.health.current, 4);
  });

  it('time under care heals the injury and it is gone', () => {
    let s = fresh();
    addInjury(s.character, content.injuries, 'wound');
    s = ok(refugeTreatInjury(s, 'wound', content));
    assert.deepEqual(recover(s.character, content.injuries, 50), ['wound']);
    assert.equal(s.character.injuries.length, 0);
  });
});
