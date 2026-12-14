// Presentation only. Renders GameState as a field journal and forwards choices to the engine.
// It never decides whether anything succeeds and shows no numbers, bars or probabilities.
import { loadContent } from '../content/index.js';
import { directionName, hexKey, neighbours } from '../engine/hex.js';
import { beginScene, hexAt, moveTo, newGame, sceneAvailable } from '../engine/game.js';
import { deserializeGame, serializeGame } from '../engine/persistence.js';
import { availableOptions, choose, leaveEncounter, situation } from '../engine/scene.js';
import type { CodexCategory, GameState, HexDef, StepResult } from '../engine/types.js';

const SAVE_KEY = 'underdeep.save.v2';
const CODEX_KEY = 'underdeep.codex.v2';
const content = loadContent();
const root = document.getElementById('app') as HTMLElement;

type Panel = 'none' | 'self' | 'journal';
let state: GameState | null = loadSave();
let panel: Panel = 'none';
let message = '';
let confirmNew = false;

// ---- storage (every call guarded; storage can be blocked) -------------------------------------

function loadSave(): GameState | null {
  try {
    const s = localStorage.getItem(SAVE_KEY);
    if (s) return deserializeGame(s, content);
  } catch {
    /* fall through to a fresh start */
  }
  return null;
}

function savedCodex(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CODEX_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && id in content.codex) : [];
  } catch {
    return [];
  }
}

function persist(): void {
  if (!state) return;
  try {
    localStorage.setItem(SAVE_KEY, serializeGame(state));
    localStorage.setItem(CODEX_KEY, JSON.stringify(state.codex));
  } catch {
    /* the game still works without storage */
  }
}

// ---- small DOM helpers -------------------------------------------------------------------------

type Child = Node | string | null | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

function button(cls: string, onClick: () => void, ...children: Child[]): HTMLButtonElement {
  const b = h('button', { type: 'button', class: cls }, ...children);
  b.addEventListener('click', onClick);
  return b;
}

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
const count = (n: number) => WORDS[n] ?? 'several';
const itemName = (id: string) => content.items[id]?.name ?? id;
const traitName = (id: string) => content.traits[id]?.name ?? id;

// ---- actions -----------------------------------------------------------------------------------

function commit(next: GameState, scrollToNew = false): void {
  state = next;
  message = '';
  confirmNew = false;
  persist();
  render(scrollToNew);
}

function apply(r: StepResult, scrollToNew = false): void {
  if (r.ok) commit(r.state, scrollToNew);
  else {
    message = r.error;
    render();
  }
}

function startExpedition(traitId: string): void {
  panel = 'none';
  commit(newGame(Date.now() >>> 0, traitId, content, state?.codex ?? savedCodex()));
}

