// Bots are simulated explorers for beta testing: they must behave like people, share the real world and
// Refuge, and be controllable only from the owner's menu.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { refugeBuild, syncRefuge } from '../src/state/game.js';
import { addBots, removeBots, skipTime, wakeBots } from '../src/state/sim.js';
import { deserializeGame, serializeGame } from '../src/state/persistence.js';
import type { GameState, StepResult } from '../src/state/types.js';
import { BOT_SEARCH_COOLDOWN_MS, act, nextDue, pause } from '../src/systems/bots/bots.js';
import { createRng } from '../src/core/rng.js';
import { ownerFromAddress } from '../src/ui/admin.js';
import { content, fresh } from './helpers.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const T0 = Date.UTC(2026, 5, 1, 9, 0);
const ok = (r: StepResult): GameState => {
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.state;
};
const defs = { refuge: content.refuge, world: content.world };

const started = (bots: number): GameState => {
  let s = ok(syncRefuge(fresh(), T0, content));
  s = ok(addBots(s, bots, T0));
  return s;
};

describe('bots behave like people', () => {
  it('start with nothing, and are only added from the owner tools', () => {
    assert.deepEqual(fresh().bots.list, []);
    const s = started(3);
    assert.equal(s.bots.list.length, 3);
    assert.equal(new Set(s.bots.list.map((b) => b.name)).size, 3, 'each has a name of their own');
    assert.ok(s.bots.list.every((b) => b.nextAt > T0 && b.nextAt <= T0 + 30 * MIN), 'nobody acts the instant they arrive');
  });

  it('nothing happens before a bot is due', () => {
    const s = started(2);
    const later = ok(syncRefuge(s, T0 + MIN, content));
    assert.deepEqual(later.bots.log, []);
    assert.deepEqual(later.bots.list.map((b) => b.nextAt), s.bots.list.map((b) => b.nextAt));
  });

  it('pauses are human-sized: never shorter than four minutes, and sometimes hours long', () => {
    const rng = createRng(7);
    const gaps = Array.from({ length: 400 }, () => pause(rng));
    assert.ok(gaps.every((g) => g >= 4 * MIN));
    assert.ok(gaps.some((g) => g >= 90 * MIN), 'they wander off for a while now and then');
    assert.ok(gaps.filter((g) => g < 46 * MIN).length > 250, 'but mostly act within the hour');
  });

  it('after every action a bot waits before the next, and their gaps vary', () => {
    const s = started(1);
    const bot = s.bots.list[0]!;
    const gaps: number[] = [];
    for (let i = 0; i < 40; i++) {
      const at = bot.nextAt;
      act(s.bots, bot, s, defs);
      gaps.push(bot.nextAt - at);
    }
    assert.ok(gaps.every((g) => g >= 4 * MIN), `shortest gap ${Math.min(...gaps) / MIN} min`);
    assert.ok(new Set(gaps).size > 10, 'the timing is not a metronome');
  });

  it('never search a hex within two hours of its last search, whoever searched it', () => {
    const s = started(4);
    let guard = 0;
    for (;;) {
      const bot = nextDue(s.bots, T0 + 72 * HOUR);
      if (!bot || guard++ > 3000) break;
      const before = { ...(s.world.searchedAt ?? {}) };
      act(s.bots, bot, s, defs);
      for (const [k, at] of Object.entries(s.world.searchedAt ?? {})) {
        const prev = before[k];
        if (prev !== undefined && at !== prev) assert.ok(at - prev >= BOT_SEARCH_COOLDOWN_MS, `${k} searched again after ${(at - prev) / MIN} min`);
      }
    }
    assert.ok(Object.keys(s.world.searchedAt ?? {}).length > 0, 'they did search');
  });

  it('their searches use the shared world, and what they find goes into the Entrepôt', () => {
    let s = started(3);
    s = ok(syncRefuge(s, T0 + 48 * HOUR, content));
    assert.ok(Object.keys(s.world.searched).length > 0);
    assert.ok(s.bots.log.some((e) => /set out/.test(e.text)));
    assert.ok(s.bots.log.some((e) => /came back/.test(e.text)));
    assert.ok(s.refuge.storage.length > 0, 'something was brought home');
    assert.deepEqual(s.refuge.discoveries.filter((d) => !fresh().refuge.discoveries.includes(d)), [], 'a bot finding something does not unlock the player\'s research');
  });

  it('garrison and speed up construction, so a building finishes sooner than the same wait alone', () => {
    const build = (bots: number): GameState => {
      let s = ok(syncRefuge(fresh(), T0, content));
      s = ok(refugeBuild(s, 'foundry', content));
      if (bots) s = ok(addBots(s, bots, T0));
      return ok(syncRefuge(s, T0 + 6 * HOUR, content));
    };
    const alone = build(0).refuge.buildings.find((b) => b.id === 'foundry')!;
    const crew = build(4).refuge.buildings.find((b) => b.id === 'foundry')!;
    assert.ok(crew.progress > alone.progress || crew.state === 'built', `crew ${crew.state}/${crew.progress}, alone ${alone.state}/${alone.progress}`);
  });

  it('compete for the four infirmary beds: no more than four at once, and nobody is in two places', () => {
    let s = started(8);
    for (const b of s.bots.list) b.hurtUntil = T0 + 10 * HOUR;
    s = ok(wakeBots(s, T0 + HOUR));
    s = ok(syncRefuge(s, T0 + 2 * HOUR, content));
    assert.ok(s.refuge.beds.length <= 4);
    assert.equal(new Set(s.refuge.beds).size, s.refuge.beds.length, 'one person, one bed');
    assert.ok(s.bots.log.some((e) => /waiting for a bed/.test(e.text)), 'the rest wait');
    for (const b of s.refuge.buildings) assert.ok(b.garrison.length <= (content.refuge.buildings[b.id]?.slots ?? 0) || b.garrison.length === 0);
    const posted = s.refuge.buildings.flatMap((b) => b.garrison);
    assert.equal(new Set(posted).size, posted.length, 'nobody is stationed in two places');
  });

  it('are deterministic and survive saving', () => {
    const run = (): GameState => ok(syncRefuge(started(3), T0 + 24 * HOUR, content));
    assert.deepEqual(run(), run());
    const s = run();
    assert.deepEqual(deserializeGame(serializeGame(s), content), s);
  });

  it('a long absence plays out the same as the same time spent watching', () => {
    const watched = ((): GameState => {
      let s = started(3);
      for (let h = 1; h <= 24; h++) s = ok(syncRefuge(s, T0 + h * HOUR, content));
      return s;
    })();
    const away = ok(syncRefuge(started(3), T0 + 24 * HOUR, content));
    assert.equal(away.refuge.clock, watched.refuge.clock);
    assert.deepEqual(away.bots.list.map((b) => b.name), watched.bots.list.map((b) => b.name));
  });
});

