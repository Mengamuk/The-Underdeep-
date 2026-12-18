// What a screen is allowed to know about the app. Screens render state and forward choices;
// they never decide whether anything succeeds.
import type { Content, GameState, StepResult } from '../state/types.js';
import type { CodexCategory } from '../systems/codex/types.js';
import type { IconName } from './components/icons.js';
import type { Notice, SettlementView } from './settlement/model.js';

export type Tab = 'refuge' | 'world' | 'character' | 'inventory' | 'journal';
// The world sits in the middle of the dock, where the thumb rests.
export const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'refuge', label: 'Refuge', icon: 'home' },
  { id: 'character', label: 'Character', icon: 'person' },
  { id: 'world', label: 'World', icon: 'compass' },
  { id: 'inventory', label: 'Inventory', icon: 'bag' },
  { id: 'journal', label: 'Journal', icon: 'book' },
];

export type FightPanel = 'ability' | 'item' | 'help' | null;

/** Interface state that is not part of the game: which tab, which sub-view. Never saved. */
export interface ViewState {
  tab: Tab;
  worldView: 'region' | 'world';
  refugeRoom: string | null;
  settlementView: SettlementView;
  /** Short notices of things that happened in the Refuge, shown briefly and then dropped. */
  notices: Notice[];
  fightPanel: FightPanel;
  /** The object in the scene whose actions are open. */
  selected: string | null;
  /** Visual feedback from the last step, shown once and then dropped. */
  fx: import('./fx.js').Fx[];
  /** Set after the first tap on a fight that looks deadly, so it takes a second tap. */
  fightArmed: boolean;
  callText: string | null;
  packSelection: string | null;
  gearSelection: string | null;
  journalCategory: CodexCategory | 'all';
}

export interface Ctx {
  state: GameState;
  content: Content;
  view: ViewState;
  /** The real time, read by the app and handed to the rules. */
  now(): number;
  /** Replace the game state (and save it). */
  commit(next: GameState, scrollToNew?: boolean): void;
  /** Commit a successful step; show the reason for a refused one. */
  apply(r: StepResult, scrollToNew?: boolean): void;
  say(text: string): void;
  show(tab: Tab): void;
  /** Change a piece of view state and redraw. */
  setView(patch: Partial<ViewState>): void;
  /** Settings: for now, beginning a new journal (two taps). */
  settings(): void;
  /** Close a finished journal and begin another, keeping the field notes. */
  startAnew(): void;
}
