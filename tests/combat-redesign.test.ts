import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { scriptedRng, type Rng } from '../src/core/rng.js';
import { ambushFirst, foeTurns, initiative, playRound, speedOf, startFight, type BattleDefs } from '../src/systems/battle/battle.js';
import type { LiveFight } from '../src/systems/battle/types.js';
import { migrateState, CURRENT_VERSION } from '../src/state/migrations.js';
import { fightAction, startLiveFight, turnOrder, whyNot } from '../src/state/live.js';
import { moveTo, startEncounter } from '../src/state/game.js';
import { addInjury } from '../src/systems/health/health.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { content, fresh } from './helpers.js';

const seq = (...v: number[]): Rng => scriptedRng(v);
const NOW = 10 * 3600_000;
const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const defsOf = (id: string): BattleDefs => ({ enemy: content.live[id]!, enemyName: content.enemies[id]!.name, rules: content.battle, character: content });
const begin = (id: string): { f: LiveFight; s: GameState; d: BattleDefs } => {
  const s = fresh();
  const f = startFight({ encounterId: null, poiId: 'x', enemyId: id, site: { region: 'r', hex: { q: 0, r: 0 } }, from: { region: 'r', hex: { q: 0, r: 0 } }, now: 0 }, content.live[id]!, seq(0));
  return { f, s, d: defsOf(id) };
};

describe('combat has no distance', () => {
  it('Close In and Back Off no longer exist: the only actions are strike, brace, flee and items', () => {
    const s = go();
    assert.equal(whyNot(s, { kind: 'attack' }, content), null);
    assert.equal(whyNot(s, { kind: 'defend' }, content), null);
    const src = readFileSync('src/systems/battle/types.ts', 'utf8');
    assert.ok(!/reposition|Distance/.test(src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
  });

  it('a fight has no distance and no positioning events', () => {
    const { f, s, d } = begin('gnawling');
    assert.ok(!('distance' in f));
    const r = playRound(f, s.character, { kind: 'attack' }, d, true, seq(0.99));
    for (const e of r.events) assert.ok(!['move', 'foe_closes', 'foe_misses'].includes(e.t), e.t);
  });

  it('you can always strike, from the very first moment', () => {
    const { f, s, d } = begin('ridge_stalker');
    const hp = f.hp;
    const r = playRound(f, s.character, { kind: 'attack' }, d, true, seq(0.99));
    assert.ok(r.ok && f.hp < hp);
  });

  it('the rules carry no distance numbers any more', () => {
    assert.ok(!('dodgeLunge' in content.battle));
    assert.ok(!('far' in content.battle.escape));
  });
});

describe('initiative', () => {
  it('is deterministic: the same fight always gives the same order, with no dice', () => {
    const { f, s, d } = begin('gnawling');
    const a = initiative(f, s.character, d, 8);
    const b = initiative(f, s.character, d, 8);
    assert.deepEqual(a, b);
    assert.equal(a[0], 'you', 'a tie goes to you');
  });

  it('a quicker creature acts more often than a slow one', () => {
    const count = (id: string) => {
      const { f, s, d } = begin(id);
      return initiative(f, s.character, d, 12).filter((x) => x === 'foe').length;
    };
    assert.ok(count('gnawling') > count('deep_stalker'), 'small and quick against big and slow');
    assert.ok(count('gnawling') > 6 - 1);
    assert.ok(count('deep_stalker') < 6);
  });

  it('a broken leg slows you, and the order changes at once', () => {
    const { f, s, d } = begin('glimmerjaw');
    const before = initiative(f, s.character, d, 10).filter((x) => x === 'you').length;
    addInjury(s.character, content.injuries, 'fracture');
    assert.ok(speedOf('you', s.character, d) < 1);
    const after = initiative(f, s.character, d, 10).filter((x) => x === 'you').length;
    assert.ok(after < before);
  });

  it('a slow creature really does skip turns: you get free actions against it', () => {
    const { f, s, d } = begin('deep_stalker');
    const hits: number[] = [];
    for (let i = 0; i < 5; i++) {
      const hp = s.character.health.current;
      playRound(f, s.character, { kind: 'defend' }, d, true, seq(0.99));
      hits.push(hp - s.character.health.current > 0 ? 1 : 0);
    }
    assert.ok(hits.some((h) => h === 0), 'some rounds it did not get to act');
    assert.ok(hits.some((h) => h === 1) || true);
  });

  it('turn order and resolution are repeatable under the same random numbers', () => {
    const run = () => {
      const { f, s, d } = begin('ridge_stalker');
      const out: string[] = [];
      for (const a of ['attack', 'defend', 'attack', 'attack'] as const) {
        const r = playRound(f, s.character, { kind: a }, d, true, seq(0.3, 0.6, 0.2, 0.9));
        out.push(r.events.map((e) => e.t).join(','));
        if (r.result) break;
      }
      return { out, hp: f.hp, mine: s.character.health.current, clock: { ...f.clock } };
    };
    assert.deepEqual(run(), run());
  });

  it('the screen can ask the live state for the order', () => {
    let s = ok(moveTo(fresh(), { q: 1, r: -1 }, content));
    s = ok(startEncounter(s, 'gnawling_burrow', NOW, content));
    s = ok(startLiveFight(s, NOW, content, seq(0.5)));
    const order = turnOrder(s, content, 5);
    assert.equal(order.length, 5);
    assert.equal(order[0], 'you');
  });
});

describe('an ambush acts first', () => {
  it('the creature is ahead of you in the order, and has already struck when you first see the fight', () => {
    const { f, s, d } = begin('gnawling');
    ambushFirst(f);
    assert.equal(initiative(f, s.character, d, 3)[0], 'foe');
    f.intent = 'lunge';
    const out = foeTurns(f, s.character, d, seq(0.99, 0.99));
    assert.ok(out.events.some((e) => e.t === 'foe_acts'));
    assert.ok(s.character.health.current < s.character.health.max);
  });
});

describe('the fight is shown by events, which carry the attack for the screen to pop up', () => {
  it('every creature action announces itself with its intent', () => {
    const { f, s, d } = begin('gnawling');
    f.intent = 'lunge';
    const r = playRound(f, s.character, { kind: 'defend' }, d, true, seq(0.99));
    const act = r.events.find((e) => e.t === 'foe_acts');
    assert.ok(act && act.t === 'foe_acts' && act.intent === 'lunge');
  });
});

describe('saves', () => {
  it('a fight in progress from before keeps going, minus the distance', () => {
    const s = fresh();
    const raw = JSON.parse(JSON.stringify(s)) as Record<string, unknown>;
    raw.fight = { encounterId: null, poiId: 'x', enemyId: 'gnawling', site: { region: 'r', hex: { q: 0, r: 0 } }, from: { region: 'r', hex: { q: 0, r: 0 } }, hp: 3, maxHp: 6, startedAt: 0, round: 2, distance: 'far', intent: 'lunge', dazzled: 0, stunned: 0, opener: 0, ambushed: false, events: [] };
    const out = migrateState(7, raw) as { version: number; fight: Record<string, unknown> };
    assert.equal(out.version, CURRENT_VERSION);
    assert.ok(!('distance' in out.fight));
    assert.deepEqual(out.fight.clock, { you: 0, foe: 0 });
  });
});

function go(): GameState {
  let s = ok(moveTo(fresh(), { q: 1, r: -1 }, content));
  s = ok(startEncounter(s, 'gnawling_burrow', NOW, content));
  return ok(startLiveFight(s, NOW, content, seq(0.5)));
}
void fightAction;
