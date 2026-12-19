// Bots are simulated explorers for beta testing. They are not players and have no character: just enough
// state to garrison, search and need a bed, so the shared systems see something like real traffic.

export type BotTask = 'idle' | 'post' | 'trip';

export interface Bot {
  id: string;
  name: string;
  task: BotTask;
  /** Wall-clock time (ms) of the next thing this bot does. They never act the instant they could. */
  nextAt: number;
  /** A garrisoned bot stays until this time. */
  postUntil?: number;
  /** A trip ends at `nextAt`. What the bot found is carried home. */
  carry: { item: string; qty: number }[];
  /** Hurt bots need rest, or an infirmary bed, until this time. */
  hurtUntil?: number;
}

export interface BotLogEntry {
  at: number;
  text: string;
}

export interface BotState {
  rngState: number;
  list: Bot[];
  /** The last few things they did, newest last. For the owner's menu only. */
  log: BotLogEntry[];
}

export const emptyBots = (seed: number): BotState => ({ rngState: (seed ^ 0x9e3779b9) >>> 0, list: [], log: [] });
