// All shared types. Game state is plain JSON-serializable data; content definitions are plain data too.
import type { HexCoord } from './hex.js';

// ---- Conditions, effects, outcomes (the vocabulary content is written in) -----------------

export type Cond =
  | { tag: string } // a capability granted by traits or carried items
  | { trait: string }
  | { item: string }
  | { flag: string; min?: number; max?: number } // run-level flag (default: >= 1)
  | { var: string; min?: number; max?: number } // encounter-level variable (default: >= 1)
  | { not: Cond }
  | { any: Cond[] };

export type Origin = 'selected' | 'acquired' | 'imposed';

export type Effect =
  | { op: 'var'; name: string; set?: number; add?: number; mod?: number }
  | { op: 'flag'; name: string; set?: number; add?: number }
  | { op: 'give'; item: string; qty?: number }
  | { op: 'take'; item: string; qty?: number }
  | { op: 'swap'; from: string; to: string }
  | { op: 'trait'; id: string; origin: Origin }
  | { op: 'dropTrait'; id: string }
  | { op: 'reveal'; id: string }
  | { op: 'codex'; id: string }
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

// ---- Items, traits, codex ----------------------------------------------------------------

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  /** Hidden capabilities granted while the item is carried. */
  tags: string[];
}

export interface TraitDef {
  id: string;
  name: string;
  /** What the character feels or believes about it. Never lists mechanical effects. */
  description: string;
  /** Field-note text recorded in the codex the first time the trait is known. */
  note: string;
  /** Hidden capabilities. Encounter rules respond to tags, never to trait ids directly where avoidable. */
  tags: string[];
  /** Fades away after this many further encounters. */
  fadesAfter?: number;
  /** Imposed traits can stay unknown until these conditions hold. */
  revealWhen?: Cond[];
  /** When the character also has `with`, both are replaced by `into`. */
  evolves?: { with: string; into: string; text: string }[];
}

export type CodexCategory = 'creature' | 'phenomenon' | 'technology' | 'trait';

export interface CodexDef {
  id: string;
  category: CodexCategory;
  title: string;
  note: string;
}

export interface HexDef {
  coord: HexCoord;
  name: string;
  description: string;
  encounterId?: string;
  /** One-time find when first entering a hex without an encounter. */
  find?: { item: string; text: string };
}

export interface Content {
  items: Record<string, ItemDef>;
  traits: Record<string, TraitDef>;
  codex: Record<string, CodexDef>;
  encounters: Record<string, EncounterDef>;
  map: HexDef[];
  startingTraits: string[];
  startingItems: { item: string; qty: number }[];
}

// ---- Game state -------------------------------------------------------------------------------

export interface TraitInstance {
  id: string;
  origin: Origin;
  /** Whether the player knows about it. Hidden traits still have their effects. */
  revealed: boolean;
  /** Encounters begun since it was acquired. */
  age: number;
}

export interface ItemStack {
  itemId: string;
  quantity: number;
}

export interface Character {
  name: string;
  traits: TraitInstance[];
  inventory: ItemStack[];
}

export interface LogEntry {
  kind: 'scene' | 'you' | 'result';
  text: string;
}

export interface EncounterReport {
  codex: string[];
  items: string[];
  traits: string[];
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

export interface GameState {
  version: number;
  rngState: number;
  character: Character;
  position: HexCoord;
  visited: string[];
  mapRevealed: boolean;
  /** Run-level flags: knowledge (k_*), world changes (w_*), bookkeeping (done_*, visits_*). */
  flags: Record<string, number>;
  encounter: EncounterState | null;
  /** Persistent across expeditions. */
  codex: string[];
  /** A short line about something that happened outside an encounter. */
  note: string;
}

export type StepResult = { ok: true; state: GameState } | { ok: false; state: GameState; error: string };
