// The app shell. It owns the interface state, loads and saves, and decides which screen is shown.
// It never decides whether anything succeeds: every rule lives in the systems.
import { clockOf } from '../core/time.js';
import { loadContent } from '../content/index.js';
import { atRefuge, newGame, settleEncounters, syncRefuge } from '../state/game.js';
import { loadGame, normalizeCodex, serializeGame } from '../state/persistence.js';
import type { GameState, StepResult } from '../state/types.js';
import { slotsUsed } from '../systems/inventory/inventory.js';
import type { Ctx, Tab, ViewState } from './context.js';
import { button, h, type Child } from './dom.js';
import { renderDock } from './components/dock.js';
import { icon } from './components/icons.js';
import { chip, duration } from './components/ui.js';
import { renderCharacter } from './screens/character.js';
import { renderInventory } from './screens/inventory.js';
import { renderJournal } from './screens/journal.js';
import { renderRefuge } from './screens/refuge.js';
import { renderStart } from './screens/start.js';
import { renderWorld } from './screens/world.js';

const SAVE_KEY = 'underdeep.save.v4';
const OLDER_SAVE_KEYS = ['underdeep.save.v3', 'underdeep.save.v2'];
const CODEX_KEY = 'underdeep.codex.v2';

export function start(root: HTMLElement): void {
  const content = loadContent();
  let state: GameState | null = null;
  let message = '';
  let confirmNew = false;
  const view: ViewState = { tab: 'world', worldView: 'region', refugeRoom: null, refugeTab: 'rooms', fightPanel: null, fightArmed: false, callText: null, packSelection: null, gearSelection: null, journalCategory: 'all' };
  const now = (): number => Date.now();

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
    // The newest save if there is one; otherwise an older build's save, which is migrated on the way in.
    for (const key of [SAVE_KEY, ...OLDER_SAVE_KEYS]) {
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
    now,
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
      render(true);
    },
    setView: (patch) => {
      Object.assign(view, patch);
      render();
    },
    startAnew: () => restart(),
  });

  const resetView = (): void => {
    Object.assign(view, { tab: 'world', worldView: 'region', refugeRoom: null, refugeTab: 'rooms', fightPanel: null, fightArmed: false, callText: null, packSelection: null, gearSelection: null, journalCategory: 'all' } satisfies ViewState);
  };

  const begin = (traitId: string): void => {
    resetView();
    state = newGame(now() >>> 0, traitId, content, state?.codex ?? savedCodex());
    message = '';
    persist();
    render(true);
  };

  /** Put the journal away, keeping the field notes, and go back to the start. */
  function restart(): void {
    const codex = state?.codex ?? savedCodex();
    state = null;
    confirmNew = false;
    message = '';
    write(CODEX_KEY, JSON.stringify(codex));
    for (const key of [SAVE_KEY, ...OLDER_SAVE_KEYS]) write(key, null);
    resetView();
    render(true);
  }

  const pressNew = (): void => {
    // confirm() is unavailable in some hosts, so confirmation is built into the page.
    if (!confirmNew) {
      confirmNew = true;
      message = 'Tap the book again to close this journal and begin another. Your field notes are kept.';
      render();
      return;
    }
    restart();
  };

  // ---- rendering --------------------------------------------------------------------------------
  const SCREENS: Record<Tab, (c: Ctx) => HTMLElement> = {
    refuge: renderRefuge,
    world: renderWorld,
    character: renderCharacter,
    inventory: renderInventory,
    journal: renderJournal,
  };

  function topbar(): HTMLElement {
    const bar = h('header', { class: 'topbar' }, h('div', { class: 'brand' }, icon('gear'), h('span', {}, 'Underdeep')));
    if (!state) return bar;
    const clock = clockOf(now(), content.combat.dayCycle);
    const time = chip(clock.night ? 'moon' : 'sun', `${String(clock.hours).padStart(2, '0')}:${String(clock.minutes).padStart(2, '0')}`, clock.night ? 'night' : 'day');
    time.setAttribute('data-clock', '');
    time.setAttribute('title', clock.night ? 'Night in the Underdeep' : 'Daylight above, lamplight below');
    const full = slotsUsed(state.character) >= content.carrySlots;
    bar.append(
      h('div', { class: 'chips' }, time, chip('bag', `${slotsUsed(state.character)}/${content.carrySlots}`, full ? 'warn' : ''), chip('people', String(state.refuge.inhabitants.length))),
      button(`menu-btn${confirmNew ? ' armed' : ''}`, pressNew, icon('book')),
    );
    const menu = bar.querySelector('.menu-btn');
    menu?.setAttribute('aria-label', 'Begin a new journal');
    return bar;
  }

  function render(scrollToNew = false): void {
    // The Refuge can only be reached from inside it; out on the map its section is shut.
    if (state && view.tab === 'refuge' && !atRefuge(state, content)) view.tab = 'world';
    const section = state ? view.tab : 'world';
    document.body.setAttribute('data-section', section);
    root.className = 'shell';
    const stage: Child[] = [];
    if (message) stage.push(h('p', { class: 'message', role: 'status' }, message));
    if (!state) stage.push(renderStart(content, savedCodex().length, begin));
    else stage.push(SCREENS[view.tab](ctxFor(state)));
    const parts: Child[] = [topbar(), h('main', { class: 'stage' }, ...stage)];
    if (state) {
      const attention = !!state.engagement || !!state.pendingReport || !!state.dead;
      parts.push(renderDock(view.tab, (t) => ctxFor(state!).show(t), { world: attention && view.tab !== 'world' }, atRefuge(state, content) ? {} : { refuge: 'Only reachable from inside the Refuge' }));
    }
    root.replaceChildren(...parts.filter((p): p is Node | string => Boolean(p)));
    if (scrollToNew) {
      const first = root.querySelector<HTMLElement>('[data-new]');
      const pane = root.querySelector<HTMLElement>('.wv-opts');
      if (pane) {
        // On the World screen the map stays in view, so only the action panel scrolls.
        window.scrollTo({ top: 0 });
        pane.scrollTop = first ? Math.max(0, first.offsetTop - pane.offsetTop - 4) : 0;
      } else if (first) first.scrollIntoView({ block: 'start', behavior: 'smooth' });
      else window.scrollTo({ top: 0 });
    }
  }

  // ---- real time ---------------------------------------------------------------------------------
  // The Refuge and every fight run on real time. Whatever came due while the page was closed, hidden or
  // asleep is settled here, in the same way and with the same result as if the player had been watching.
  const catchUp = (): void => {
    if (!state) return;
    const before = state;
    const t = now();
    const refuge = syncRefuge(before, t, content);
    const settled = settleEncounters(refuge.ok ? refuge.state : before, t, content);
    const next = settled.ok ? settled.state : refuge.ok ? refuge.state : before;
    if (next === before) return;
    state = next;
    persist();
    const fightChanged = next.engagement !== before.engagement || next.pendingReport !== before.pendingReport || next.dead !== before.dead;
    if (fightChanged || !state.encounter) render();
  };

  const tick = (): void => {
    const t = now();
    root.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => {
      el.textContent = duration(Number(el.getAttribute('data-until')) - t);
    });
    const c = clockOf(t, content.combat.dayCycle);
    root.querySelectorAll<HTMLElement>('[data-clock] span').forEach((el) => {
      el.textContent = `${String(c.hours).padStart(2, '0')}:${String(c.minutes).padStart(2, '0')}`;
    });
  };

  // A save that cannot be read or drawn must never leave a dead page: offer a clean start instead.
  const recovery = (problem: unknown): void => {
    const detail = problem instanceof Error ? problem.message : String(problem);
    root.className = 'shell';
    root.replaceChildren(
      h('main', { class: 'stage' },
        h('section', { class: 'panel' },
          h('h2', {}, 'This journal would not open'),
          h('p', {}, 'Something in the saved journal could not be read. You can begin a new one; your field notes are kept.'),
          h('p', { class: 'muted' }, detail.slice(0, 160)),
          button('primary', () => {
            state = null;
            restart();
          }, 'Begin a new journal'),
        ),
      ),
    );
  };
  try {
    state = loadSave();
    catchUp();
    render();
  } catch (problem) {
    recovery(problem);
  }
  setInterval(() => {
    catchUp();
    tick();
  }, 15_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      catchUp();
      tick();
    }
  });
}
