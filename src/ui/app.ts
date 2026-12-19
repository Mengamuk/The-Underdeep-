// The app shell. It owns the interface state, loads and saves, and decides which screen is shown.
// It never decides whether anything succeeds: every rule lives in the systems.
import { clockOf } from '../core/time.js';
import { loadContent } from '../content/index.js';
import { diffNotices } from './settlement/model.js';
import { diffFx, renderFx } from './fx.js';
import { atRefuge, newGame } from '../state/game.js';
import { catchUp as catchUpState } from '../state/live.js';
import { loadGame, normalizeCodex, serializeGame } from '../state/persistence.js';
import type { GameState, StepResult } from '../state/types.js';
import { slotsUsed } from '../systems/inventory/inventory.js';
import type { Ctx, Tab, ViewState } from './context.js';
import { button, h, type Child } from './dom.js';
import { renderDock } from './components/dock.js';
import { icon } from './components/icons.js';
import { chip, duration } from './components/ui.js';
import { renderCharacter } from './screens/character.js';
import { renderJournal } from './screens/journal.js';
import { renderRefuge } from './screens/refuge.js';
import { renderStart } from './screens/start.js';
import { OWNER_FLAG, OWNER_PASSPHRASE, ownerFromAddress, renderAdmin, renderUnlock, type SimStep } from './admin.js';
import { renderWorld } from './screens/world.js';

const SAVE_KEY = 'underdeep.save.v6';
const OLDER_SAVE_KEYS = ['underdeep.save.v5', 'underdeep.save.v4', 'underdeep.save.v3', 'underdeep.save.v2'];
const CODEX_KEY = 'underdeep.codex.v2';

