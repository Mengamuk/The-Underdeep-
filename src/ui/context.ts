// What a screen is allowed to know about the app. Screens render state and forward choices;
// they never decide whether anything succeeds.
import type { Content, GameState, StepResult } from '../state/types.js';

export type Tab = 'refuge' | 'world' | 'character' | 'inventory' | 'journal';
export const TABS: { id: Tab; label: string }[] = [
  { id: 'refuge', label: 'Refuge' },
  { id: 'world', label: 'World' },
  { id: 'character', label: 'Character' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'journal', label: 'Journal' },
];

/** Interface state that is not part of the game: which tab, which sub-view. Never saved. */
export interface ViewState {
  tab: Tab;
  worldView: 'region' | 'world';
  refugeRoom: string | null;
}

export interface Ctx {
  state: GameState;
  content: Content;
  view: ViewState;
  /** Replace the game state (and save it). */
  commit(next: GameState, scrollToNew?: boolean): void;
  /** Commit a successful step; show the reason for a refused one. */
  apply(r: StepResult, scrollToNew?: boolean): void;
  say(text: string): void;
  show(tab: Tab): void;
  /** Change a piece of view state and redraw. */
  setView(patch: Partial<ViewState>): void;
}