function pressNew(): void {
  // confirm() is unavailable in some hosts, so confirmation is built into the page.
  if (!confirmNew) {
    confirmNew = true;
    message = 'Tap "New" again to close this journal and begin another. Your field notes are kept.';
    render();
    return;
  }
  panel = 'none';
  const codex = state?.codex ?? savedCodex();
  state = null;
  confirmNew = false;
  message = '';
  try {
    localStorage.setItem(CODEX_KEY, JSON.stringify(codex));
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
  render();
}

function togglePanel(p: Panel): void {
  panel = panel === p ? 'none' : p;
  confirmNew = false;
  message = '';
  render();
}

// ---- rendering -----------------------------------------------------------------------------------

function render(scrollToNew = false): void {
  const parts: Child[] = [renderHeader()];
  if (message) parts.push(h('p', { class: 'message', role: 'status' }, message));
  if (!state) parts.push(renderStart());
  else {
    if (panel === 'self') parts.push(renderSelf(state));
    else if (panel === 'journal') parts.push(renderJournal(state));
    else parts.push(state.encounter ? renderEncounter(state) : renderExploration(state));
  }
  root.replaceChildren(...parts.filter((p): p is Node | string => Boolean(p)));
  if (scrollToNew) {
    const first = root.querySelector('[data-new]');
    if (first) first.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
}

function renderHeader(): HTMLElement {
  const where = state ? hexAt(content, state.position)?.name ?? '' : 'A field journal';
  return h(
    'header',
    { class: 'top' },
    h('div', {}, h('h1', {}, 'Underdeep'), h('div', { class: 'where' }, where)),
    state
      ? h(
          'nav',
          { class: 'menu' },
          button(panel === 'self' ? 'tab on' : 'tab', () => togglePanel('self'), 'You'),
          button(panel === 'journal' ? 'tab on' : 'tab', () => togglePanel('journal'), 'Journal'),
          button('tab', pressNew, 'New'),
        )
      : null,
  );
}

function renderStart(): HTMLElement {
  const wrap = h('div', {});
  const known = savedCodex().length;
  wrap.append(
    h(
      'section',
      { class: 'page' },
      h('p', { class: 'prose' }, 'Below the last lantern the world keeps going. Nobody maps it. Nobody comes back and agrees about it. You have a lamp, a coil of rope, a short list of things you do not know, and a blank journal.'),
      known ? h('p', { class: 'faint' }, 'Your earlier field notes are still in the back of the journal.') : null,
      h('h2', { class: 'ask' }, 'What are you, when you set out?'),
    ),
  );
  for (const id of content.startingTraits) {
    const t = content.traits[id]!;
    wrap.append(button('choice', () => startExpedition(id), h('span', { class: 'label' }, t.name), h('span', { class: 'desc' }, t.description)));
  }
  return wrap;
}

function renderExploration(s: GameState): HTMLElement {
  const hex = hexAt(content, s.position)!;
  const wrap = h('div', {});
  wrap.append(
    h(
      'section',
      { class: 'page' },
      h('div', { class: 'eyebrow' }, 'You are at'),
      h('h2', {}, hex.name),
      h('p', { class: 'prose' }, hex.description),
      s.note ? h('p', { class: 'prose note' }, s.note) : null,
      sceneAvailable(s, content) && hex.encounterId
        ? button('choice', () => apply(beginScene(s, content), true), h('span', { class: 'label' }, content.encounters[hex.encounterId]!.title), h('span', { class: 'desc' }, 'Look closer.'))
        : null,
    ),
    h('section', { class: 'page' }, renderMap(s), renderTravel(s)),
  );
  return wrap;
}

const SQRT3 = Math.sqrt(3);
const center = (q: number, r: number, size: number): [number, number] => [size * SQRT3 * (q + r / 2), size * 1.5 * r];

function hexPoints(cx: number, cy: number, size: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push(`${(cx + size * Math.cos(a)).toFixed(1)},${(cy + size * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function knownHex(s: GameState, hex: HexDef): boolean {
  return s.mapRevealed || s.visited.includes(hexKey(hex.coord));
}

function renderMap(s: GameState): SVGSVGElement {
  const size = 40;
  const ns = 'http://www.w3.org/2000/svg';
  const centers = content.map.map((hx) => center(hx.coord.q, hx.coord.r, size));
  const xs = centers.map((c) => c[0]);
  const ys = centers.map((c) => c[1]);
  const pad = size + 6;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `${minX} ${minY} ${Math.max(...xs) + pad - minX} ${Math.max(...ys) + pad - minY}`);
  svg.setAttribute('class', 'map');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Sketch map of nearby places');
  const adjacent = new Set(neighbours(s.position).map(hexKey));
  content.map.forEach((hx, i) => {
    const [cx, cy] = centers[i]!;
    const here = hexKey(hx.coord) === hexKey(s.position);
    const known = knownHex(s, hx);
    const go = adjacent.has(hexKey(hx.coord));
    const poly = document.createElementNS(ns, 'polygon');
    poly.setAttribute('class', ['hex', here ? 'here' : '', known ? '' : 'unknown', go ? 'go' : ''].filter(Boolean).join(' '));
    poly.setAttribute('points', hexPoints(cx, cy, size - 2));
    if (go) poly.addEventListener('click', () => apply(moveTo(s, hx.coord, content), true));
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', String(cx));
    text.setAttribute('y', String(cy + 4));
    text.textContent = known ? hx.name.replace(/^The /, '').split(' ')[0]! : '?';
    svg.append(poly, text);
  });
  return svg;
}

function renderTravel(s: GameState): HTMLElement {
  const box = h('div', { class: 'travel' });
  for (const n of neighbours(s.position)) {
    const hx = hexAt(content, n);
    if (!hx) continue;
    const dir = directionName(s.position, n);
    const known = knownHex(s, hx);
    box.append(
      button('choice', () => apply(moveTo(s, n, content), true), h('span', { class: 'label' }, known ? `Go ${dir}: ${hx.name}` : `Explore ${dir}`), h('span', { class: 'desc' }, known ? 'A place you know of.' : 'An unexplored passage.')),
    );
  }
  return box;
}

function renderEncounter(s: GameState): HTMLElement {
  const enc = s.encounter!;
  const def = content.encounters[enc.defId]!;
  const wrap = h('div', {});
  const page = h('section', { class: 'page' }, h('div', { class: 'eyebrow' }, def.title));
  // Mark where the newest writing begins, so the page can scroll to it.
  let newStart = enc.log.length - 1;
  while (newStart > 0 && enc.log[newStart]!.kind !== 'you') newStart--;
  if (enc.log.length <= 2 || enc.log[newStart]!.kind !== 'you') newStart = Math.max(0, enc.log.length - 1);
  enc.log.forEach((e, i) => {
    const cls = e.kind === 'you' ? 'entry you' : e.kind === 'scene' ? 'entry prose' : 'entry prose result';
    const el = h('p', { class: i < newStart ? `${cls} old` : cls }, e.text);
    if (i === newStart) el.setAttribute('data-new', '');
    page.append(el);
  });
  if (!enc.ended) for (const line of situation(s, content)) page.append(h('p', { class: 'entry state' }, line));
  wrap.append(page);

  if (enc.ended) {
    const r = enc.report;
    wrap.append(
      h(
        'section',
        { class: 'page close' },
        r.codex.length ? h('p', { class: 'gain' }, 'Written in your journal: ' + r.codex.map((id) => content.codex[id]?.title ?? id).join(', ') + '.') : null,
        r.items.length ? h('p', { class: 'gain' }, 'You now carry: ' + r.items.map(itemName).join(', ') + '.') : null,
        r.traits.length ? h('p', { class: 'gain' }, 'Something has changed in you: ' + r.traits.map(traitName).join(', ') + '.') : null,
        button('primary', () => commit(leaveEncounter(s)), 'Close the journal and move on'),
      ),
    );
  } else {
    const list = h('div', { class: 'options' });
    for (const o of availableOptions(s, content)) list.append(button('choice', () => apply(choose(s, o.id, content), true), h('span', { class: 'label' }, o.label)));
    wrap.append(list);
  }
  return wrap;
}

function renderSelf(s: GameState): HTMLElement {
  const c = s.character;
  const traits = h('ul', { class: 'list' });
  for (const t of c.traits) {
    if (!t.revealed) continue;
    const def = content.traits[t.id]!;
    const how = t.origin === 'selected' ? 'chosen' : t.origin === 'acquired' ? 'gained' : 'forced on you';
    traits.append(h('li', {}, h('strong', {}, def.name), h('span', { class: 'faint' }, ` (${how})`), h('div', { class: 'desc' }, def.description)));
  }
  const pack = h('ul', { class: 'list' });
  for (const st of c.inventory) {
    const def = content.items[st.itemId];
    if (def) pack.append(h('li', {}, h('strong', {}, def.name), st.quantity > 1 ? h('span', { class: 'faint' }, `, ${count(st.quantity)}`) : null, h('div', { class: 'desc' }, def.description)));
  }
  return h('section', { class: 'page' }, h('h2', {}, c.name), h('h3', {}, 'What you are'), traits, h('h3', {}, 'What you carry'), pack);
}

const CATEGORY_TITLES: Record<CodexCategory, string> = {
  creature: 'Creatures',
  phenomenon: 'Strange places and things',
  technology: 'Old machinery',
  trait: 'About myself',
};

function renderJournal(s: GameState): HTMLElement {
  const page = h('section', { class: 'page' }, h('h2', {}, 'Field notes'));
  if (s.codex.length === 0) page.append(h('p', { class: 'faint' }, 'The pages are blank. They will not stay that way.'));
  for (const cat of Object.keys(CATEGORY_TITLES) as CodexCategory[]) {
    const entries = s.codex.map((id) => content.codex[id]).filter((e) => e?.category === cat);
    if (!entries.length) continue;
    page.append(h('h3', {}, CATEGORY_TITLES[cat]));
    for (const e of entries) page.append(h('div', { class: 'note-entry' }, h('strong', {}, e!.title), h('p', { class: 'prose' }, e!.note)));
  }
  return page;
}

render();
