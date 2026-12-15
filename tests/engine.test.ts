import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { validateContent } from '../src/content/validate.js';
import { buildContent } from '../src/content/index.js';
import { check, probability, type EvalCtx } from '../src/systems/scene/conditions.js';
import { characterTags } from '../src/systems/character/character.js';
import { take } from '../src/systems/inventory/inventory.js';
import { moveTo, newGame, sceneAvailable, visitPoi } from '../src/state/game.js';
import { deserializeGame, loadGame, SaveError, serializeGame } from '../src/state/persistence.js';
import { createRng } from '../src/core/rng.js';
import { availableOptions, choose, createEncounter, leaveEncounter, situation } from '../src/systems/scene/scene.js';
import { act, begin, at, carries, content, fresh, hasCondition, hasTrait, optionIds, run, withCondition, withTrait } from './helpers.js';

const ctx = (s = fresh(), vars: Record<string, number> = {}): EvalCtx => ({ state: s, content, vars });

describe('content validation', () => {
  it('shipped content is valid', () => assert.deepEqual(validateContent(content), []));

  it('catches malformed content', () => {
    const c = structuredClone(buildContent());
    const lift = c.encounters['silent_lift']!;
    lift.nodes['landing']!.options[0]!.outcomes[0]!.goto = 'nowhere';
    lift.nodes['landing']!.options[1]!.outcomes = [{ when: [{ flag: 'x' }], text: 'conditional only' }];
    lift.nodes['landing']!.options[2]!.outcomes[0]!.fx = [{ op: 'give', item: 'ghost' }];
    c.traits['soft_footed']!.evolves = [{ with: 'ghost', into: 'tinkerer', text: '' }];
    c.world.regions[0]!.hexes.push({ coord: { q: 0, r: 4 }, name: 'Bad', description: '', location: { id: 'bad', pois: [{ id: 'bad_poi', name: 'x', description: '', kind: 'encounter', encounterId: 'ghost' }] } });
    const problems = validateContent(c).join('\n');
    assert.match(problems, /unknown node "nowhere"/);
    assert.match(problems, /last outcome must be unconditional/);
    assert.match(problems, /unknown item "ghost"/);
    assert.match(problems, /evolves via unknown trait/);
    assert.match(problems, /unknown encounter/);
    assert.match(problems, /cannot be reached/);
  });

  it('every trait has a codex entry and every encounter has an unconditional start', () => {
    for (const id of Object.keys(content.traits)) assert.ok(content.codex[`trait_${id}`]);
    for (const d of Object.values(content.encounters)) assert.equal(d.starts.at(-1)!.when, undefined);
  });
});

describe('conditions and tags', () => {
  it('tags come from both traits and carried items', () => {
    const tags = characterTags(fresh('soft_footed').character, content);
    for (const t of ['quiet', 'blade', 'force', 'climb', 'lamp', 'noisemaker', 'cloth']) assert.ok(tags.has(t), t);
    assert.ok(!tags.has('observant'));
  });

  it('a lost item takes its tag with it', () => {
    const s = begin('sleeping_machine');
    assert.ok(characterTags(s.character, content).has('lamp'));
    take(s.character, 'lamp');
    assert.ok(!characterTags(s.character, content).has('lamp'));
  });

  it('evaluates flags, vars, not and any', () => {
    const s = fresh();
    s.flags['k'] = 2;
    const c = ctx(s, { a: 3 });
    assert.ok(check({ flag: 'k' }, c) && check({ flag: 'k', min: 2, max: 2 }, c));
    assert.ok(!check({ flag: 'k', min: 3 }, c) && !check({ flag: 'zzz' }, c));
    assert.ok(check({ var: 'a', min: 3 }, c) && !check({ var: 'a', min: 4 }, c));
    assert.ok(check({ var: 'unset', min: 0, max: 0 }, c));
    assert.ok(check({ not: { flag: 'zzz' } }, c));
    assert.ok(check({ any: [{ flag: 'zzz' }, { tag: 'quiet' }] }, c));
    assert.ok(!check({ any: [{ flag: 'zzz' }, { tag: 'nope' }] }, c));
  });

  it('probability applies modifiers and never reaches certainty', () => {
    const c = ctx();
    assert.equal(probability({ base: 0.5, mods: [{ when: { tag: 'quiet' }, add: 0.2 }] }, c), 0.7);
    assert.equal(probability({ base: 0.5, mods: [{ when: { tag: 'nope' }, add: 0.2 }] }, c), 0.5);
    assert.equal(probability({ base: 2 }, c), 0.95);
    assert.equal(probability({ base: -1 }, c), 0.05);
  });
});

