import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { advanceRefuge, equipItem, refugeMake, refugeStudy, unequipSlot } from '../src/state/game.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { recipeBlocker, researchBlocker } from '../src/systems/research/research.js';
import { Inv, carries, content, fresh } from './helpers.js';

const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const stock = (s: GameState, ...items: [string, number][]): void => {
  for (const [itemId, quantity] of items) s.refuge.storage.push({ itemId, quantity });
};

describe('crafting needs materials and a place to work', () => {
  it('a recipe that needs the Entrepôt is refused when it does not stand, even with everything else in hand', () => {
    const s = fresh();
    stock(s, ['scrap_iron', 5]);
    s.refuge.research.done.push('salvage_craft');
    s.refuge.buildings.find((b) => b.id === 'entrepot')!.state = 'planned';
    assert.match(recipeBlocker(s.refuge, content, 'tin_bell')!, /nowhere/i);
    assert.equal(refugeMake(s, 'tin_bell', content).ok, false);
  });

  it('with the Entrepôt standing, it still needs the research and the materials', () => {
    let s = fresh();
    stock(s, ['scrap_iron', 1]);
    assert.match(recipeBlocker(s.refuge, content, 'tin_bell')!, /Nobody here knows/i, 'research first');
    s.refuge.research.done.push('salvage_craft');
    s.refuge.storage = s.refuge.storage.filter((i) => i.itemId !== 'scrap_iron');
    assert.match(recipeBlocker(s.refuge, content, 'tin_bell')!, /do not hold/i, 'then the materials');
    stock(s, ['scrap_iron', 1]);
    assert.equal(recipeBlocker(s.refuge, content, 'tin_bell'), null);
    const made = ok(refugeMake(s, 'tin_bell', content));
    assert.equal(made.refuge.jobs.length, 1);
    assert.equal(Inv.countIn(made.refuge.storage, 'scrap_iron'), 0, 'the materials are spent');
    s = made;
  });

  it('a finished study opens what it unlocks', () => {
    let s = fresh();
    stock(s, ['scrap_iron', 1]);
    assert.equal(researchBlocker(s.refuge, content, 'salvage_craft'), null);
    s = ok(refugeStudy(s, 'salvage_craft', content));
    s = ok(advanceRefuge(s, 4, content));
    assert.ok(s.refuge.research.done.includes('salvage_craft'));
    assert.equal(recipeBlocker(s.refuge, content, 'shovel'), null, 'known now, and the shelves hold what it needs');
  });

  it('a recipe with no facility needs only the materials and what has been discovered', () => {
    const s = fresh();
    s.refuge.discoveries.push('item:nest_down');
    assert.match(recipeBlocker(s.refuge, content, 'bandage')!, /do not hold/i);
    stock(s, ['nest_down', 1]);
    assert.equal(recipeBlocker(s.refuge, content, 'bandage'), null);
  });
});

describe('character and inventory work together', () => {
  it('holding something moves it from the pack to its slot, and puts what was there back in the pack', () => {
    let s = fresh();
    s.character.inventory.push({ itemId: 'cracked_lamp', quantity: 1 });
    const used = Inv.slotsUsed(s.character);
    s = ok(equipItem(s, 'cracked_lamp', content));
    assert.equal(s.character.equipment.light?.itemId, 'cracked_lamp');
    assert.ok(carries(s, 'lamp'), 'the good lamp went back to the pack');
    assert.equal(Inv.slotsUsed(s.character), used);
  });

  it('putting a thing away needs room in the pack, and says so', () => {
    let s = fresh();
    for (const id of ['shovel', 'pickaxe', 'grappling_hook', 'specimen_kit']) if (Inv.slotsUsed(s.character) < content.carrySlots) s.character.inventory.push({ itemId: id, quantity: 1 });
    assert.equal(Inv.slotsUsed(s.character), content.carrySlots);
    assert.equal(unequipSlot(s, 'hand', content).ok, false, 'no room for the hatchet');
  });

  it('the pack has the six places the design asks for', () => {
    assert.equal(content.carrySlots, 6);
  });
});
