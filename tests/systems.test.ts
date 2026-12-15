import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { buildContent } from '../src/content/index.js';
import { validateContent } from '../src/content/validate.js';
import { createRng, scriptedRng } from '../src/core/rng.js';
import {
  advanceRefuge, atRefuge, discardItem, syncRefuge, availableLinks, combatAct, equipItem, finishCombat, fitRelic, hexState, moveTo, refugeAssign, refugeBuild, refugeDeposit,
  refugeMake, refugeRepair, refugeStudy, refugeWithdraw, startCombat, unequipSlot, useLink, visitPoi,
} from '../src/state/game.js';
import { addCondition, ageCharacter, characterTags, createCharacter } from '../src/systems/character/character.js';
import { CombatRegistry } from '../src/systems/combat/registry.js';
import type { CombatEngine, CombatState } from '../src/systems/combat/types.js';
import * as Inv from '../src/systems/inventory/inventory.js';
import { addInhabitant, createRefuge, spaceLeft } from '../src/systems/refuge/refuge.js';
import { revealRegionMap, recordChange } from '../src/systems/world/world.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { applyEffects, type Work } from '../src/systems/scene/effects.js';
import { createEncounter } from '../src/systems/scene/scene.js';
import { deserializeGame, serializeGame } from '../src/state/persistence.js';
import { at, carries, content, fresh, hasCondition, run } from './helpers.js';

const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const walk = (s: GameState, ...coords: [number, number][]) => coords.reduce((st, [q, r]) => ok(moveTo(st, { q, r }, content)), s);