describe('traits', () => {
  it('the chosen starting trait is selected, revealed, and recorded in the codex', () => {
    const s = fresh('keen_eyed');
    assert.deepEqual(s.character.traits.map((t) => [t.id, t.origin, t.revealed]), [['keen_eyed', 'selected', true]]);
    assert.ok(s.codex.includes('trait_keen_eyed'));
    assert.throws(() => newGame(1, 'old_wound', content), /not a starting trait/);
  });

  it('imposed hidden traits act immediately but stay unknown until their discovery condition holds', () => {
    const s = begin('glimmerjaw', 'soft_footed', (st) => st.character.traits.push({ id: 'spore_lung', origin: 'imposed', revealed: false, age: 0 }));
    assert.ok(characterTags(s.character, content).has('spore_cough'));
    assert.equal(s.character.traits.find((t) => t.id === 'spore_lung')!.revealed, false);
    assert.ok(!s.codex.includes('trait_spore_lung'));
  });

  it('interacting traits evolve into a new one', () => {
    let s = begin('sleeping_machine', 'tinkerer');
    s = run(s, ['listen', 'listen', 'listen']);
    assert.ok(hasTrait(s, 'machine_whisperer'));
    assert.ok(!hasTrait(s, 'tinkerer') && !hasTrait(s, 'hum_in_the_bones'));
    assert.ok(s.codex.includes('trait_machine_whisperer'));
    assert.deepEqual(s.encounter!.report.traits.includes('machine_whisperer'), true);
  });

  it('without the partner trait there is no evolution', () => {
    const s = run(begin('sleeping_machine', 'soft_footed'), ['listen', 'listen', 'listen']);
    assert.ok(hasTrait(s, 'hum_in_the_bones') && !hasTrait(s, 'machine_whisperer'));
  });

  it('a trait is never added twice', () => {
    let s = begin('silent_lift', 'tinkerer');
    s = run(s, ['examine', 'repair']);
    assert.equal(s.character.traits.filter((t) => t.id === 'tinkerer').length, 1);
  });

  it('wounds fade after a couple of further encounters', () => {
    let s = begin('silent_lift'); // the wound is gained during this encounter
    withCondition('old_wound')(s);
    assert.ok(hasCondition(s, 'old_wound'));
    s = createEncounter(leaveEncounter(run(s, ['leave'])), 'silent_lift', content);
    assert.ok(hasCondition(s, 'old_wound'));
    s = createEncounter(leaveEncounter(run(s, ['leave'])), 'silent_lift', content);
    assert.ok(!hasCondition(s, 'old_wound'));
    assert.match(s.encounter!.log[0]!.text, /ache has gone/);
  });
});

describe('codex', () => {
  it('records a discovery once and reports it', () => {
    let s = begin('silent_lift', 'tinkerer');
    s = act(s, 'examine');
    assert.ok(s.codex.includes('silent_lift'));
    assert.ok(s.encounter!.report.codex.includes('silent_lift'));
    const before = s.codex.length;
    s = createEncounter(leaveEncounter(run(s, ['leave'])), 'silent_lift', content);
    s = act(s, 'examine');
    assert.equal(s.codex.length, before);
  });

  it('survives a new expedition', () => {
    const s = begin('sleeping_machine');
    assert.ok(s.codex.includes('sleeping_machine'));
    const next = newGame(9, 'keen_eyed', content, s.codex);
    assert.ok(next.codex.includes('sleeping_machine'));
    assert.deepEqual(next.flags, {});
  });

  it('nothing the player reads contains numbers or percentages', () => {
    const texts = [
      ...Object.values(content.traits).flatMap((t) => [t.name, t.description, t.note]),
      ...Object.values(content.items).flatMap((i) => [i.name, i.description]),
      ...Object.values(content.codex).flatMap((c) => [c.title, c.note]),
      ...Object.values(content.encounters).flatMap((e) => Object.values(e.nodes).flatMap((n) => [n.intro, ...(n.state ?? []).map((v) => v.text), ...n.options.flatMap((o) => [o.label, ...o.outcomes.map((x) => x.text)])])),
    ];
    for (const text of texts) assert.ok(!/[0-9%]/.test(text), text);
  });

  it('presents entries as field notes with titles and categories', () => {
    for (const e of Object.values(content.codex)) {
      assert.ok(e.title && e.note.length > 30, e.id);
      assert.ok(['creature', 'phenomenon', 'technology', 'place', 'trait', 'condition'].includes(e.category));
    }
  });
});