describe('the owner menu controls', () => {
  it('skipping time makes the Refuge, the bots and the search cooldowns catch up at once', () => {
    let s = ok(syncRefuge(fresh(), T0, content));
    s = ok(addBots(s, 2, T0));
    s.world.searchedAt = { 'lantern_galleries:-2,0': T0 };
    const clock = s.refuge.clock;
    s = ok(skipTime(s, 6 * HOUR));
    assert.equal(s.world.searchedAt?.['lantern_galleries:-2,0'], T0 - 6 * HOUR, 'cooldowns have run out');
    s = ok(syncRefuge(s, T0, content));
    assert.equal(s.refuge.clock, clock + 36, 'six hours is thirty-six ticks');
    assert.ok(s.bots.log.length > 0, 'the bots got on with their day');
  });

  it('bots can be cleared, and are taken off their posts and out of the beds', () => {
    let s = ok(syncRefuge(fresh(), T0, content));
    s = ok(refugeBuild(s, 'farm', content));
    s = ok(addBots(s, 3, T0));
    s = ok(syncRefuge(s, T0 + 12 * HOUR, content));
    const ids = new Set(s.bots.list.map((b) => b.id));
    assert.ok(ids.size === 3);
    s = ok(removeBots(s));
    assert.deepEqual(s.bots.list, []);
    assert.ok(s.refuge.buildings.every((b) => b.garrison.every((g) => !ids.has(g))));
    assert.deepEqual(s.refuge.beds.filter((b) => ids.has(b)), []);
    assert.ok(s.refuge.buildings.every((b) => b.garrison.every((g) => g === 'player' || s.refuge.inhabitants.some((p) => p.id === g))), 'nobody left stationed who is gone');
  });

  it('the menu is not available to anyone who has not unlocked it', () => {
    assert.equal(ownerFromAddress(), false);
  });

  it('the old testing control is gone from the normal screens', () => {
    const src = (f: string): string => readFileSync(f, 'utf8');
    assert.ok(!/Skip ahead/.test(src('src/ui/settlement/panels.ts')));
    assert.ok(!/debugOn/.test(src('src/ui/settlement/shared.ts')));
  });
});