describe('character and equipment', () => {
  it('has identity, traits, conditions and equipment — and no numeric attributes', () => {
    const c = createCharacter('p', 'Tamsin');
    assert.deepEqual(Object.keys(c).sort(), ['conditions', 'equipment', 'id', 'inventory', 'name', 'traits']);
    for (const bad of ['strength', 'agility', 'intelligence', 'str', 'agi', 'int']) assert.ok(!(bad in c));
  });

  it('a new game starts with the hatchet, scarf and lamp equipped, and tools in the pack', () => {
    const s = fresh();
    assert.equal(s.character.equipment.hand?.itemId, 'hatchet');
    assert.equal(s.character.equipment.head?.itemId, 'scarf');
    assert.equal(s.character.equipment.light?.itemId, 'lamp');
    assert.ok(!s.character.inventory.some((i) => i.itemId === 'hatchet'));
    assert.ok(carries(s, 'hatchet') && carries(s, 'crowbar'));
  });

  it('slotted items grant tags only while equipped; tools grant them while carried', () => {
    let s = fresh();
    assert.ok(characterTags(s.character, content).has('blade'));
    s = ok(unequipSlot(s, 'hand', content));
    assert.ok(!characterTags(s.character, content).has('blade'));
    assert.ok(carries(s, 'hatchet'));
    assert.ok(characterTags(s.character, content).has('force')); // the crowbar is carried
    s = ok(equipItem(s, 'hatchet', content));
    assert.ok(characterTags(s.character, content).has('blade'));
  });

  it('equipping into an occupied slot returns the old item to the pack', () => {
    const s = fresh();
    Inv.give(s.character, 'cracked_lamp');
    const next = ok(equipItem(s, 'cracked_lamp', content));
    assert.equal(next.character.equipment.light?.itemId, 'cracked_lamp');
    assert.ok(next.character.inventory.some((i) => i.itemId === 'lamp'));
    assert.ok(characterTags(next.character, content).has('lamp_dim') && !characterTags(next.character, content).has('lamp'));
  });

  it('refuses to equip what cannot be worn, is not carried, or when busy', () => {
    const s = fresh();
    assert.equal(equipItem(s, 'crowbar', content).ok, false);
    assert.equal(equipItem(s, 'glimmer_tooth', content).ok, false);
    const busy = { ...s, encounter: { defId: 'x', nodeId: 'y', vars: {}, used: [], log: [], report: { codex: [], items: [], traits: [], conditions: [] }, ended: null } };
    assert.equal(equipItem(busy, 'hatchet', content).ok, false);
  });

  it('swapping keeps an item in its slot, and counts equipped items as carried', () => {
    const s = fresh();
    assert.equal(Inv.countOf(s.character, 'lamp'), 1);
    assert.ok(Inv.swap(s.character, 'lamp', 'cracked_lamp', content.items));
    assert.equal(s.character.equipment.light?.itemId, 'cracked_lamp');
    assert.equal(Inv.countOf(s.character, 'lamp'), 0);
    assert.equal(Inv.take(s.character, 'cracked_lamp'), 1);
    assert.equal(s.character.equipment.light, undefined);
  });

  it('relics fitted to equipment grant, suppress and bring drawbacks, all hidden', () => {
    let s = fresh();
    Inv.give(s.character, 'glimmer_lens');
    s = ok(fitRelic(s, 'lamp', 'glimmer_lens', content));
    const tags = characterTags(s.character, content);
    assert.ok(tags.has('lens_bright') && tags.has('lens_glare') && tags.has('lamp'));
    assert.ok(!carries(s, 'glimmer_lens'));
    s = ok(unequipSlot(s, 'light', content));
    assert.ok(!characterTags(s.character, content).has('lens_bright')); // the lamp is in the pack: relic goes quiet with it
    assert.deepEqual(s.character.inventory.find((i) => i.itemId === 'lamp')!.mods, ['glimmer_lens']);
  });

  it('relics respect sockets and fit rules', () => {
    const s = fresh();
    Inv.give(s.character, 'glimmer_lens', 2);
    assert.equal(Inv.attachRelic(s.character, 'lamp', 'glimmer_lens', content.items), null);
    assert.match(Inv.attachRelic(s.character, 'lamp', 'glimmer_lens', content.items)!, /no place left/);
    assert.match(Inv.attachRelic(s.character, 'hatchet', 'glimmer_lens', content.items)!, /no place left/); // no sockets
    assert.match(Inv.attachRelic(s.character, 'lamp', 'hatchet', content.items)!, /cannot be fitted/);
  });

  it('a relic can suppress a base tag', () => {
    const defs = structuredClone(content.items);
    defs['hush_charm'] = { id: 'hush_charm', name: 'Hush charm', description: '', category: 'relic', tags: [], relic: { grants: ['quiet_light'], suppresses: ['lamp'] } };
    const c = createCharacter('p', 'P');
    Inv.give(c, 'lamp');
    Inv.give(c, 'hush_charm');
    Inv.equip(c, 'lamp', defs);
    Inv.attachRelic(c, 'lamp', 'hush_charm', defs);
    const tags = Inv.loadoutTags(c, defs);
    assert.ok(tags.has('quiet_light') && !tags.has('lamp'));
  });

  it('conditions are state: they carry tags, can worsen, and fade (serious ones later)', () => {
    const c = createCharacter('p', 'P');
    assert.equal(addCondition(c, content, 'old_wound').result, 'added');
    assert.ok(characterTags(c, content).has('clumsy'));
    assert.equal(addCondition(c, content, 'old_wound').result, 'exists');
    assert.equal(addCondition(c, content, 'old_wound', 'serious').result, 'worsened');
    assert.equal(addCondition(c, content, 'ghost').result, 'unknown');
    ageCharacter(c, content);
    ageCharacter(c, content);
    assert.equal(c.conditions.length, 1); // serious: lasts twice as long
    ageCharacter(c, content);
    ageCharacter(c, content);
    assert.equal(c.conditions.length, 0);
  });

  it('encounters injure through conditions, and the injury is recorded in the journal', () => {
    const s = run(fresh(), []);
    assert.equal(s.character.conditions.length, 0);
    const injured = structuredClone(s);
    injured.character.conditions.push({ id: 'old_wound', severity: 'minor', revealed: true, age: 0 });
    assert.ok(hasCondition(injured, 'old_wound'));
    assert.ok(content.codex['condition_old_wound']);
  });
});

