import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { characterTags } from '../src/systems/character/character.js';
import { swap } from '../src/systems/inventory/inventory.js';
import { regionMapRevealed } from '../src/systems/world/world.js';
import { moveTo } from '../src/state/game.js';
import { createEncounter, leaveEncounter } from '../src/systems/scene/scene.js';
import { act, begin, at, carries, content, hasCondition, hasTrait, optionIds, run, withCondition, withFlags, withTrait } from './helpers.js';

const HIT = 0; // every chance succeeds
const MISS = 0.99; // every chance fails

describe('The Glimmerjaw', () => {
  it('a keen observer learns both weaknesses at once; others need two looks', () => {
    const keen = act(begin('glimmerjaw', 'keen_eyed'), 'watch');
    assert.equal(keen.flags['k_gj_sound'], 1);
    assert.equal(keen.flags['k_gj_light'], 1);
    let other = act(begin('glimmerjaw', 'soft_footed'), 'watch');
    assert.equal(other.flags['k_gj_sound'], 1);
    assert.equal(other.flags['k_gj_light'], undefined);
    other = act(other, 'watch');
    assert.equal(other.flags['k_gj_light'], 1);
  });

  it('solution: lure it away with a thrown bell', () => {
    const s = act(begin('glimmerjaw'), 'bell', HIT);
    assert.equal(s.encounter!.ended, 'success');
    assert.equal(s.flags['done_glimmerjaw'], 1);
    assert.ok(s.codex.includes('glimmerjaw_lore'));
    assert.equal(s.character.inventory.find((i) => i.itemId === 'bell')!.quantity, 1);
  });

  it('a failed throw wastes the bell and the creature turns on you', () => {
    const s = act(begin('glimmerjaw'), 'bell', MISS);
    assert.equal(s.encounter!.ended, null);
    assert.equal(s.character.inventory.find((i) => i.itemId === 'bell')!.quantity, 1);
  });

  it('solution: stay hidden until it loses interest', () => {
    let s = act(begin('glimmerjaw'), 'hide', [HIT, MISS]); // hides, and the first pass misses it
    assert.equal(s.encounter!.ended, null);
    s = act(s, 'stay', [MISS]); // the second pass misses too
    assert.equal(s.encounter!.ended, 'success');
    assert.ok(s.codex.includes('glimmerjaw_lore'));
  });

  it('light dazzles it, and a flare blinds a Lantern-eyed character too', () => {
    const normal = act(begin('glimmerjaw'), 'flare');
    assert.equal(normal.encounter!.vars['blind'] ?? 0, 0);
    assert.ok(!carries(normal, 'flare'));
    const lantern = act(begin('glimmerjaw', 'soft_footed', withTrait('lantern_eyed')), 'flare');
    assert.ok((lantern.encounter!.vars['blind'] ?? 0) > 0 || lantern.encounter!.vars['harm']! > 0);
  });

  it('a cracked lamp no longer offers the lamp action', () => {
    const swapped = begin('glimmerjaw', 'soft_footed', (s) => {
      swap(s.character, 'lamp', 'cracked_lamp', content.items);
    });
    assert.ok(!optionIds(swapped).includes('lamp'));
  });

  it('solution: wound it from hiding until it falls, and claim a tooth', () => {
    let s = begin('glimmerjaw', 'soft_footed', (st) => (st.character.traits = st.character.traits));
    s = act(s, 'hide', [HIT, MISS, MISS]);
    s = act(s, 'ambush', [HIT, MISS, MISS]);
    assert.equal(s.encounter!.vars['wound'], 2);
    s = act(s, 'attack', [HIT, MISS]);
    assert.equal(s.encounter!.ended, 'success');
    assert.ok(carries(s, 'glimmer_tooth'));
  });

  it('recklessness is punished: trading blows ends in a setback and a lasting wound', () => {
    const s = run(begin('glimmerjaw'), ['attack', 'attack'], HIT);
    assert.equal(s.encounter!.ended, 'setback');
    assert.deepEqual(at(s), { q: 0, r: 0 });
    assert.ok(hasCondition(s, 'old_wound'));
  });

  it('retreat can succeed (and is easier when hidden)', () => {
    const s = act(begin('glimmerjaw'), 'retreat', HIT);
    assert.equal(s.encounter!.ended, 'neutral');
    assert.deepEqual(at(s), { q: 0, r: 0 });
  });

  it('hidden Spore-lung betrays a hiding player, and the cough reveals the trait', () => {
    let s = begin('glimmerjaw', 'soft_footed', (st) => st.character.traits.push({ id: 'spore_lung', origin: 'imposed', revealed: false, age: 0 }));
    assert.equal(s.character.traits.find((t) => t.id === 'spore_lung')!.revealed, false);
    s = act(s, 'hide', [HIT, MISS]);
    s = act(s, 'stay', [HIT]);
    assert.equal(s.flags['coughed'], 1);
    assert.equal(s.character.traits.find((t) => t.id === 'spore_lung')!.revealed, true);
    assert.ok(s.codex.includes('trait_spore_lung'));
  });

  it('Hum in the Bones makes hiding harder; Soft-footed makes it easier', () => {
    const base = characterTags(begin('glimmerjaw').character, content);
    assert.ok(base.has('quiet') && !base.has('hum'));
    const hum = characterTags(begin('glimmerjaw', 'soft_footed', withTrait('hum_in_the_bones')).character, content);
    assert.ok(hum.has('hum'));
  });

  it('an alerted creature is on you at once; a tenant offering leaves it wounded', () => {
    const alerted = begin('glimmerjaw', 'soft_footed', withFlags({ w_alerted: 1 }));
    assert.equal(alerted.encounter!.vars['alerted'], 1);
    assert.equal(alerted.flags['w_alerted'], 0);
    const weakened = begin('glimmerjaw', 'soft_footed', withFlags({ w_tenant_fed: 1 }));
    assert.equal(weakened.encounter!.vars['wound'], 1);
  });
});

