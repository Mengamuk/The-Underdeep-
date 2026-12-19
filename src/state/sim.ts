// Owner-only controls for speeding up a beta-test simulation. None of this is part of the game rules: it only
// moves clocks and adds or removes bots. The page offers it only when opened with the owner's address.
import * as Bots from '../systems/bots/bots.js';
import { clone } from '../core/clone.js';
import type { GameState, StepResult } from './types.js';

/**
 * Makes `ms` of time pass: every stored wall-clock time moves back by that much, so the normal catch-up
 * (Refuge clock, bots, search cooldowns) does the rest the next time the game syncs.
 */
export function skipTime(state: GameState, ms: number): StepResult {
  const next = clone(state);
  if (next.refuge.lastSyncAt != null) next.refuge.lastSyncAt -= ms;
  for (const b of next.bots.list) {
    b.nextAt -= ms;
    if (b.postUntil !== undefined) b.postUntil -= ms;
    if (b.hurtUntil !== undefined) b.hurtUntil -= ms;
  }
  for (const k of Object.keys(next.world.searchedAt ?? {})) next.world.searchedAt![k]! -= ms;
  return { ok: true, state: next };
}

export function addBots(state: GameState, count: number, nowMs: number): StepResult {
  const next = clone(state);
  Bots.spawnBots(next.bots, count, nowMs);
  return { ok: true, state: next };
}

export function removeBots(state: GameState): StepResult {
  const next = clone(state);
  Bots.clearBots(next.bots, next);
  return { ok: true, state: next };
}

/** Make every bot act at its next opportunity, instead of after its usual pause. */
export function wakeBots(state: GameState, nowMs: number): StepResult {
  const next = clone(state);
  for (const b of next.bots.list) b.nextAt = Math.min(b.nextAt, nowMs);
  return { ok: true, state: next };
}