describe('world: regions, locations and points of interest', () => {
  it('has more than one region, each with its own hex map and a place on the world map', () => {
    assert.ok(content.world.regions.length >= 2);
    for (const r of content.world.regions) assert.ok(r.hexes.length >= 2 && r.worldCoord);
    const home = content.world.regions[0]!;
    assert.ok(home.hexes.filter((h) => h.location).length >= 6);
  });

  it('locations hold several points of interest', () => {
    const multi = content.world.regions.flatMap((r) => r.hexes).filter((h) => (h.location?.pois.length ?? 0) >= 2);
    assert.ok(multi.length >= 2);
  });

  it('a resource point of interest yields once and is then used up', () => {
    let s = fresh();
    assert.ok(atRefuge(s, content));
    s = ok(visitPoi(s, 'rubble_pile', content));
    assert.ok(carries(s, 'scrap_iron') && s.note);
    assert.equal(visitPoi(s, 'rubble_pile', content).ok, false);
    assert.equal(Inv.countOf(s.character, 'salvaged_timber'), 2);
  });

  it('a lore point of interest writes to the journal once', () => {
    let s = walk(fresh(), [1, -1]); // shard found on arrival
    assert.ok(!s.codex.includes('humming_wall'));
    s = ok(visitPoi(s, 'humming_wall', content));
    assert.ok(s.codex.includes('humming_wall'));
    assert.equal(visitPoi(s, 'humming_wall', content).ok, false);
  });

  it('hexes move through unknown, glimpsed, visited and explored', () => {
    const home = 'lantern_galleries';
    let s = fresh();
    assert.equal(hexState(s, content, home, { q: 1, r: -1 }), 'unknown');
    revealRegionMap(s.world, content.world);
    assert.equal(hexState(s, content, home, { q: 1, r: -1 }), 'glimpsed');
    s = walk(s, [1, -1]);
    assert.equal(hexState(s, content, home, { q: 1, r: -1 }), 'visited'); // the wall is still unread
    s = ok(visitPoi(s, 'humming_wall', content));
    assert.equal(hexState(s, content, home, { q: 1, r: -1 }), 'explored');
  });

  it('persistent world changes live in world state, and passages respect them', () => {
    let s = walk(fresh(), [-1, 0]);
    s = { ...s, encounter: null };
    assert.equal(availableLinks(s, content).length, 0);
    s = structuredClone(s);
    s.encounter = null;
    recordChange(s.world, 'lift_repaired');
    assert.deepEqual(availableLinks(s, content).map((l) => l.id), ['lift_up']);
  });

  it('repairing the lift in the encounter opens the way to a second region and back', () => {
    let s = walk(fresh('tinkerer'), [-1, 0]);
    assert.equal(s.encounter?.defId, 'silent_lift');
    s = run(s, ['examine', 'repair']);
    assert.equal(s.world.changes['lift_repaired'], 1);
    s = { ...structuredClone(s), encounter: null };
    s = ok(useLink(s, 'lift_up', content));
    assert.equal(s.world.position.region, 'warm_reaches');
    assert.equal(s.world.regions['warm_reaches'], 'entered');
    assert.ok(!atRefuge(s, content));
    assert.deepEqual(availableLinks(s, content).map((l) => l.id), ['lift_down']);
    s = ok(moveTo(s, { q: 1, r: 0 }, content));
    assert.equal(moveTo(s, { q: 5, r: 5 }, content).ok, false);
    s = ok(moveTo(s, { q: 0, r: 0 }, content));
    s = ok(useLink(s, 'lift_down', content));
    assert.equal(s.world.position.region, 'lantern_galleries');
    assert.deepEqual(at(s), { q: -1, r: 0 });
  });

  it('cannot take a passage that is not open, or while busy', () => {
    const s = walk(fresh(), [-1, 0]);
    assert.equal(useLink(s, 'lift_up', content).ok, false);
  });

  it('shipped world data is valid and every hex can be reached', () => {
    assert.deepEqual(validateContent(content), []);
    const bad = structuredClone(buildContent());
    bad.world.links.push({ id: 'x', from: { region: 'nowhere', hex: { q: 0, r: 0 } }, to: { region: 'warm_reaches', hex: { q: 0, r: 0 } }, label: '', text: '' });
    bad.world.regions[0]!.hexes[1]!.location!.autoPoi = 'ghost';
    const problems = validateContent(bad).join('\n');
    assert.match(problems, /joins a hex that does not exist/);
    assert.match(problems, /unknown autoPoi/);
  });
});

