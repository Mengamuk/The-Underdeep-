// The live fight engine. Pure: the character and fight are changed in place (callers clone first),
// and all variance comes from the injected rng.
import { chance, type Rng } from '../../core/rng.js';
import { characterTags } from '../character/character.js';
import type { Character, CharacterDefs } from '../character/types.js';
import { addInjury, damage, fieldTreat, isDown, stepInjuries } from '../health/health.js';
import { countOf, take } from '../inventory/inventory.js';
import type { BattleAction, BattleEvent, BattleRules, FightResult, Intent, LiveEnemyDef, LiveFight, Side } from './types.js';

/** The things the rules know how to use in a fight. */
export const FIGHT_ITEMS = ['flare', 'bell', 'bandage'];

export interface BattleDefs {
  enemy: LiveEnemyDef;
  enemyName: string;
  rules: BattleRules;
  character: CharacterDefs;
}

export interface RoundReport {
  /** False when the action could not be taken; nothing happened and no round passed. */
  ok: boolean;
  error?: string;
  result: FightResult | null;
  events: BattleEvent[];
}

const pick = <T>(rng: Rng, items: { item: T; weight: number }[]): T => {
  const total = items.reduce((n, i) => n + i.weight, 0);
  let roll = rng.next() * total;
  for (const i of items) {
    roll -= i.weight;
    if (roll < 0) return i.item;
  }
  return items[items.length - 1]!.item;
};

/** How much of its strength the enemy has left, in quarters (4 = unhurt, 1 = barely standing). The screen shows pips, never numbers. */
export function conditionPips(f: LiveFight): number {
  const r = f.hp / f.maxHp;
  if (r > 0.75) return 4;
  if (r > 0.5) return 3;
  if (r > 0.25) return 2;
  return 1;
}

export function startFight(args: { encounterId: string | null; poiId: string; enemyId: string; site: LiveFight['site']; from: LiveFight['from']; opener?: number; now: number }, enemy: LiveEnemyDef, rng: Rng): LiveFight {
  const f: LiveFight = {
    encounterId: args.encounterId,
    poiId: args.poiId,
    enemyId: args.enemyId,
    site: args.site,
    from: args.from,
    hp: enemy.hp,
    maxHp: enemy.hp,
    startedAt: args.now,
    round: 1,
    clock: { you: 0, foe: 0 },
    intent: 'stalk',
    dazzled: 0,
    stunned: 0,
    opener: args.opener ?? 0,
    ambushed: false,
    events: [],
  };
  f.intent = chooseIntent(f, enemy, rng);
  return f;
}

function chooseIntent(f: LiveFight, enemy: LiveEnemyDef, rng: Rng): Intent {
  if (enemy.fleeAt !== undefined && f.hp / f.maxHp <= enemy.fleeAt) return 'retreat';
  const wounded = f.hp / f.maxHp <= 0.5;
  const options = enemy.intents.filter((i) => !i.when || (i.when === 'wounded') === wounded);
  return pick(rng, (options.length ? options : enemy.intents).map((i) => ({ item: i.intent, weight: i.weight })));
}

/** What would happen if you did this: used by the screen to grey out choices. */
export function canDo(f: LiveFight, c: Character, action: BattleAction, defs: BattleDefs, escapable: boolean): string | null {
  switch (action.kind) {
    case 'item': {
      if (countOf(c, action.item) < 1) return 'You are not carrying that.';
      if (!FIGHT_ITEMS.includes(action.item)) return 'That would not help here.';
      if (action.item === 'bandage' && !c.injuries.some((i) => !i.stabilized && i.recovering === null && defs.character.injuries[i.id]?.field)) return 'You have nothing to bind up.';
      return null;
    }
    case 'escape':
      return !escapable && f.stunned === 0 && f.dazzled === 0 ? 'It will not let you go while it is on its feet.' : null;
    default:
      return null;
  }
}

/** How quickly each side acts. Read from the current state, so a broken leg changes the order at once. */
export function speedOf(side: Side, c: Character, defs: BattleDefs): number {
  if (side === 'foe') return defs.enemy.speed;
  return characterTags(c, defs.character).has('hobbled') ? defs.rules.speed.hobbled : defs.rules.speed.you;
}

/** Who acts next, and after that: the initiative bar. Deterministic, and a tie goes to you. */
export function initiative(f: LiveFight, c: Character, defs: BattleDefs, count = 6): Side[] {
  let you = f.clock.you;
  let foe = f.clock.foe;
  const out: Side[] = [];
  for (let i = 0; i < count; i++) {
    if (you <= foe) {
      out.push('you');
      you += 1 / speedOf('you', c, defs);
    } else {
      out.push('foe');
      foe += 1 / speedOf('foe', c, defs);
    }
  }
  return out;
}

/** The creature acts for as long as it is ahead of you in the order. */
export function foeTurns(f: LiveFight, c: Character, defs: BattleDefs, rng: Rng, braced = false): { events: BattleEvent[]; result: FightResult | null } {
  const events: BattleEvent[] = [];
  let result: FightResult | null = null;
  for (let guard = 0; guard < 6 && !result && f.clock.foe < f.clock.you; guard++) {
    f.clock.foe += 1 / speedOf('foe', c, defs);
    if (f.stunned > 0) {
      f.stunned -= 1;
      events.push({ t: 'foe_dazed' });
    } else if (f.dazzled > 0) {
      f.dazzled -= 1;
      events.push({ t: 'foe_blind' });
    } else {
      events.push({ t: 'foe_acts', intent: f.intent });
      const out = enemyTurn(f, c, defs, rng, braced);
      events.push(...out.events);
      result = out.result;
    }
    if (!result) f.intent = chooseIntent(f, defs.enemy, rng);
  }
  return { events, result };
}