describe('scene engine', () => {
  it('rejects options that are not offered and leaves state untouched', () => {
    const s = begin('glimmerjaw');
    const r = choose(s, 'ambush', content);
    assert.equal(r.ok, false);
    assert.equal(JSON.stringify(r.state), JSON.stringify(s));
    assert.equal(choose(s, 'nonsense', content).ok, false);
  });

  it('does not mutate the state it is given', () => {
    const s = begin('glimmerjaw');
    const snapshot = JSON.stringify(s);
    act(s, 'watch');
    assert.equal(JSON.stringify(s), snapshot);
  });

  it('once-only options disappear after use', () => {
    const s = act(begin('silent_lift'), 'pebble');
    assert.ok(!optionIds(s).includes('pebble'));
  });

  it('options respond to what you carry and who you are', () => {
    const s = begin('glimmerjaw');
    assert.ok(optionIds(s).includes('flare') && optionIds(s).includes('lamp'));
    const noFlare = begin('glimmerjaw', 'soft_footed', (st) => (st.character.inventory = st.character.inventory.filter((i) => i.itemId !== 'flare')));
    assert.ok(!optionIds(noFlare).includes('flare'));
  });

  it('situation lines follow the hidden state', () => {
    let s = begin('glimmerjaw');
    assert.match(situation(s, content).join(' '), /hangs from the ceiling/);
    s = act(s, 'lamp');
    assert.match(situation(s, content).join(' '), /claws at its own eyes/);
  });

  it('is deterministic for the same seed and choices', () => {
    const play = () => {
      let s = begin('glimmerjaw');
      for (const id of ['watch', 'hide', 'stay', 'retreat']) {
        const r = choose(s, id, content);
        if (r.ok) s = r.state;
      }
      return JSON.stringify(s);
    };
    assert.equal(play(), play());
  });

  it('rng state is carried in the game state', () => {
    const s = begin('glimmerjaw');
    const r = choose(s, 'hide', content);
    assert.ok(r.ok && r.state.rngState !== s.rngState);
    assert.equal(createRng(s.rngState).next(), createRng(s.rngState).next());
  });

  it('an ended encounter offers nothing, and leaving clears it', () => {
    const s = run(begin('silent_lift'), ['leave']);
    assert.equal(s.encounter!.ended, 'neutral');
    assert.deepEqual(optionIds(s), []);
    assert.equal(leaveEncounter(s).encounter, null);
    assert.equal(choose(s, 'leave', content).ok, false);
  });
});