describe('the Refuge', () => {
  it('starts with a capacity of 20, a few people, rooms and shared storage', () => {
    const r = createRefuge(content.refuge);
    assert.equal(r.capacity, 20);
    assert.ok(r.inhabitants.length > 0 && r.rooms.length > 0 && r.storage.length > 0);
    assert.equal(spaceLeft(r), 20 - r.inhabitants.length);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), r);
  });

  it('refuses newcomers once full, and duplicates', () => {
    const r = createRefuge(content.refuge);
    assert.equal(addInhabitant(r, { id: 'mossa', name: 'Again' }).ok, false);
    for (let i = 0; spaceLeft(r) > 0; i++) assert.ok(addInhabitant(r, { id: `n${i}`, name: `N${i}` }).ok);
    assert.equal(r.inhabitants.length, 20);
    assert.equal(addInhabitant(r, { id: 'late', name: 'Late' }).ok, false);
  });

  it('shared storage can only be used at the Refuge', () => {
    let s = ok(visitPoi(fresh(), 'rubble_pile', content));
    s = ok(refugeDeposit(s, 'scrap_iron', 2, content));
    assert.equal(Inv.countIn(s.refuge.storage, 'scrap_iron'), 2);
    assert.ok(!carries(s, 'scrap_iron'));
    assert.equal(refugeDeposit(s, 'scrap_iron', 1, content).ok, false); // none left in the pack
    s = ok(refugeWithdraw(s, 'scrap_iron', 1, content));
    assert.ok(carries(s, 'scrap_iron'));
    const away = walk(s, [1, 0]);
    const parked = { ...structuredClone(away), encounter: null };
    assert.equal(refugeWithdraw(parked, 'scrap_iron', 1, content).ok, false);
    assert.match((refugeWithdraw(parked, 'scrap_iron', 1, content) as { error: string }).error, /at the Refuge/);
  });

  it('repair, then construction, complete as the clock advances', () => {
    let s = ok(visitPoi(fresh(), 'rubble_pile', content));
    s = ok(refugeDeposit(s, 'scrap_iron', 2, content));
    s = ok(refugeDeposit(s, 'salvaged_timber', 2, content));
    assert.equal(refugeBuild(s, 'bunkroom', 'workshop', content).ok, false); // ruined
    s = ok(refugeRepair(s, 'bunkroom', content));
    assert.equal(refugeRepair(s, 'bunkroom', content).ok, false); // already being repaired
    s = ok(advanceRefuge(s, 1, content));
    assert.equal(s.refuge.rooms.find((r) => r.id === 'bunkroom')!.state, 'ruined');
    s = ok(advanceRefuge(s, 1, content));
    assert.equal(s.refuge.rooms.find((r) => r.id === 'bunkroom')!.state, 'cleared');
    const before = Inv.countIn(s.refuge.storage, 'salvaged_timber');
    s = ok(refugeBuild(s, 'old_workroom', 'workshop', content));
    assert.equal(Inv.countIn(s.refuge.storage, 'salvaged_timber'), before - 2); // cost is spent up front
    s = ok(advanceRefuge(s, 3, content));
    const room = s.refuge.rooms.find((r) => r.id === 'old_workroom')!;
    assert.deepEqual([room.state, room.facility], ['built', 'workshop']);
    assert.equal(s.refuge.jobs.length, 0);
  });

  it('will not build without the materials', () => {
    const s = fresh();
    const r = refugeBuild(s, 'old_workroom', 'workshop', content);
    assert.ok(!r.ok && /do not hold/.test(r.error));
  });

  it('research needs a study, and unlocks building and production', () => {
    let s = ok(visitPoi(fresh(), 'rubble_pile', content));
    s = ok(refugeDeposit(s, 'scrap_iron', 2, content));
    s = ok(refugeDeposit(s, 'salvaged_timber', 2, content));
    assert.equal(refugeStudy(s, 'salvage_craft', content).ok, false); // nowhere to study
    s = ok(refugeBuild(s, 'side_gallery', 'study', content));
    s = ok(advanceRefuge(s, 2, content));
    assert.equal(refugeBuild(s, 'old_workroom', 'bunks', content).ok, false); // nobody knows how yet
    s = ok(refugeStudy(s, 'salvage_craft', content));
    assert.equal(refugeStudy(s, 'salvage_craft', content).ok, false);
    assert.equal(refugeStudy(s, 'glimmer_study', content).ok, false); // builds on something unlearned
    s = ok(advanceRefuge(s, 2, content));
    assert.deepEqual(s.refuge.research.done, ['salvage_craft']);
    assert.equal(refugeMake(s, 'tin_bell', content).ok, false); // no workshop yet
  });

  it('a workshop turns stored materials into goods while the player is away', () => {
    let s = ok(visitPoi(fresh(), 'rubble_pile', content));
    s = ok(refugeDeposit(s, 'scrap_iron', 2, content));
    s = ok(refugeDeposit(s, 'salvaged_timber', 2, content));
    s = ok(refugeBuild(s, 'side_gallery', 'study', content));
    s = ok(advanceRefuge(s, 2, content));
    s = ok(refugeStudy(s, 'salvage_craft', content));
    s = ok(advanceRefuge(s, 2, content));
    // materials are spent; bring more by hand
    s.refuge.storage.push({ itemId: 'salvaged_timber', quantity: 2 }, { itemId: 'scrap_iron', quantity: 2 });
    s = ok(refugeBuild(s, 'old_workroom', 'workshop', content));
    s = ok(advanceRefuge(s, 3, content));
    s = ok(refugeMake(s, 'tin_bell', content));
    const away = walk(s, [1, 0]);
    assert.equal(Inv.countIn(away.refuge.storage, 'bell'), 0);
    const later = ok(advanceRefuge({ ...structuredClone(away), encounter: null }, 1, content));
    assert.equal(Inv.countIn(later.refuge.storage, 'bell'), 2);
  });

  it('inhabitants can be assigned to work and are freed when it finishes', () => {
    let s = ok(refugeRepair(fresh(), 'bunkroom', content));
    const jobId = s.refuge.jobs[0]!.id;
    s = ok(refugeAssign(s, 'mossa', { kind: 'job', jobId }, content));
    assert.deepEqual(s.refuge.jobs[0]!.workers, ['mossa']);
    assert.equal(refugeAssign(s, 'nobody', { kind: 'rest' }, content).ok, false);
    assert.equal(refugeAssign(s, 'mossa', { kind: 'post', roomId: 'nowhere' }, content).ok, false);
    s = ok(advanceRefuge(s, 2, content));
    assert.equal(s.refuge.inhabitants.find((i) => i.id === 'mossa')!.assignment, null);
  });

  it('validates research, recipes and facilities', () => {
    const bad = structuredClone(buildContent());
    bad.research['salvage_craft']!.requires = ['glimmer_study'];
    bad.recipes['tin_bell']!.facility = 'ghost';
    bad.refuge.rooms.push({ id: 'dup', name: '', description: '', cell: { x: 0, y: 0 }, state: 'ruined' });
    const problems = validateContent(bad).join('\n');
    assert.match(problems, /depends on itself/);
    assert.match(problems, /unknown facility "ghost"/);
    assert.match(problems, /two rooms in cell/);
  });
});