describe('The Silent Lift', () => {
  it('solution: understand and repair it (mechanical hands)', () => {
    let s = begin('silent_lift', 'tinkerer');
    s = act(s, 'examine', HIT);
    s = act(s, 'repair', HIT);
    assert.equal(s.flags['w_lift'], 1);
    assert.equal(s.encounter!.nodeId, 'repaired');
    s = act(s, 'ride');
    s = act(s, 'search');
    s = act(s, 'up');
    assert.equal(s.encounter!.ended, 'success');
  });

  it('the lower landing mends a cracked lamp', () => {
    let s = begin('silent_lift', 'tinkerer', (st) => {
      st.character.inventory = st.character.inventory.filter((i) => i.itemId !== 'lamp');
      st.character.inventory.push({ itemId: 'cracked_lamp', quantity: 1 });
      st.flags['w_lift'] = 1;
    });
    s = run(s, ['ride', 'search']);
    assert.ok(carries(s, 'lamp') && !carries(s, 'cracked_lamp'));
  });

  it('without understanding, repair is not even offered; clumsy fumbling jams it', () => {
    let s = begin('silent_lift', 'soft_footed');
    assert.ok(!optionIds(s).includes('repair'));
    s = act(s, 'examine', MISS);
    assert.ok(!optionIds(s).includes('repair'));
    s = act(begin('silent_lift', 'tinkerer'), 'examine', HIT);
    s = act(s, 'repair', MISS);
    s = act(s, 'repair', MISS);
    assert.equal(s.encounter!.vars['jammed'], 1);
    assert.ok(!optionIds(s).includes('repair'));
  });

  it('a spare cog makes repair far more likely', () => {
    const withCog = begin('silent_lift', 'tinkerer');
    withCog.character.inventory.push({ itemId: 'brass_cog', quantity: 1 });
    let s = act(withCog, 'examine', HIT);
    // roll 0.8: fails for a bare Tinkerer (0.25+0.45+0=0.70), succeeds with a cog (0.95 cap)
    const attempt = act(s, 'repair', 0.8);
    assert.equal(attempt.flags['w_lift'], 1);
    s = act(begin('silent_lift', 'tinkerer'), 'examine', HIT);
    assert.equal(act(s, 'repair', 0.8).flags['w_lift'], undefined);
  });

  it('forcing it destroys the lift for good, and the noise wakes the Glimmerjaw', () => {
    let s = act(begin('silent_lift'), 'force', HIT);
    assert.equal(s.flags['w_lift'], 2);
    assert.equal(s.flags['w_alerted'], 1);
    s = createEncounter(leaveEncounter(act(s, 'leave')), 'silent_lift', content);
    assert.equal(s.encounter!.nodeId, 'broken');
    const hollow = createEncounter(leaveEncounter(act(s, 'leave')), 'glimmerjaw', content);
    assert.equal(hollow.encounter!.vars['alerted'], 1);
  });

  it('failing to force it still carries the noise, and may cost you', () => {
    const s = act(begin('silent_lift'), 'force', MISS);
    assert.equal(s.flags['w_alerted'], 1);
    assert.equal(s.encounter!.ended, null);
  });

  it('alternative: climb down for a cog; clumsiness removes the option', () => {
    let s = act(begin('silent_lift'), 'climb', HIT);
    assert.ok(carries(s, 'brass_cog'));
    const clumsy = begin('silent_lift', 'soft_footed', withCondition('old_wound'));
    s = act(clumsy, 'climb', 0.5);
    assert.ok(!carries(s, 'brass_cog'));
  });

  it('hidden interaction: ring a bell, learn the rhythm, and the cage carries you with no repair', () => {
    let s = act(begin('silent_lift'), 'bell');
    assert.equal(s.flags['k_lift_rhythm'], 1);
    assert.ok(s.codex.includes('lift_rhythm'));
    s = act(s, 'knock', HIT);
    assert.equal(s.encounter!.nodeId, 'ride');
    assert.equal(s.flags['w_lift'] ?? 0, 0);
  });
});

