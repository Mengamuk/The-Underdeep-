// The app shell. It owns the interface state, loads and saves, and decides which screen is shown.
// It never decides whether anything succeeds: every rule lives in the systems.
import { loadContent } from '../content/index.js';
import { newGame, syncRefuge } from '../state/game.js';
import { loadGame, normalizeCodex, serializeGame } from '../state/persistence.js';
import type { GameState, StepResult } from '../state/types.js';
import { currentHex } from '../state/game.js';
import { button, h, type Child } from './dom.js';
import { TABS, type Ctx, type Tab, type ViewState } from './context.js';
import { renderTabBar } from './components/tabbar.js';
import { renderCharacter } from './screens/character.js';
import { renderInventory } from './screens/inventory.js';
import { renderJournal } from './screens/journal.js';
import { renderRefuge } from './screens/refuge.js';
import { renderStart } from './screens/start.js';
import { renderWorld } from './screens/world.js';

const SAVE_KEY = 'underdeep.save.v3';
const LEGACY_SAVE_KEY = 'underdeep.save.v2';
const CODEX_KEY = 'underdeep.codex.v2';

export function start(root: HTMLElement): void {
  const content = loadContent();
  let state: GameState | null = null;
  let message = '';
  let confirmNew = false;
  const view: ViewState = { tab: 'world', worldView: 'region', refugeRoom: null };

  // ---- storage (every call guarded; storage can be blocked) ------------------------------------
  const read = (key: string): string | null => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string | null): void => {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      /* the game still works without storage */
    }
  };
  const savedCodex = (): string[] => {
    try {
      return normalizeCodex(JSON.parse(read(CODEX_KEY) ?? '[]'), content);
    } catch {
      return [];
    }
  };
  const persist = (): void => {
    if (!state) return;
    write(SAVE_KEY, serializeGame(state));
    write(CODEX_KEY, JSON.stringify(state.codex));
  };
  const loadSave = (): GameState | null => {
    // A v3 save if there is one; otherwise the old prototype's save, which is migrated on the way in.
    for (const key of [SAVE_KEY, LEGACY_SAVE_KEY]) {
      const raw = read(key);
      if (!raw) continue;
      try {
        return loadGame(raw, content).state;
      } catch {
        /* try the next, then fall through to a fresh start */
      }
    }
    return null;
  };

  // ---- actions ----------------------------------------------------------------------------------
  const ctxFor = (s: GameState): Ctx => ({
    state: s,
    content,
    view,
    commit: (next, scroll = false) => {
      const startedScene = !s.encounter && !!next.encounter;
      state = next;
      message = '';
      confirmNew = false;
      if (startedScene) view.tab = 'world';
      persist();
      render(scroll);
    },
    apply: (r: StepResult, scroll = false) => {
      if (r.ok) ctxFor(s).commit(r.state, scroll);
      else {
        message = r.error;
        render();
      }
    },
    say: (text) => {
      message = text;
      render();
    },
    show: (tab) => {
      view.tab = tab;
      confirmNew = false;
      message = '';
      render();
    },
    setView: (patch) => {
      Object.assign(view, patch);
      render();
    },
  });

  const begin = (traitId: string): void => {
    view.tab = 'world';
    view.worldView = 'region';
    view.refugeRoom = null;
    state = newGame(Date.now() >>> 0, traitId, content, state?.codex ?? savedCodex());
    message = '';
    persist();
    render();
  };

  const pressNew = (): void => {
    // confirm() is unavailable in some hosts, so confirmation is built into the page.
    if (!confirmNew) {
      confirmNew = true;
      message = 'Tap "New" again to close this journal and begin another. Your field notes are kept.';
      render();
      return;
    }
    const codex = state?.codex ?? savedCodex();
    state = null;
    confirmNew = false;
    message = '';
    write(CODEX_KEY, JSON.stringify(codex));
    write(SAVE_KEY, null);
    write(LEGACY_SAVE_KEY, null);
    render();
  };

  // ---- rendering --------------------------------------------------------------------------------
  const SCREENS: Record<Tab, (c: Ctx) => HTMLElement> = {
    refuge: renderRefuge,
    world: renderWorld,
    character: renderCharacter,
    inventory: renderInventory,
    journal: renderJournal,
  };

  function header(): HTMLElement {
    const where = state ? (view.tab === 'world' ? currentHex(state, content)?.name ?? '' : TABS.find((t) => t.id === view.tab)?.label ?? '') : 'A field journal';
    return h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Underdeep'), h('div', { class: 'where' }, where)), state ? button('tab', pressNew, 'New') : null);
  }

  function render(scrollToNew = false): void {
    const parts: Child[] = [header()];
    if (message) parts.push(h('p', { class: 'message', role: 'status' }, message));
    if (!state) parts.push(renderStart(content, savedCodex().length, begin));
    else {
      parts.push(SCREENS[view.tab](ctxFor(state)));
      parts.push(renderTabBar(view.tab, (t) => ctxFor(state!).show(t)));
    }
    root.replaceChildren(...parts.filter((p): p is Node | string => Boolean(p)));
    if (scrollToNew) {
      const first = root.querySelector('[data-new]');
      if (first) first.scrollIntoView({ block: 'start', behavior: 'smooth' });
      else window.scrollTo({ top: 0 });
    }
  }

  // The Refuge runs on real time: catch up on load, when the page comes back, and now and then.
  const catchUp = (): void => {
    if (!state) return;
    const r = syncRefuge(state, Date.now(), content);
    if (r.ok && r.state !== state) {
      state = r.state;
      persist();
      if (!state.encounter) render();
    }
  };

  state = loadSave();
  catchUp();
  render();
  setInterval(catchUp, 30_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) catchUp();
  });
}