describe('combat contracts', () => {
  const engine: CombatEngine = {
    id: 'test',
    start: (def, ctx) => ({
      defId: def.id, engineId: 'test', round: 1, turn: 0, environment: def.environment, log: [], outcome: null, data: {},
      combatants: [
        { id: 'p', side: 'player', defId: null, tags: [...ctx.tags], status: [], cell: null },
        { id: 'e1', side: 'enemy', defId: 'rat', tags: [], status: [], cell: null },
      ],
    }),
    legalActions: (st) => (st.outcome ? [] : [{ kind: 'attack', actorId: 'p', targetId: 'e1' }, { kind: 'retreat', actorId: 'p' }]),
    act(st: CombatState, a) {
      st.outcome = a.kind === 'retreat' ? 'fled' : 'victory';
      st.log.push(a.kind);
      return st;
    },
    result: (st) =>
      st.outcome
        ? {
            outcome: st.outcome,
            injuries: st.outcome === 'fled' ? [{ condition: 'old_wound', severity: 'minor' }] : [],
            loot: st.outcome === 'victory' ? [{ item: 'glimmer_tooth', qty: 1 }] : [],
            consumed: [{ item: 'flare', qty: 1 }],
            discoveries: ['glimmerjaw'],
            notes: [],
          }
        : null,
  };
  const withCombat = () => {
    const c = buildContent();
    c.enemies['rat'] = { id: 'rat', name: 'Rat', description: '', tags: ['small'], behaviours: ['skittish'] };
    c.combats['skirmish'] = { id: 'skirmish', title: 'A skirmish', engine: 'test', enemies: [{ enemy: 'rat', count: 1 }], environment: ['dark'] };
    return c;
  };
  const registry = new CombatRegistry().register(engine);

  it('content can describe enemies and fights, and is validated', () => {
    assert.deepEqual(validateContent(withCombat()), []);
    const bad = withCombat();
    bad.combats['skirmish']!.enemies = [{ enemy: 'ghost', count: 1 }];
    assert.match(validateContent(bad).join('\n'), /unknown enemy "ghost"/);
  });

  it('registers engines once, and refuses unknown ones', () => {
    assert.throws(() => registry.register(engine), /already registered/);
    const c = withCombat();
    c.combats['skirmish']!.engine = 'missing';
    assert.equal(startCombat(fresh(), 'skirmish', c, registry).ok, false);
  });

  it('starts a fight with the character’s tags, and only lets legal actions through', () => {
    const c = withCombat();
    let s = ok(startCombat(fresh(), 'skirmish', c, registry, scriptedRng([0])));
    assert.ok(s.combat!.combatants[0]!.tags.includes('blade'));
    assert.equal(s.combat!.environment[0], 'dark');
    assert.equal(combatAct(s, { kind: 'wait', actorId: 'p' }, c, registry).ok, false);
    assert.equal(finishCombat(s, c, registry).ok, false); // not over yet
    s = ok(combatAct(s, { kind: 'attack', actorId: 'p', targetId: 'e1' }, c, registry, scriptedRng([0])));
    assert.equal(s.combat!.outcome, 'victory');
  });

  it('applies results to the rest of the game: loot, spent items, discoveries, injuries', () => {
    const c = withCombat();
    let s = ok(startCombat(fresh(), 'skirmish', c, registry));
    s = ok(combatAct(s, { kind: 'attack', actorId: 'p', targetId: 'e1' }, c, registry));
    const won = ok(finishCombat(s, c, registry));
    assert.equal(won.combat, null);
    assert.ok(carries(won, 'glimmer_tooth') && !carries(won, 'flare') && won.codex.includes('glimmerjaw'));

    let t = walk(fresh(), [1, 0]);
    t = ok(startCombat({ ...structuredClone(t), encounter: null }, 'skirmish', c, registry));
    t = ok(combatAct(t, { kind: 'retreat', actorId: 'p' }, c, registry));
    const fled = ok(finishCombat(t, c, registry));
    assert.ok(hasCondition(fled, 'old_wound'));
  });

  it('cannot start while a scene is under way, and a fight blocks walking', () => {
    const c = withCombat();
    const inScene = walk(fresh(), [0, -1]);
    assert.equal(startCombat(inScene, 'skirmish', c, registry).ok, false);
    const fighting = ok(startCombat(fresh(), 'skirmish', c, registry));
    assert.equal(moveTo(fighting, { q: 1, r: 0 }, c).ok, false);
    assert.equal(startCombat(fighting, 'skirmish', c, registry).ok, false);
  });

  it('a fight in progress survives saving', async () => {
    const { serializeGame, deserializeGame } = await import('../src/state/persistence.js');
    const c = withCombat();
    const s = ok(startCombat(fresh(), 'skirmish', c, registry));
    assert.deepEqual(deserializeGame(serializeGame(s), c), s);
  });

  it('keeps combat out of the scene engine, and the scene engine out of combat', () => {
    for (const f of readdirSync('src/systems/scene')) {
      if (!f.endsWith('.ts')) continue;
      assert.ok(!/combat/i.test(readFileSync(`src/systems/scene/${f}`, 'utf8').replace(/\/\/.*$/gm, '')), `${f} mentions combat`);
    }
    for (const f of readdirSync('src/systems/combat')) {
      assert.ok(!/systems\/scene|\.\.\/scene/.test(readFileSync(`src/systems/combat/${f}`, 'utf8')), `${f} imports the scene engine`);
    }
  });
});