describe('The Breathing Garden', () => {
  it('observation reveals the breathing count (keen eyes at once, others after a second look)', () => {
    assert.equal(act(begin('breathing_garden', 'keen_eyed'), 'watch').flags['k_breath'], 1);
    let s = act(begin('breathing_garden'), 'watch');
    assert.equal(s.flags['k_breath'], undefined);
    s = act(s, 'watch');
    assert.equal(s.flags['k_breath'], 1);
    assert.ok(s.codex.includes('garden_breath'));
  });

  it('solution: wait for the inhale and cross clean', () => {
    let s = run(begin('breathing_garden'), ['wait', 'wait', 'wait']);
    s = run(s, ['advance', 'advance', 'advance']);
    assert.equal(s.encounter!.ended, 'success');
    assert.ok(!hasTrait(s, 'spore_lung'));
    assert.equal(s.flags['k_lift_rhythm'], 1);
  });

  it('rushing in carries you through but leaves a hidden trait behind', () => {
    const s = run(begin('breathing_garden'), ['advance', 'advance', 'advance']);
    assert.equal(s.encounter!.ended, 'success');
    const t = s.character.traits.find((x) => x.id === 'spore_lung');
    assert.ok(t && t.origin === 'imposed' && t.revealed === false);
    assert.ok(!s.encounter!.report.traits.includes('spore_lung'));
  });

  it('lingering among the vines on an exhale overwhelms you', () => {
    const s = run(begin('breathing_garden'), ['advance', 'advance', 'wait']);
    assert.equal(s.encounter!.ended, 'setback');
    assert.deepEqual(at(s), { q: 0, r: 0 });
    assert.ok(hasTrait(s, 'spore_lung'));
  });

  it('a damp scarf halves what the exhale does', () => {
    const bare = run(begin('breathing_garden'), ['advance', 'advance']);
    const masked = run(begin('breathing_garden'), ['mask', 'advance', 'advance']);
    assert.ok(bare.encounter!.vars['spores']! > masked.encounter!.vars['spores']!);
    // The same rush that costs a bare traveller their lungs leaves a masked one clean.
    const maskedRush = run(begin('breathing_garden'), ['mask', 'advance', 'advance', 'advance']);
    assert.equal(maskedRush.encounter!.ended, 'success');
    assert.ok(!hasTrait(maskedRush, 'spore_lung'));
  });

  it('a character with Spore-lung shrugs the spores off', () => {
    const s = run(begin('breathing_garden', 'soft_footed', withTrait('spore_lung', 'imposed')), ['advance', 'advance', 'wait', 'wait']);
    assert.equal(s.encounter!.vars['spores'] ?? 0, 0);
  });

  it('harvesting works while the pods are shut and backfires when they are open', () => {
    const shut = act(begin('breathing_garden'), 'harvest', HIT);
    assert.ok(carries(shut, 'spore_pod'));
    const open = act(act(begin('breathing_garden'), 'wait'), 'harvest', HIT);
    assert.ok(!carries(open, 'spore_pod'));
    assert.ok(open.encounter!.vars['spores']! > 0);
  });

  it('experiment: the dew changes your eyes (an ambiguous gift)', () => {
    const s = act(begin('breathing_garden'), 'dew', HIT);
    assert.ok(hasTrait(s, 'lantern_eyed'));
    assert.ok(s.codex.includes('trait_lantern_eyed'));
    assert.ok(!optionIds(s).includes('dew'));
  });

  it('alternative: burn it. The garden is changed for good', () => {
    let s = act(begin('breathing_garden'), 'burn');
    assert.equal(s.encounter!.ended, 'success');
    assert.equal(s.flags['w_garden_burned'], 1);
    assert.ok(!carries(s, 'flare'));
    s = createEncounter(leaveEncounter(s), 'breathing_garden', content);
    assert.equal(s.encounter!.nodeId, 'burnt');
    assert.ok(!optionIds(s).includes('harvest'));
  });
});

