// The live fight engine. Pure: the character and fight are changed in place (callers clone first),
// and all variance comes from the injected rng.
import { chance, type Rng } from '../../core/rng.js';
import { characterTags } from '../character/character.js';
import type { Character, CharacterDefs } from '../character/types.js';
import { addInjury, damage, fieldTreat, isDown, stepInjuries } from '../health/health.js';
import { countOf, take } from '../inventory/inventory.js';
import type { BattleAction, BattleRules, FightResult, Intent, LiveEnemyDef, LiveFight } from './types.js';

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
  lines: string[];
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

/** The enemy's condition, in words. */
export function conditionWords(f: LiveFight): string {
  const r = f.hp / f.maxHp;
  if (r > 0.75) return 'unhurt';
  if (r > 0.5) return 'hurt';
  if (r > 0.25) return 'badly hurt';
  return 'barely standing';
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
    distance: 'far',
    intent: 'stalk',
    dazzled: 0,
    stunned: 0,
    opener: args.opener ?? 0,
    log: [],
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
    case 'attack':
      return f.distance === 'far' ? 'It is out of reach. Close in first.' : null;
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

/** Plays one round. The player acts, then the enemy does what it was about to do. */
export function playRound(f: LiveFight, c: Character, action: BattleAction, defs: BattleDefs, escapable: boolean, rng: Rng): RoundReport {
  const { enemy, rules, enemyName } = defs;
  const why = canDo(f, c, action, defs, escapable);
  if (why) return { ok: false, error: why, result: null, lines: [] };

  const tags = characterTags(c, defs.character);
  const lines: string[] = [];
  let result: FightResult | null = null;
  let braced = false;
  let moved = false;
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
      lines.push(f.intent === 'guard' ? `You strike, but it has its guard up.` : `You hit the ${enemyName.toLowerCase()}.`);
      break;
    }
    case 'defend':
      braced = true;
      lines.push('You set your feet and brace.');
      break;
    case 'reposition':
      moved = true;
      f.distance = f.distance === 'far' ? 'close' : 'far';
      lines.push(f.distance === 'close' ? 'You close the distance.' : 'You back away, eyes on it.');
      break;
    case 'item': {
      if (action.item === 'flare') {
        take(c, 'flare', 1);
        if (enemy.reacts.light) {
          f.dazzled = rules.dazzleRounds;
          lines.push(`The flare tears the dark open. The ${enemyName.toLowerCase()} recoils, blinded.`);
        } else lines.push('The flare burns bright and does nothing to it.');
      } else if (action.item === 'bell') {
        take(c, 'bell', 1);
        if (enemy.reacts.noise) {
          lines.push(`You fling the bell far into the dark. The ${enemyName.toLowerCase()} turns toward the sound and is gone.`);
          result = 'lured';
          enemyActs = false;
        } else lines.push('The bell rings out. It does not even look.');
      } else if (action.item === 'bandage') {
        const target = c.injuries.find((i) => !i.stabilized && i.recovering === null && defs.character.injuries[i.id]?.field);
        const r = target ? fieldTreat(c, defs.character.injuries, defs.character.items, target.id) : null;
        lines.push(r && r.ok ? r.text : 'You fumble with it.');
      } else {
        take(c, action.item, 1);
        lines.push(`You use the ${defs.character.items[action.item]?.name.toLowerCase() ?? 'thing'}.`);
      }
      break;
    }
    case 'escape': {
      const e = rules.escape;
      let p = e.base;
      if (f.distance === 'far') p += e.far;
      if (f.stunned > 0 || f.dazzled > 0) p += e.stunned;
      if (tags.has('hobbled')) p -= e.hobbled;
      if (f.intent === 'charge' || f.intent === 'lunge' || f.intent === 'frenzy') p -= e.committed;
      p = Math.min(e.max, Math.max(e.min, p));
      if (chance(rng, p)) {
        lines.push('You break away and run.');
        result = 'fled';
        enemyActs = false;
      } else lines.push('You try to break away and it cuts you off.');
      break;
    }
  }

  if (!result && f.hp <= 0) {
    lines.push(`The ${enemyName.toLowerCase()} goes down and does not get up.`);
    return { ok: true, result: 'won', lines };
  }

  if (!result && enemyActs) {
    if (f.stunned > 0) {
      f.stunned -= 1;
      lines.push(`The ${enemyName.toLowerCase()} is still shaking itself off.`);
    } else if (f.dazzled > 0) {
      f.dazzled -= 1;
      lines.push(`The ${enemyName.toLowerCase()} claws at its eyes.`);
    } else {
      const out = enemyTurn(f, c, defs, rng, braced, moved);
      lines.push(...out.lines);
      if (out.result) result = out.result;
    }
  }

  if (!result) {
    const step = stepInjuries(c, defs.character.injuries);
    lines.push(...step.notes);
    if (step.died || isDown(c.health)) result = 'lost';
  }
  if (result === 'lost') lines.push('You cannot stay on your feet.');

  if (!result) {
    f.round += 1;
    f.intent = chooseIntent(f, enemy, rng);
  }
  f.log = [...lines];
  return { ok: true, result, lines };
}

function enemyTurn(f: LiveFight, c: Character, defs: BattleDefs, rng: Rng, braced: boolean, moved: boolean): { lines: string[]; result: FightResult | null } {
  const { enemy, rules, enemyName } = defs;
  const name = enemyName.toLowerCase();
  const lines: string[] = [];
  const hit = (amount: number): FightResult | null => {
    const tags = characterTags(c, defs.character);
    let guard = 0;
    for (const [tag, g] of Object.entries(rules.tagGuard)) if (tags.has(tag)) guard += g;
    const dealt = Math.max(1, Math.round(amount) - guard);
    lines.push(`${enemy.strike} You take a hard blow.`);
    const down = damage(c, dealt);
    for (const inj of enemy.injuries) if (chance(rng, inj.chance) && addInjury(c, defs.character.injuries, inj.id) === 'added') lines.push(`${defs.character.injuries[inj.id]?.name ?? inj.id} is the price.`);
    return down ? 'lost' : null;
  };

  switch (f.intent) {
    case 'retreat':
      lines.push(`The ${name} breaks off and vanishes into the dark.`);
      return { lines, result: 'enemy_fled' };
    case 'stalk':
      f.distance = 'close';
      lines.push(`The ${name} circles, closer than before.`);
      return { lines, result: null };
    case 'guard':
      lines.push(`The ${name} holds its ground, ready for you.`);
      return { lines, result: null };
    case 'charge': {
      if (moved) {
        f.stunned = 1;
        lines.push(`You slip aside as it crashes past. It is slow to turn.`);
        return { lines, result: null };
      }
      if (braced) {
        f.stunned = 1;
        lines.push(`It slams into your guard and reels back.`);
        return { lines, result: hit(enemy.damage * 0.5) };
      }
      return { lines, result: hit(enemy.damage * 1.5) };
    }
    case 'lunge': {
      if (f.distance === 'far') {
        f.distance = 'close';
        lines.push(`The ${name} lunges and falls short.`);
        return { lines, result: null };
      }
      if (moved && chance(rng, rules.dodgeLunge)) {
        lines.push('It lunges and you are already moving. It misses.');
        return { lines, result: null };
      }
      return { lines, result: hit(braced ? enemy.damage * 0.5 : enemy.damage) };
    }
    case 'ambush':
    case 'frenzy': {
      const base = f.intent === 'frenzy' ? enemy.damage * 1.5 : enemy.damage;
      return { lines, result: hit(braced ? base * 0.5 : base) };
    }
  }
}