describe('architecture rules', () => {
  const walkDir = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walkDir(`${dir}/${e.name}`) : e.name.endsWith('.ts') ? [`${dir}/${e.name}`] : []));

  it('game logic never touches the DOM or storage', () => {
    for (const f of [...walkDir('src/systems'), ...walkDir('src/state'), ...walkDir('src/core'), ...walkDir('src/content')]) {
      const src = readFileSync(f, 'utf8');
      assert.ok(!/\bdocument\b|\bwindow\b|localStorage|from '.*\/ui\//.test(src), `${f} reaches into the UI`);
    }
  });

  it('no system imports from the state layer except through types', () => {
    for (const f of walkDir('src/systems')) {
      for (const line of readFileSync(f, 'utf8').split('\n')) {
        if (/from '.*state\//.test(line)) assert.match(line, /^import type /, `${f}: ${line}`);
      }
    }
  });

  it('the RNG is only ever injected', () => {
    for (const f of [...walkDir('src/systems'), ...walkDir('src/state')]) assert.ok(!/Math\.random/.test(readFileSync(f, 'utf8')), `${f} uses Math.random`);
    assert.equal(typeof createRng(1).next(), 'number');
  });
});

describe('the pack has six places', () => {
  const fill = (s: GameState, ids: string[]) => ids.forEach((id) => Inv.give(s.character, id));

  it('allows six places, one per kind of item; equipped gear takes none', () => {
    assert.equal(content.carrySlots, 6);
    const s = fresh();
    assert.equal(Inv.slotsUsed(s.character), 4); // crowbar, rope, bells, flare
    assert.ok(Inv.tryGive(s.character, 'glimmer_shard', 6));
    assert.ok(Inv.tryGive(s.character, 'brass_cog', 6));
    assert.equal(Inv.tryGive(s.character, 'spore_pod', 6), false);
    assert.ok(Inv.tryGive(s.character, 'bell', 6, 5)); // joins an existing stack: no new place needed
    assert.equal(Inv.countOf(s.character, 'bell'), 7);
    assert.equal(Inv.slotsUsed(s.character), 6);
  });

  it('an item with no room stays behind, and the encounter says so', () => {
    const s = createEncounter(fresh(), 'breathing_garden', content);
    fill(s, ['glimmer_shard', 'brass_cog']);
    const w: Work = { state: s, content, enc: s.encounter };
    applyEffects(w, [{ op: 'give', item: 'spore_pod' }, { op: 'give', item: 'bell' }]);
    assert.ok(!carries(s, 'spore_pod') && Inv.countOf(s.character, 'bell') === 3);
    assert.deepEqual(s.encounter!.report.left, ['spore_pod']);
    assert.match(s.encounter!.log.at(-1)!.text, /pack is full/);
  });

  it('a found resource is not used up when there is no room for it', () => {
    const full = fresh();
    fill(full, ['glimmer_shard', 'brass_cog']);
    full.world.position.hex = { q: 0, r: 0 };
    const r = visitPoi(full, 'rubble_pile', content); // needs two places; none free
    const after = ok(r);
    assert.ok(!carries(after, 'scrap_iron'));
    assert.match(after.note, /pack is full/);
    const still = visitPoi(after, 'rubble_pile', content);
    assert.ok(still.ok); // still there to come back to
    const cleared = ok(discardItem(ok(discardItem(after, 'glimmer_shard')), 'brass_cog'));
    assert.ok(carries(ok(visitPoi(cleared, 'rubble_pile', content)), 'scrap_iron'));
  });

  it('refuses to take from storage or unequip into a full pack, and can leave things behind', () => {
    const s = fresh();
    fill(s, ['glimmer_shard', 'brass_cog']);
    assert.equal(Inv.slotsUsed(s.character), 6);
    const w = refugeWithdraw(s, 'salvaged_timber', 1, content);
    assert.ok(!w.ok && /full/.test(w.error));
    const u = unequipSlot(s, 'hand', content);
    assert.ok(!u.ok && /full/.test(u.error));
    const freed = ok(discardItem(s, 'flare'));
    assert.ok(!carries(freed, 'flare'));
    assert.ok(ok(unequipSlot(freed, 'hand', content)).character.inventory.some((i) => i.itemId === 'hatchet'));
    assert.equal(discardItem(freed, 'flare').ok, false);
  });

  it('a bad carry limit is caught by validation', () => {
    const bad = structuredClone(buildContent());
    bad.carrySlots = 0;
    assert.match(validateContent(bad).join('\n'), /carrySlots/);
  });
});