describe('exploration', () => {
  it('moves between adjacent hexes and refuses everything else', () => {
    const s = fresh();
    assert.equal(moveTo(s, { q: 5, r: 5 }, content).ok, false);
    assert.equal(moveTo(s, { q: 2, r: 0 }, content).ok, false);
    const r = moveTo(s, { q: 1, r: -1 }, content);
    assert.ok(r.ok);
    assert.deepEqual(at(r.state), { q: 1, r: -1 });
  });

  it('first entry to a hex with a scene starts it; later entries wait for the player', () => {
    const r = moveTo(fresh(), { q: 0, r: -1 }, content);
    assert.ok(r.ok && r.state.encounter?.defId === 'glimmerjaw');
    const left = leaveEncounter(run(r.state, ['retreat']));
    assert.deepEqual(at(left), { q: 0, r: 0 });
    const back = moveTo(left, { q: 0, r: -1 }, content);
    assert.ok(back.ok && back.state.encounter === null);
    assert.ok(sceneAvailable(back.state, content));
    const again = visitPoi(back.state, 'the_hollow', content);
    assert.ok(again.ok && again.state.encounter?.defId === 'glimmerjaw');
  });

  it('cannot walk away from an unresolved encounter', () => {
    const r = moveTo(begin('glimmerjaw'), { q: 0, r: 0 }, content);
    assert.equal(r.ok, false);
  });

  it('a hex without a scene can hold a one-time find', () => {
    const r = moveTo(fresh(), { q: 1, r: -1 }, content);
    assert.ok(r.ok && carries(r.state, 'glimmer_shard') && r.state.note);
    const home = moveTo(r.state, { q: 0, r: 0 }, content);
    assert.ok(home.ok);
    const again = moveTo(home.state, { q: 1, r: -1 }, content);
    assert.ok(again.ok);
    assert.equal(again.ok && again.state.character.inventory.find((i) => i.itemId === 'glimmer_shard')!.quantity, 1);
  });

  it('a solved until-success scene is not offered again', () => {
    const s = fresh();
    s.flags['done_glimmerjaw'] = 1;
    s.world.position.hex = { q: 0, r: -1 };
    assert.equal(sceneAvailable(s, content), false);
  });
});

describe('persistence', () => {
  it('round-trips a fresh game and a game mid-encounter exactly', () => {
    const a = fresh('keen_eyed', 5);
    assert.deepEqual(deserializeGame(serializeGame(a), content), a);
    const b = run(begin('glimmerjaw'), ['watch', 'hide'], 0.99);
    assert.deepEqual(deserializeGame(serializeGame(b), content), b);
  });

  it('a loaded game plays out identically to one never saved', () => {
    const start = begin('glimmerjaw');
    const go = (save: boolean) => {
      let s = start;
      for (const id of ['watch', 'hide', 'stay', 'retreat']) {
        if (save) s = deserializeGame(serializeGame(s), content);
        const r = choose(s, id, content);
        if (r.ok) s = r.state;
      }
      return JSON.stringify(s);
    };
    assert.equal(go(false), go(true));
  });

  it('rejects malformed saves and unsupported versions', () => {
    assert.throws(() => deserializeGame('nope', content), SaveError);
    assert.throws(() => deserializeGame(JSON.stringify({ version: 1, state: {} }), content), SaveError);
    assert.throws(() => deserializeGame(JSON.stringify({ format: 'underdeep-save', version: 99, state: {} }), content), /newer version/);
    assert.throws(() => deserializeGame(JSON.stringify({ version: 2, state: {} }), content), SaveError);
    assert.throws(() => deserializeGame(JSON.stringify({ version: 3, state: {} }), content), /not an Underdeep save/);
  });

  it('drops content the game no longer knows, and says so, instead of refusing the save', () => {
    const bad = JSON.parse(serializeGame(fresh()));
    bad.state.character.traits.push({ id: 'ghost', origin: 'acquired', revealed: true, age: 0 });
    bad.state.character.inventory.push({ itemId: 'ghost_item', quantity: 1 });
    bad.state.codex.push('ghost_entry');
    const { state, report } = loadGame(JSON.stringify(bad), content);
    assert.ok(!hasTrait(state, 'ghost'));
    assert.deepEqual(report.dropped.sort(), ['codex ghost_entry', 'item ghost_item', 'trait ghost']);
    const bad2 = JSON.parse(serializeGame(begin('glimmerjaw')));
    bad2.state.encounter.nodeId = 'nowhere';
    const r2 = loadGame(JSON.stringify(bad2), content);
    assert.equal(r2.state.encounter, null);
    assert.ok(r2.report.dropped.includes('encounter glimmerjaw'));
    const bad3 = JSON.parse(serializeGame(fresh()));
    bad3.state.world.position.hex = { q: 40, r: 40 };
    const r3 = loadGame(JSON.stringify(bad3), content);
    assert.deepEqual(at(r3.state), { q: 0, r: 0 });
    assert.ok(r3.report.repaired.includes('position'));
  });

});
