// The bot simulation. Pure: time and randomness are injected, and everything a bot touches is passed in.
// Bots behave like people, not schedulers: after each thing they do they pause for a human-sized while,
// now and then they wander off for hours, and they never act the moment they could.
import { chance, createRng, randInt, type Rng } from '../../core/rng.js';
import { addTo } from '../inventory/inventory.js';
import * as Refuge from '../refuge/refuge.js';
import type { RefugeDef, RefugeState } from '../refuge/types.js';
import type { RegionHexDef, WorldDef, WorldState } from '../world/types.js';
import { hexRef } from '../world/world.js';
import type { Bot, BotState } from './types.js';

const MIN = 60_000;
export const LOG_LIMIT = 40;
/** Two hours between searches of the same hex, as for any explorer. */
export const BOT_SEARCH_COOLDOWN_MS = 2 * 60 * MIN;
const NAMES = ['Wick', 'Tarn', 'Ivo', 'Sable', 'Rue', 'Corm', 'Dell', 'Fenn', 'Maro', 'Pip', 'Lark', 'Orrin'];

/** What the simulation reads and writes. */
export interface BotWorld {
  refuge: RefugeState;
  world: WorldState;
}
export interface BotDefs {
  refuge: RefugeDef;
  world: WorldDef;
}

/** A human-sized pause: usually a few minutes to most of an hour, sometimes much longer. */
export function pause(rng: Rng): number {
  if (chance(rng, 0.15)) return randInt(rng, 90, 240) * MIN; // gone for a while
  return randInt(rng, 4, 45) * MIN;
}

export function spawnBots(bots: BotState, count: number, nowMs: number): void {
  const rng = createRng(bots.rngState);
  for (let i = 0; i < count; i++) {
    const used = new Set(bots.list.map((b) => b.name));
    const name = NAMES.find((n) => !used.has(n)) ?? `Bot ${bots.list.length + 1}`;
    bots.list.push({ id: `bot${bots.list.length + 1}_${randInt(rng, 100, 999)}`, name, task: 'idle', nextAt: nowMs + randInt(rng, 1, 30) * MIN, carry: [] });
  }
  bots.rngState = rng.getState();
}

export function clearBots(bots: BotState, w: BotWorld): void {
  for (const b of bots.list) {
    Refuge.ungarrison(w.refuge, b.id);
    Refuge.discharge(w.refuge, b.id);
  }
  bots.list = [];
  bots.log = [];
}

const say = (bots: BotState, at: number, text: string): void => {
  bots.log.push({ at, text });
  if (bots.log.length > LOG_LIMIT) bots.log.splice(0, bots.log.length - LOG_LIMIT);
};

/** The next bot to act, if any is due by `untilMs`. */
export function nextDue(bots: BotState, untilMs: number): Bot | null {
  let best: Bot | null = null;
  for (const b of bots.list) if (b.nextAt <= untilMs && (!best || b.nextAt < best.nextAt)) best = b;
  return best;
}

function searchable(defs: BotDefs): { region: string; hex: RegionHexDef }[] {
  const out: { region: string; hex: RegionHexDef }[] = [];
  for (const r of defs.world.regions) for (const h of r.hexes) if (h.salvage && h.salvage.length > 0 && !h.location?.pois.some((p) => p.kind === 'hostile' && !p.hidden)) out.push({ region: r.id, hex: h });
  return out;
}

