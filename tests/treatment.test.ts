import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { advanceRefuge } from '../src/state/game.js';
import { atRefuge, moveTo, refugeAdmit, refugeDischarge, restAtRefuge } from '../src/state/game.js';
import { admit, bedCount, healerOnDuty } from '../src/systems/refuge/refuge.js';
import { refugeTreatInjury } from '../src/state/expedition.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { addInjury, recover } from '../src/systems/health/health.js';
import { Inv, content, fresh } from './helpers.js';

const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
describe('care tiers', () => {
  it('every injury has a tier, and the tiers are minor, serious or grave', () => {
    for (const d of Object.values(content.injuries)) assert.ok(['minor', 'serious', 'grave'].includes(d.tier), d.id);
  });

  it('basic care is there from the first day: minor and serious injuries cost nothing but time, even with empty stores', () => {
    for (const id of ['bleeding', 'concussion', 'fracture', 'wound']) {
      let s = fresh();
      s.refuge.storage = [];
      addInjury(s.character, content.injuries, id);
      s = ok(refugeTreatInjury(s, id, content));
      assert.notEqual(s.character.injuries[0]!.recovering, null, id);
      assert.deepEqual(s.refuge.storage, [], `nothing was spent on ${id}`);
    }
  });

  it('a grave injury also needs supplies from the stores', () => {
    const s = fresh();
    s.refuge.storage = [];
    addInjury(s.character, content.injuries, 'infection');
    const r = refugeTreatInjury(s, 'infection', content);
    assert.equal(r.ok, false);
    assert.match((r as { error: string }).error, /stores cannot cover/i);
    s.refuge.storage.push({ itemId: 'bandage', quantity: 2 });
    const t = ok(refugeTreatInjury(s, 'infection', content));
    assert.equal(Inv.countIn(t.refuge.storage, 'bandage'), 0);
    assert.equal(t.character.injuries[0]!.recovering, content.injuries.infection!.refuge.ticks);
  });

  it('treatment needs the infirmary and its healer', () => {
    const s = fresh();
    assert.ok(healerOnDuty(s.refuge, content.refuge));
    addInjury(s.character, content.injuries, 'wound');
    s.refuge.buildings.find((b) => b.id === 'infirmary')!.state = 'planned';
    const r = refugeTreatInjury(s, 'wound', content);
    assert.ok(!r.ok && /healer/i.test(r.error));
    s.refuge.buildings.find((b) => b.id === 'infirmary')!.state = 'built';
    s.refuge.inhabitants = s.refuge.inhabitants.filter((p) => p.id !== 'ode');
    assert.equal(refugeTreatInjury(s, 'wound', content).ok, false, 'no healer, no care');
  });

  it('the infirmary has four beds, and a patient in one recovers twice as fast', () => {
    assert.equal(bedCount(content.refuge), 4);
    const s = fresh();
    for (const who of ['a', 'b', 'c']) assert.ok(admit(s.refuge, content.refuge, who).ok);
    let me = ok(refugeAdmit(s, content));
    assert.deepEqual(me.refuge.beds.length, 4);
    assert.equal(admit(me.refuge, content.refuge, 'late').ok, false, 'every bed is taken');
    me = ok(refugeDischarge(me, content));
    assert.ok(admit(me.refuge, content.refuge, 'late').ok, 'a freed bed can be used');

    const plain = fresh();
    addInjury(plain.character, content.injuries, 'wound');
    let bed = ok(refugeAdmit(plain, content));
    bed = ok(refugeTreatInjury(bed, 'wound', content));
    const ticks = content.injuries.wound!.refuge.ticks;
    const flat = ok(refugeTreatInjury(plain, 'wound', content));
    assert.equal(flat.character.injuries[0]!.recovering, ticks);
    restAtRefuge(bed, content, 1);
    flat.character.injuries[0]!.recovering = ticks;
    restAtRefuge(flat, content, 1);
    assert.equal(bed.character.injuries[0]!.recovering, ticks - 2, 'in a bed one tick counts double');
    assert.equal(flat.character.injuries[0]!.recovering, ticks - 1);
  });

  it('a patient is discharged once they are well, and when they set out', () => {
    let s = fresh();
    s.character.health.current = s.character.health.max - 2;
    s = ok(refugeAdmit(s, content));
    assert.ok(s.refuge.beds.includes('player'));
    restAtRefuge(s, content, 4);
    assert.ok(!s.refuge.beds.includes('player'), 'well again, so the bed is free');
    s = ok(refugeAdmit(s, content));
    assert.ok(atRefuge(s, content));
    s = ok(moveTo(s, { q: 1, r: 0 }, content));
    assert.ok(!s.refuge.beds.includes('player'), 'leaving the Refuge empties your bed');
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