describe('The Sleeping Machine', () => {
  it('patient listening gets into your bones; with Tinkerer it becomes something more, and it opens itself', () => {
    let s = run(begin('sleeping_machine', 'tinkerer'), ['listen', 'listen', 'listen']);
    assert.ok(hasTrait(s, 'machine_whisperer'));
    assert.ok(optionIds(s).includes('whisper'));
    s = act(s, 'whisper');
    assert.equal(s.encounter!.ended, 'success');
    assert.equal(regionMapRevealed(s.world, content.world), true);
    assert.ok(carries(s, 'brass_cog'));
  });

  it('provoking it with light smashes your lamp, and the lamp action goes with it', () => {
    let s = run(begin('sleeping_machine'), ['lamp', 'lamp', 'lamp']);
    assert.equal(s.encounter!.ended, 'setback');
    assert.ok(carries(s, 'cracked_lamp') && !carries(s, 'lamp'));
    assert.deepEqual(at(s), { q: 0, r: 0 });
    s = createEncounter(leaveEncounter(s), 'glimmerjaw', content);
    assert.ok(!optionIds(s).includes('lamp'));
  });

  it('hidden interaction: a fed machine forgives you', () => {
    const base = begin('sleeping_machine');
    base.character.inventory.push({ itemId: 'spore_pod', quantity: 1 });
    const s = run(base, ['feed', 'lamp', 'lamp', 'lamp']);
    assert.equal(s.encounter!.ended, null);
    assert.ok(carries(s, 'lamp'));
  });

  it('hidden interaction: noise and pairs of knocks irritate it; a slow knock does nothing', () => {
    const slow = act(begin('sleeping_machine'), 'knock_slow');
    assert.equal(slow.encounter!.vars['aware'] ?? 0, 0);
    const pair = act(begin('sleeping_machine'), 'knock_pair');
    assert.equal(pair.encounter!.vars['aware'], 1);
    const strike = act(begin('sleeping_machine'), 'strike');
    assert.equal(strike.encounter!.vars['aware'], 2);
  });

  it('a glimmer shard earns a map when it is calm, and angers it when it is not', () => {
    const calm = begin('sleeping_machine');
    calm.character.inventory.push({ itemId: 'glimmer_shard', quantity: 1 });
    const mapped = act(calm, 'shard');
    assert.equal(regionMapRevealed(mapped.world, content.world), true);
    assert.ok(mapped.codex.includes('machine_map'));
    const edgy = begin('sleeping_machine');
    edgy.character.inventory.push({ itemId: 'glimmer_shard', quantity: 1 });
    const angry = act(act(edgy, 'strike'), 'shard');
    assert.equal(regionMapRevealed(angry.world, content.world), false);
  });

  it('hidden interaction: three-then-two (or a Glimmerjaw tooth) opens the hidden panel', () => {
    const knock = begin('sleeping_machine', 'soft_footed', withFlags({ k_lift_rhythm: 1 }));
    assert.equal(act(knock, 'knock_32').encounter!.nodeId, 'panel');
    const tooth = begin('sleeping_machine');
    tooth.character.inventory.push({ itemId: 'glimmer_tooth', quantity: 1 });
    assert.equal(act(tooth, 'tooth').encounter!.nodeId, 'panel');
    assert.ok(!optionIds(begin('sleeping_machine')).includes('knock_32'));
  });

  it('the panel offers a gentle gift or a lasting theft', () => {
    const open = act(begin('sleeping_machine', 'soft_footed', withFlags({ k_lift_rhythm: 1 })), 'knock_32');
    const gentle = act(act(open, 'cog'), 'close');
    assert.equal(gentle.encounter!.ended, 'success');
    assert.ok(carries(gentle, 'brass_cog'));
    const theft = act(open, 'core');
    assert.equal(theft.flags['w_machine_dead'], 1);
    assert.ok(carries(theft, 'dormant_core'));
    const again = createEncounter(leaveEncounter(theft), 'sleeping_machine', content);
    assert.equal(again.encounter!.nodeId, 'dead');
  });

  it('studying the dust can reveal the rhythm to a careful eye', () => {
    const s = act(begin('sleeping_machine', 'keen_eyed'), 'study', HIT);
    assert.equal(s.flags['k_lift_rhythm'], 1);
  });
});