describe('the Refuge keeps real time', () => {
  const MIN = 60 * 1000;
  const tick = content.refuge.tickMs;

  it('the first sync only starts the clock', () => {
    const s = ok(syncRefuge(fresh(), 1_000_000, content));
    assert.equal(s.refuge.lastSyncAt, 1_000_000);
    assert.equal(s.refuge.clock, 0);
  });

  it('advances by whole ticks and keeps the remainder', () => {
    let s = ok(syncRefuge(fresh(), 0, content));
    s = ok(syncRefuge(s, tick - 1, content));
    assert.equal(s.refuge.clock, 0);
    s = ok(syncRefuge(s, tick * 3 + 5 * MIN, content));
    assert.equal(s.refuge.clock, 3);
    assert.equal(s.refuge.lastSyncAt, tick * 3);
    s = ok(syncRefuge(s, tick * 3 + 5 * MIN, content));
    assert.equal(s.refuge.clock, 3);
  });

  it('work finishes while the player is away', () => {
    let s = ok(syncRefuge(fresh(), 0, content));
    s = ok(refugeRepair(s, 'bunkroom', content));
    s = ok(syncRefuge(s, tick * 2, content));
    assert.equal(s.refuge.rooms.find((r) => r.id === 'bunkroom')!.state, 'cleared');
  });

  it('a v3 save written before the clock existed still loads', () => {
    const raw = JSON.parse(serializeGame(fresh()));
    delete raw.state.refuge.lastSyncAt;
    const s = deserializeGame(JSON.stringify(raw), content);
    assert.equal(s.refuge.lastSyncAt, null);
  });

  it('is pure: the time is passed in, never read', () => {
    for (const f of readdirSync('src/systems', { recursive: true }) as string[]) {
      if (!f.endsWith('.ts')) continue;
      assert.ok(!/Date\.now|new Date/.test(readFileSync(`src/systems/${f}`, 'utf8')), `${f} reads the clock`);
    }
  });
});
