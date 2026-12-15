// The vocabulary encounters are written in, and the state of an encounter in progress.
// The scene engine runs text encounters only. It is one subsystem, not the game.
import type { Cond } from '../../core/cond.js';
import type { Origin, Severity } from '../character/types.js';

export type { Cond };

export type Effect =
  | { op: 'var'; name: string; set?: number; add?: number; mod?: number }
  | { op: 'flag'; name: string; set?: number; add?: number }
  | { op: 'give'; item: string; qty?: number }
  | { op: 'take'; item: string; qty?: number }
  | { op: 'swap'; from: string; to: string }
  | { op: 'trait'; id: string; origin: Origin }
  | { op: 'dropTrait'; id: string }
  | { op: 'reveal'; id: string }
  | { op: 'condition'; id: string; severity?: Severity }
  | { op: 'cure'; id: string }
  | { op: 'codex'; id: string }
  | { op: 'world'; change: string }
  | { op: 'revealMap' };

export interface Chance {
  base: number;
  mods?: { when: Cond; add: number }[];
}

export type EndKind = 'success' | 'neutral' | 'setback';

export interface Outcome {
  when?: Cond[];
  chance?: Chance;
  text: string;
  fx?: Effect[];
  goto?: string;
  end?: EndKind;
  /** Send the character back to camp when the encounter ends. */
  toCamp?: boolean;
}

export interface Variant {
  when?: Cond[];
  text: string;
}

export interface Option {
  id: string;
  label: string;
  when?: Cond[];
  /** Offered at most once per visit. */
  once?: boolean;
  outcomes: Outcome[];
}

export interface Node {
  id: string;
  /** Read aloud when the node is entered. */
  intro: string;
  /** Lines that describe the current state of things; re-evaluated after every action. */
  state?: Variant[];
  options: Option[];
}

export interface Reaction {
  when?: Cond[];
  outcomes: Outcome[];
}

export interface EncounterStart {
  when?: Cond[];
  node: string;
  text?: string;
  fx?: Effect[];
}

export type Replay = 'always' | 'until_success' | 'once';

export interface EncounterDef {
  id: string;
  title: string;
  replay: Replay;
  starts: EncounterStart[];
  startVars?: Record<string, number>;
  nodes: Record<string, Node>;
  /** Checked after the player's action and again after the world reacts. First match wins. */
  guards?: Reaction[];
  /** What the world does after each action. First group whose conditions hold is used. */
  reactions?: Reaction[];
  /** Always applied at the end of a round that has not ended the encounter. */
  endOfRound?: Effect[];
}

export interface LogEntry {
  kind: 'scene' | 'you' | 'result';
  text: string;
}

export interface EncounterReport {
  codex: string[];
  items: string[];
  traits: string[];
  conditions: string[];
  /** Things there was no room to carry. Absent in older saves. */
  left?: string[];
}

export interface EncounterState {
  defId: string;
  nodeId: string;
  vars: Record<string, number>;
  used: string[];
  log: LogEntry[];
  report: EncounterReport;
  ended: EndKind | null;
}