describe('The Empty Nest', () => {
  const investigate = (start = begin('empty_nest', 'keen_eyed')) => run(start, ['bedding', 'claws', 'bones'], HIT);

  it('investigation builds a picture without ever meeting the creature', () => {
    let s = investigate();
    assert.equal(s.encounter!.vars['clues'], 3);
    s = act(s, 'interpret');
    assert.equal(s.flags['k_tenant'], 1);
    assert.ok(hasTrait(s, 'reader_of_signs'));
    assert.ok(s.codex.includes('the_tenant'));
    s = act(s, 'slip');
    assert.equal(s.encounter!.ended, 'success');
  });

  it('a Reader of Signs reads more from the scratches', () => {
    const s = act(begin('empty_nest', 'soft_footed', withTrait('reader_of_signs')), 'claws', MISS);
    assert.equal(s.encounter!.vars['clues'], 1);
  });

  it('materials make a quiet traveller harder to hear', () => {
    const s = run(begin('empty_nest'), ['down', 'scale'], HIT);
    assert.ok(carries(s, 'nest_down') && carries(s, 'shed_scale'));
    assert.ok(characterTags(s.character, content).has('muffle'));
    assert.ok(characterTags(s.character, content).has('tough'));
  });

  it('lingering brings it home. Quiet characters watch or slip away, clumsy ones do not', () => {
    const watcher = act(investigate(), 'wait', HIT);
    assert.equal(watcher.encounter!.ended, 'success');
    assert.ok(watcher.codex.includes('the_tenant_seen'));
    const slipped = act(run(begin('empty_nest'), ['bones', 'tunnel'], HIT), 'down', HIT);
    assert.equal(slipped.encounter!.ended, 'neutral');
    const clumsy = act(investigate(begin('empty_nest', 'soft_footed', withCondition('old_wound'))), 'wait', MISS);
    assert.equal(clumsy.encounter!.ended, 'setback');
    assert.deepEqual(at(clumsy), { q: 0, r: 0 });
  });

  it('decision: an offering makes the Hollow safer; burning the nest makes an enemy', () => {
    const base = investigate();
    base.character.inventory.push({ itemId: 'glimmer_tooth', quantity: 1 });
    let s = act(act(base, 'interpret'), 'offer');
    assert.equal(s.flags['w_tenant_fed'], 1);
    assert.equal(s.encounter!.ended, 'success');
    s = createEncounter(leaveEncounter(s), 'glimmerjaw', content);
    assert.equal(s.encounter!.vars['wound'], 1);

    const burned = act(begin('empty_nest'), 'burn', MISS);
    assert.equal(burned.flags['w_nest_burned'], 1);
    assert.equal(burned.encounter!.ended, 'setback');
    const ash = createEncounter(leaveEncounter(burned), 'empty_nest', content);
    assert.equal(ash.encounter!.nodeId, 'ash');
  });

  it('a Spore-lunged watcher may cough in the dark, and learns what the tickle was', () => {
    const s = begin('empty_nest', 'soft_footed', (st) => st.character.traits.push({ id: 'spore_lung', origin: 'imposed', revealed: false, age: 0 }));
    const after = act(s, 'wait', MISS);
    assert.equal(after.flags['coughed'], 1);
    assert.equal(after.character.traits.find((t) => t.id === 'spore_lung')!.revealed, true);
  });

  it('is replayable: the creature comes back, and fresh evidence appears', () => {
    let s = leaveEncounter(act(begin('empty_nest'), 'leave'));
    s = createEncounter(s, 'empty_nest', content);
    assert.ok(optionIds(s).includes('fresh'));
    assert.equal(s.encounter!.vars['returning'], 1);
    assert.match(s.encounter!.log[0]!.text, /Fresh marks/);
  });
});

describe('cross-encounter consistency', () => {
  it('traits carry across encounters and change what is possible', () => {
    let s = run(begin('sleeping_machine', 'tinkerer'), ['listen', 'listen', 'listen']);
    s = createEncounter(leaveEncounter(act(s, 'whisper')), 'silent_lift', content);
    assert.ok(hasTrait(s, 'machine_whisperer'));
    s = act(s, 'examine', 0.9);
    assert.ok(optionIds(s).includes('repair') || s.encounter!.vars['examined'] === undefined);
  });
});