/** An ambush: the creature acts before you do. */
export function ambushFirst(f: LiveFight): void {
  f.clock = { you: 0.5, foe: 0 };
}

/** Plays one round. The player acts, then the enemy does what it was about to do. */
export function playRound(f: LiveFight, c: Character, action: BattleAction, defs: BattleDefs, escapable: boolean, rng: Rng): RoundReport {
  const { enemy, rules, enemyName } = defs;
  const why = canDo(f, c, action, defs, escapable);
  if (why) return { ok: false, error: why, result: null, events: [] };

  const tags = characterTags(c, defs.character);
  const ev: BattleEvent[] = [];
  let result: FightResult | null = null;
  let braced = false;
  let enemyActs = true;

  switch (action.kind) {
    case 'attack': {
      let dmg = rules.baseDamage;
      for (const [tag, extra] of Object.entries(rules.tagDamage)) if (tags.has(tag)) dmg += extra;
      if (f.stunned > 0 || f.dazzled > 0) dmg += rules.openingBonus;
      if (f.opener > 0) {
        dmg += f.opener;
        f.opener = 0;
      }
      if (f.intent === 'guard') dmg = Math.ceil(dmg / 2);
      f.hp = Math.max(0, f.hp - dmg);
      ev.push({ t: 'strike', weak: f.intent === 'guard' });
      break;
    }
    case 'defend':
      braced = true;
      ev.push({ t: 'brace' });
      break;
    case 'item': {
      if (action.item === 'flare') {
        take(c, 'flare', 1);
        if (enemy.reacts.light) f.dazzled = rules.dazzleRounds;
        ev.push({ t: 'flare', worked: !!enemy.reacts.light });
      } else if (action.item === 'bell') {
        take(c, 'bell', 1);
        ev.push({ t: 'bell', worked: !!enemy.reacts.noise });
        if (enemy.reacts.noise) {
          result = 'lured';
          enemyActs = false;
        }
      } else if (action.item === 'bandage') {
        const target = c.injuries.find((i) => !i.stabilized && i.recovering === null && defs.character.injuries[i.id]?.field);
        const r = target ? fieldTreat(c, defs.character.injuries, defs.character.items, target.id) : null;
        ev.push({ t: 'bandage', worked: !!r && r.ok });
      } else {
        take(c, action.item, 1);
      }
      break;
    }
    case 'escape': {
      const e = rules.escape;
      let p = e.base;
      if (f.stunned > 0 || f.dazzled > 0) p += e.stunned;
      if (tags.has('hobbled')) p -= e.hobbled;
      if (f.intent === 'charge' || f.intent === 'lunge' || f.intent === 'frenzy') p -= e.committed;
      p = Math.min(e.max, Math.max(e.min, p));
      const ok = chance(rng, p);
      ev.push({ t: 'break_away', worked: ok });
      if (ok) {
        result = 'fled';
        enemyActs = false;
      }
      break;
    }
  }

  if (!result && f.hp <= 0) {
    ev.push({ t: 'foe_down' });
    f.events = ev;
    return { ok: true, result: 'won', events: ev };
  }

  f.clock.you += 1 / speedOf('you', c, defs);
  f.round += 1;
  if (!result && enemyActs) {
    const out = foeTurns(f, c, defs, rng, braced);
    ev.push(...out.events);
    if (out.result) result = out.result;
  }

  if (!result) {
    const step = stepInjuries(c, defs.character.injuries);
    if (step.died || isDown(c.health)) result = 'lost';
  }
  if (result === 'lost') ev.push({ t: 'you_down' });

  f.ambushed = false;
  f.events = ev;
  return { ok: true, result, events: ev };
}

function enemyTurn(f: LiveFight, c: Character, defs: BattleDefs, rng: Rng, braced: boolean): { events: BattleEvent[]; result: FightResult | null } {
  const { enemy, rules } = defs;
  const events: BattleEvent[] = [];
  const hit = (amount: number, blocked: boolean): FightResult | null => {
    const tags = characterTags(c, defs.character);
    let guard = 0;
    for (const [tag, g] of Object.entries(rules.tagGuard)) if (tags.has(tag)) guard += g;
    const dealt = Math.max(1, Math.round(amount) - guard);
    events.push({ t: 'hurt', heavy: dealt >= Math.max(3, c.health.max * 0.2), blocked });
    const down = damage(c, dealt);
    for (const inj of enemy.injuries) if (chance(rng, inj.chance) && addInjury(c, defs.character.injuries, inj.id) === 'added') events.push({ t: 'injury', id: inj.id });
    return down ? 'lost' : null;
  };

  switch (f.intent) {
    case 'retreat':
      events.push({ t: 'foe_flees' });
      return { events, result: 'enemy_fled' };
    case 'stalk':
      events.push({ t: 'foe_circles' });
      return { events, result: null };
    case 'guard':
      events.push({ t: 'foe_waits' });
      return { events, result: null };
    case 'charge': {
      if (braced) {
        f.stunned = 1;
        events.push({ t: 'foe_reels' });
        return { events, result: hit(enemy.damage * 0.5, true) };
      }
      return { events, result: hit(enemy.damage * 1.5, false) };
    }
    case 'lunge': {
      return { events, result: hit(braced ? enemy.damage * 0.5 : enemy.damage, braced) };
    }
    case 'ambush':
    case 'frenzy': {
      const base = f.intent === 'frenzy' ? enemy.damage * 1.5 : enemy.damage;
      return { events, result: hit(braced ? base * 0.5 : base, braced) };
    }
  }
}
