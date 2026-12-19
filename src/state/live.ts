// Playing a fight. A live fight settles the same encounter record the asynchronous system created,
// so persistence, the aftermath screen and death all go through one path.
import { chance, createRng, type Rng } from '../core/rng.js';
import { clone } from '../core/clone.js';
import type { HexCoord } from '../core/hex.js';
import { characterTags } from '../systems/character/character.js';
import { ambushFirst, canDo, foeTurns, initiative, playRound, startFight, type BattleDefs } from '../systems/battle/battle.js';
import type { BattleAction, FightResult, LiveFight } from '../systems/battle/types.js';
import type { EncounterOutcome, Band, EncounterRecord } from '../systems/combat/types.js';
import { damage } from '../systems/health/health.js';
import type { PoiDef } from '../systems/world/types.js';
import * as World from '../systems/world/world.js';
import { applyOutcome, DEAD, fail, hostileCleared, openEncounter, settleEncounters, syncRefuge } from './game.js';
import type { Content, GameState, StepResult } from './types.js';

/** A fight left alone this long is settled for the player: they break away and are hurt doing it. */
export const ABANDON_MS = 3 * 60 * 60 * 1000;
const FAR_FUTURE = Number.MAX_SAFE_INTEGER;
const HOUR = 60 * 60 * 1000;

const record = (s: GameState): EncounterRecord | null => (s.engagement ? s.encounters[s.engagement] ?? null : null);

export function enemyOf(f: LiveFight, content: Content) {
  return { id: f.enemyId, def: content.enemies[f.enemyId]!, live: content.live[f.enemyId]! };
}

function defsFor(state: GameState, f: LiveFight, content: Content): BattleDefs {
  const e = enemyOf(f, content);
  return { enemy: e.live, enemyName: e.def.name, rules: content.battle, character: content };
}

/** Whether this action can be taken now, and if not, why. For the screen. */
export function whyNot(state: GameState, action: BattleAction, content: Content): string | null {
  const f = state.fight;
  if (!f) return 'You are not in a fight.';
  return canDo(f, state.character, action, defsFor(state, f, content), content.enemies[f.enemyId]!.escapable ?? content.enemies[f.enemyId]!.tier < 2);
}

/** Puts a live fight on the state for an encounter record that already exists. Works on the caller's copy. */
function beginFight(next: GameState, rec: EncounterRecord, nowMs: number, content: Content, rng: Rng, ambushed: boolean): string | null {
  const hit = World.findPoi(content.world, rec.site.poiId);
  const combat = hit?.poi.combatId ? content.combats[hit.poi.combatId] : undefined;
  const enemyId = combat?.enemies[0]?.enemy;
  if (!enemyId || !content.live[enemyId]) return 'Nothing can be done about that.';
  const me = rec.participants.find((p) => p.id === next.character.id);
  const ability = me?.readied.ability ? content.combat.abilities[me.readied.ability] : undefined;
  const f = startFight(
    { encounterId: rec.id, poiId: rec.site.poiId, enemyId, site: { region: rec.site.region, hex: { ...rec.site.hex } }, from: { region: rec.site.region, hex: { ...rec.site.hex } }, opener: ambushed ? 0 : Math.min(3, ability?.edge.strike ?? 0), now: nowMs },
    content.live[enemyId]!,
    rng,
  );
  if (ambushed) {
    // Caught out: it acts before you do.
    f.ambushed = true;
    ambushFirst(f);
    f.events = foeTurns(f, next.character, defsFor(next, f, content), rng).events;
  }
  next.fight = f;
  // While it is being played, the deadline cannot take it out of the player's hands.
  next.encounters[rec.id]!.resolveAt = FAR_FUTURE;
  return null;
}

/** Step out of preparation and into the fight itself. */
export function startLiveFight(state: GameState, nowMs: number, content: Content, inject?: Rng): StepResult {
  if (state.dead) return fail(state, DEAD);
  if (state.fight) return fail(state, 'Already fighting');
  const settled = settleEncounters(state, nowMs, content);
  const base = settled.state;
  const rec = record(base);
  if (!rec || rec.status !== 'preparing') return fail(state, 'Nothing to fight');
  const next = clone(base);
  const rng = inject ?? createRng(next.rngState);
  const err = beginFight(next, next.encounters[rec.id]!, nowMs, content, rng, false);
  if (err) return fail(state, err);
  next.rngState = rng.getState();
  return { ok: true, state: next };
}

/**
 * Something hidden here wakes and the character is caught with no chance to prepare. Works on the caller's copy.
 * Does nothing when the thing is already dealt with or already awake.
 */
export function ambushNow(next: GameState, poi: PoiDef, nowMs: number, content: Content, rng: Rng): boolean {
  if (!poi.combatId || hostileCleared(next, poi, nowMs) || World.poiProgress(next.world, poi.id).found) return false;
  World.markPoi(next.world, poi.id, { found: true });
  if (openEncounter(next, poi, nowMs, content) !== null) return false;
  return beginFight(next, next.encounters[next.engagement!]!, nowMs, content, rng, true) === null;
}