/** Let one bot do its next thing, at the time it was due. */
export function act(bots: BotState, bot: Bot, w: BotWorld, defs: BotDefs): void {
  const rng = createRng(bots.rngState);
  const at = bot.nextAt;
  const r = w.refuge;
  const hurt = (bot.hurtUntil ?? 0) > at;

  if (bot.task === 'trip') {
    // Back from the Underdeep: hand over the haul.
    if (Refuge.hasFacility(r, defs.refuge, 'storage')) for (const c of bot.carry) addTo(r.storage, c.item, c.qty);
    say(bots, at, bot.carry.length ? `${bot.name} came back with ${bot.carry.map((c) => `${c.qty} ${c.item.replace(/_/g, ' ')}`).join(', ')}.` : `${bot.name} came back empty-handed${hurt ? ' and hurt' : ''}.`);
    bot.carry = [];
    bot.task = 'idle';
  } else if (bot.task === 'post') {
    Refuge.ungarrison(r, bot.id);
    say(bots, at, `${bot.name} stepped away from the post.`);
    bot.task = 'idle';
  } else if (r.beds.includes(bot.id) && !hurt) {
    Refuge.discharge(r, bot.id);
    delete bot.hurtUntil;
    say(bots, at, `${bot.name} is up and about again.`);
  }

  const nowHurt = (bot.hurtUntil ?? 0) > at;
  if (nowHurt) {
    if (!r.beds.includes(bot.id)) {
      const bed = Refuge.admit(r, defs.refuge, bot.id);
      say(bots, at, bed.ok ? `${bot.name} took a bed in the infirmary.` : `${bot.name} is hurt and waiting for a bed.`);
    }
    bot.nextAt = recheck(bot, at, rng);
    bots.rngState = rng.getState();
    return;
  }

  const roll = rng.next();
  if (roll < 0.15) {
    say(bots, at, `${bot.name} is resting in the bunks.`);
    bot.nextAt = at + pause(rng);
  } else if (roll < 0.55) {
    bot.nextAt = post(bots, bot, w, defs, at, rng) ?? at + pause(rng);
  } else {
    bot.nextAt = trip(bots, bot, w, defs, at, rng) ?? at + pause(rng);
  }
  bots.rngState = rng.getState();
}

/** A hurt bot checks again after a while. */
const recheck = (bot: Bot, at: number, rng: Rng): number => Math.min(bot.hurtUntil ?? at, at + randInt(rng, 20, 60) * MIN) + randInt(rng, 1, 9) * MIN;

/** Take a post at a building: one being built comes first, then the producers with room. Returns the time it will leave. */
function post(bots: BotState, bot: Bot, w: BotWorld, defs: BotDefs, at: number, rng: Rng): number | null {
  const open = w.refuge.buildings.filter((b) => b.state !== 'planned' && (defs.refuge.buildings[b.id]?.slots ?? 0) > b.garrison.length && (b.state === 'building' || defs.refuge.buildings[b.id]?.produces));
  if (open.length === 0) return null;
  const building = open.filter((b) => b.state === 'building');
  const pool = building.length > 0 && chance(rng, 0.7) ? building : open;
  const pick = pool[randInt(rng, 0, pool.length - 1)]!;
  if (!Refuge.garrison(w.refuge, defs.refuge, bot.id, pick.id).ok) return null;
  bot.task = 'post';
  bot.postUntil = at + randInt(rng, 30, 120) * MIN;
  say(bots, at, `${bot.name} took a post at the ${defs.refuge.buildings[pick.id]!.name.toLowerCase()}.`);
  return bot.postUntil;
}

/** Set out to search a hex. The search, and anything found, is settled now; the bot is simply away until it is back. */
function trip(bots: BotState, bot: Bot, w: BotWorld, defs: BotDefs, at: number, rng: Rng): number | null {
  const spots = searchable(defs).filter((s) => {
    const last = w.world.searchedAt?.[hexRef(s.region, s.hex.coord)];
    return last === undefined || last + BOT_SEARCH_COOLDOWN_MS <= at;
  });
  if (spots.length === 0) return null;
  const spot = spots[randInt(rng, 0, spots.length - 1)]!;
  const key = hexRef(spot.region, spot.hex.coord);
  const away = randInt(rng, 40, 150) * MIN;
  Refuge.ungarrison(w.refuge, bot.id);
  Refuge.discharge(w.refuge, bot.id);
  const used = Math.max(0, (w.world.searched[key] ?? 0) - Math.floor(Math.max(0, at - (w.world.searchedAt?.[key] ?? at)) / (12 * 60 * MIN)));
  w.world.searched[key] = used + 1;
  (w.world.searchedAt ??= {})[key] = at + Math.floor(away / 2);
  const decay = 0.6 ** used;
  for (const s of spot.hex.salvage ?? []) if (chance(rng, s.chance * decay)) bot.carry.push({ item: s.item, qty: s.qty });
  if (chance(rng, 0.14)) bot.hurtUntil = at + away + randInt(rng, 60, 180) * MIN;
  bot.task = 'trip';
  say(bots, at, `${bot.name} set out for ${spot.hex.name}.`);
  return at + away;
}