export function start(root: HTMLElement): void {
  const content = loadContent();
  let state: GameState | null = null;
  let message = '';
  let confirmNew = false;
  const view: ViewState = { tab: 'world', worldView: 'region', refugeBuilding: null, settlementView: 'overview', notices: [], fx: [], fightPanel: null, selected: null, fightArmed: false, callText: null, packSelection: null, gearSelection: null, journalCategory: 'all' };
  const now = (): number => Date.now();
  // The owner's simulation menu: unlocked by address or once on this device; never shown to anyone else.
  let owner = ownerFromAddress();
  let adminPanel: 'closed' | 'unlock' | 'menu' = 'closed';
  let hotspotTaps = 0;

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
  owner = owner || read(OWNER_FLAG) === '1';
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

  // ---- notices ----------------------------------------------------------------------------------
  let noticeId = 0;
  const pushNotices = (texts: string[]): void => {
    for (const text of texts) view.notices.push({ id: ++noticeId, text, at: now() });
    view.notices = view.notices.slice(-3);
  };
  /** Remember what changed in the Refuge between two states, so it can be told briefly. */
  const noteChanges = (before: GameState | null, after: GameState): void => {
    if (before) pushNotices(diffNotices(before, after, content));
  };

  // ---- actions ----------------------------------------------------------------------------------
  const ctxFor = (s: GameState): Ctx => ({
    state: s,
    content,
    view,
    now,
    commit: (next, scroll = false) => {
      noteChanges(s, next);
      state = next;
      message = '';
      confirmNew = false;
      view.fx = diffFx(s, next, content);
      if (next.fight || next.engagement !== s.engagement) view.selected = null;
      if (next.fight && !s.fight) view.tab = 'world';
      persist();
      render(scroll);
    },
    apply: (r: StepResult, scroll = false) => {
      if (r.ok) ctxFor(s).commit(r.state, scroll);
      else {
        if (view.tab === 'refuge') pushNotices([r.error]);
        else message = r.error;
        render();
      }
    },
    say: (text) => {
      if (view.tab === 'refuge') pushNotices([text]);
      else message = text;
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
    settings: () => pressNew(),
    startAnew: () => restart(),
  });

  const resetView = (): void => {
    Object.assign(view, { tab: 'world', worldView: 'region', refugeBuilding: null, settlementView: 'overview', notices: [], fx: [], fightPanel: null, selected: null, fightArmed: false, callText: null, packSelection: null, gearSelection: null, journalCategory: 'all' } satisfies ViewState);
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
      const text = view.tab === 'refuge' ? 'Tap the gear again to close this journal and begin another. Your field notes are kept.' : 'Tap the book again to close this journal and begin another. Your field notes are kept.';
      if (view.tab === 'refuge') pushNotices([text]);
      else message = text;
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
      h('div', { class: 'chips' }, time, chip('bag', `${slotsUsed(state.character)}/${content.carrySlots}`, full ? 'warn' : '')),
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
    // The Refuge has its own header (resources, population, settings), so the general bar steps aside there.
    const parts: Child[] = [state && view.tab === 'refuge' ? null : topbar(), h('main', { class: 'stage' }, ...stage)];
    if (state) {
      const attention = !!state.engagement || !!state.fight || !!state.pendingReport || !!state.dead;
      parts.push(renderDock(view.tab, (t) => ctxFor(state!).show(t), { world: attention && view.tab !== 'world', character: state.character.injuries.length > 0 && view.tab !== 'character' }, atRefuge(state, content) ? {} : { refuge: 'Only reachable from inside the Refuge' }));
    }
    if (!owner && state) {
      // A hidden corner: five quick taps ask for the owner's passphrase.
      const spot = h('div', { class: 'owner-spot', 'aria-hidden': 'true' });
      spot.addEventListener('click', () => {
        hotspotTaps += 1;
        window.setTimeout(() => (hotspotTaps = 0), 3000);
        if (hotspotTaps >= 5) {
          hotspotTaps = 0;
          adminPanel = 'unlock';
          render();
        }
      });
      parts.push(spot);
    }
    if (owner && state) {
      const gear = button('owner-btn', () => {
        adminPanel = adminPanel === 'menu' ? 'closed' : 'menu';
        render();
      }, icon('cog'));
      gear.setAttribute('aria-label', 'Owner menu');
      gear.setAttribute('title', 'Owner menu: speed up the simulation');
      parts.push(gear);
    }
    if (adminPanel === 'unlock' && !owner) {
      parts.push(renderUnlock((phrase) => {
        if (phrase !== OWNER_PASSPHRASE) return false;
        owner = true;
        write(OWNER_FLAG, '1');
        adminPanel = 'menu';
        render();
        return true;
      }, () => { adminPanel = 'closed'; render(); }));
    } else if (adminPanel === 'menu' && owner && state) {
      parts.push(renderAdmin(state, content, now(), runSim, () => { adminPanel = 'closed'; render(); }));
    }
    const overlay = state ? renderFx(view.fx, content) : null;
    view.fx = [];
    if (overlay) parts.push(overlay);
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
    const next = catchUpState(before, t, content);
    if (next === before) return;
    noteChanges(before, next);
    state = next;
    persist();
    const fightChanged = next.engagement !== before.engagement || next.pendingReport !== before.pendingReport || next.dead !== before.dead || next.fight !== before.fight || next.character.health.current !== before.character.health.current;
    if (fightChanged || view.tab === 'refuge') render();
  };

  /** Apply an owner step, then let everything that runs on real time catch up with it. */
  const runSim = (step: SimStep): void => {
    if (!state) return;
    const t = now();
    const r = step(state, t);
    if (!r.ok) return;
    const before = state;
    state = catchUpState(r.state, t, content);
    noteChanges(before, state);
    persist();
    render();
  };

  const tick = (): void => {
    const t = now();
    root.querySelectorAll<HTMLElement>('[data-until]').forEach((el) => {
      el.textContent = duration(Number(el.getAttribute('data-until')) - t);
    });
    if (view.notices.some((n) => t - n.at > 9000)) {
      view.notices = view.notices.filter((n) => t - n.at <= 9000);
      if (view.tab === 'refuge') render();
    }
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