export function fightAction(state: GameState, action: BattleAction, nowMs: number, content: Content, inject?: Rng): StepResult {
  if (state.dead) return fail(state, DEAD);
  const f0 = state.fight;
  if (!f0) return fail(state, 'You are not in a fight.');
  const next = clone(state);
  const f = next.fight!;
  const e = enemyOf(f, content);
  const rng = inject ?? createRng(next.rngState);
  const report = playRound(f, next.character, action, defsFor(next, f, content), e.def.escapable ?? e.def.tier < 2, rng);
  if (!report.ok) return fail(state, report.error ?? 'You cannot do that.');
  if (report.result) {
    const loot = report.result === 'won' ? e.def.loot.filter((l) => chance(rng, l.chance)).map((l) => ({ item: l.item, qty: l.qty })) : [];
    next.rngState = rng.getState();
    finish(next, report.result, loot, nowMs, content);
  } else next.rngState = rng.getState();
  return { ok: true, state: next };
}

/** Where a character who got away ends up: the nearest place they have already been, toward the start. */
function safeHex(state: GameState, content: Content, site: { region: string; hex: HexCoord }): HexCoord {
  const region = World.regionOf(content.world, site.region);
  const entry = region?.entry ?? site.hex;
  const dist = (a: HexCoord, b: HexCoord) => (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;
  const options = (region?.hexes ?? [])
    .map((h) => h.coord)
    .filter((c) => dist(c, site.hex) === 1 && state.world.hexes[World.hexRef(site.region, c)] === 'visited')
    .sort((a, b) => dist(a, entry) - dist(b, entry));
  return options[0] ?? entry;
}

function finish(next: GameState, result: FightResult, loot: { item: string; qty: number }[], nowMs: number, content: Content): void {
  const f = next.fight!;
  const rec = next.encounters[f.encounterId ?? '']!;
  const enemy = content.enemies[f.enemyId]!;
  const combat = content.combats[rec.defId];
  const hp = next.character.health;
  const me = next.character.id;
  const respawn = combat?.respawnMs;
  const clearedFor = (ms: number | undefined) => [{ change: `cleared:${f.poiId}`, ...(ms ? { until: nowMs + ms } : {}) }];

  let band: Band;
  let world: EncounterOutcome['world'] = [];
  switch (result) {
    case 'won':
      band = hp.current < hp.max * 0.4 ? 'costly_victory' : 'victory';
      world = clearedFor(respawn);
      break;
    case 'enemy_fled':
      band = 'stalemate';
      world = clearedFor(respawn ? Math.round(respawn / 2) : 6 * HOUR);
      break;
    case 'lured':
      band = 'stalemate';
      world = clearedFor(respawn ? Math.round(respawn / 2) : 6 * HOUR);
      break;
    case 'fled':
      band = 'retreat';
      break;
    default:
      band = 'disaster';
  }
  const fate = result === 'lost' ? 'dead' : hp.current < hp.max * 0.35 ? 'badly_hurt' : hp.current < hp.max ? 'hurt' : 'unharmed';
  rec.status = 'resolved';
  rec.outcome = {
    band,
    resolvedAt: nowMs,
    atNight: false,
    results: { [me]: { fate, injuries: [], loot: result === 'won' ? loot : [], consumed: [], discoveries: result === 'won' && enemy.codex ? [enemy.codex] : [] } },
    world,
    appliedTo: [],
  };
  next.fight = null;
  applyOutcome(next, rec, content);
  if (result === 'fled') next.world.position = { region: f.site.region, hex: safeHex(next, content, f.site) };
}

/**
 * A fight nobody finished. After a few real hours it ends for them: they break away, and are hurt doing so.
 * Never fatal: a character cannot die of being away.
 */
export function settleLiveFight(state: GameState, nowMs: number, content: Content): StepResult {
  const f = state.fight;
  if (!f || nowMs - f.startedAt < ABANDON_MS) return { ok: true, state };
  const next = clone(state);
  const e = enemyOf(next.fight!, content);
  const hurt = Math.min(e.live.damage, Math.max(0, next.character.health.current - 1));
  damage(next.character, hurt);
  finish(next, 'fled', [], nowMs, content);
  return { ok: true, state: next };
}

/** What the player can say about a fight, for the screen: tags for deciding which options make sense. */
export const fighterTags = (state: GameState, content: Content): Set<string> => characterTags(state.character, content);

/**
 * Everything that comes due while the game was closed or in the background: the Refuge clock (and recovery),
 * encounters whose deadline passed, and fights nobody finished. Pure; `nowMs` is injected.
 */
export function catchUp(state: GameState, nowMs: number, content: Content): GameState {
  const refuge = syncRefuge(state, nowMs, content);
  const settled = settleEncounters(refuge.ok ? refuge.state : state, nowMs, content);
  const base = settled.ok ? settled.state : refuge.ok ? refuge.state : state;
  const done = settleLiveFight(base, nowMs, content);
  return done.ok ? done.state : base;
}

/** The initiative bar: who acts next, and after that. */
export function turnOrder(state: GameState, content: Content, count = 6): ('you' | 'foe')[] {
  const f = state.fight;
  if (!f) return [];
  return initiative(f, state.character, defsFor(state, f, content), count);
}
