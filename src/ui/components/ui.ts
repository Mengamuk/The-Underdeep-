// The shared design language as reusable pieces. Each returns plain DOM and knows nothing about game rules.
import { button, h, type Child } from '../dom.js';
import { icon, type IconName } from './icons.js';

// ---- surfaces ------------------------------------------------------------------------------------

/** A brass-bound stone panel: the basic surface. */
export const page = (...children: Child[]): HTMLElement => h('section', { class: 'panel' }, ...children);
/** A sheet of parchment, for things that are written down: scenes, journal notes, aftermath. */
export const paper = (...children: Child[]): HTMLElement => h('section', { class: 'panel paper' }, ...children);

export const eyebrow = (text: string): HTMLElement => h('div', { class: 'eyebrow' }, text);
export const prose = (text: string, extra = ''): HTMLElement => h('p', { class: `prose ${extra}`.trim() }, text);
export const faint = (text: string): HTMLElement => h('p', { class: 'faint' }, text);
export const heading = (text: string): HTMLElement => h('h3', {}, text);

/** The band that opens every section: a medallion, a title and one line of context. */
export function hero(name: IconName, title: string, sub?: string | null, ...extra: Child[]): HTMLElement {
  return h('header', { class: 'hero' }, h('div', { class: 'medal' }, icon(name)), h('div', { class: 'hero-text' }, h('h2', {}, title), sub ? h('p', {}, sub) : null), ...extra);
}

/** A compact fact with an icon, used in the top bar and elsewhere. */
export function chip(name: IconName, text: string, tone = ''): HTMLElement {
  return h('span', { class: `chip ${tone}`.trim() }, icon(name), h('span', {}, text));
}

export const badge = (text: string, tone = ''): HTMLElement => h('span', { class: `badge ${tone}`.trim() }, text);

/** A banner with a loud icon: an encounter, an aftermath. */
export function banner(tone: 'danger' | 'calm' | 'gain' | 'grave', name: IconName, title: string, sub?: string | null): HTMLElement {
  return h('div', { class: `banner ${tone}` }, h('div', { class: 'banner-icon' }, icon(name)), h('div', {}, h('strong', {}, title), sub ? h('span', {}, sub) : null));
}

// ---- controls ------------------------------------------------------------------------------------

/** A large tappable row: a label with an optional line of detail. */
export function choice(label: string, detail: string | null, onClick: () => void, opts: { disabled?: boolean; icon?: IconName } = {}): HTMLButtonElement {
  const b = button('choice', onClick, opts.icon ? h('span', { class: 'choice-icon' }, icon(opts.icon)) : null, h('span', { class: 'choice-text' }, h('span', { class: 'label' }, label), detail ? h('span', { class: 'desc' }, detail) : null));
  if (opts.disabled) b.setAttribute('aria-disabled', 'true');
  return b;
}

/**
 * A compact action row for dense screens: the label is the action, and a small "i" shows the detail as a
 * tooltip (hover title on a computer, tap on a phone).
 */
export function option(label: string, tip: string | null, onClick: () => void, name?: IconName): HTMLElement {
  const main = button('opt-main', onClick, name ? h('span', { class: 'opt-icon' }, icon(name)) : null, h('span', { class: 'opt-label' }, label));
  const row = h('div', { class: 'opt' }, main);
  if (!tip) return row;
  const bubble = h('div', { class: 'opt-tip', role: 'note', hidden: '' }, tip);
  const info = button('opt-info', () => {
    const open = bubble.hasAttribute('hidden');
    if (open) bubble.removeAttribute('hidden');
    else bubble.setAttribute('hidden', '');
    info.setAttribute('aria-expanded', String(open));
  }, 'i');
  info.setAttribute('aria-label', `About: ${label}`);
  row.setAttribute('title', tip);
  row.append(info, bubble);
  return row;
}

export const small = (label: string, onClick: () => void, tone = ''): HTMLButtonElement => button(`small ${tone}`.trim(), onClick, label);

export function primary(label: string, onClick: () => void, name?: IconName): HTMLButtonElement {
  return button('btn', onClick, name ? icon(name) : null, h('span', {}, label));
}

/** A row of exclusive choices that share one line, for sub-views inside a section. */
export function segmented<T extends string>(items: { id: T; label: string; icon?: IconName; count?: number }[], current: T, onPick: (id: T) => void): HTMLElement {
  const bar = h('div', { class: 'segments', role: 'tablist' });
  for (const it of items) {
    const b = button(`segment${it.id === current ? ' on' : ''}`, () => onPick(it.id), it.icon ? icon(it.icon) : null, h('span', {}, it.label), it.count ? h('em', {}, String(it.count)) : null);
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', String(it.id === current));
    bar.append(b);
  }
  return bar;
}

export type TileKind = 'fight' | 'ability' | 'item' | 'help' | 'wait';

/** A big square action button with an icon, as used for the choices in a fight. */
export function tile(kind: TileKind, name: IconName, title: string, sub: string, onClick: () => void, opts: { disabled?: boolean; on?: boolean } = {}): HTMLButtonElement {
  const b = button(`tile ${kind}${opts.on ? ' on' : ''}`, onClick, h('span', { class: 'tile-icon' }, icon(name)), h('span', { class: 'tile-title' }, title), h('span', { class: 'tile-sub' }, sub));
  if (opts.disabled) b.setAttribute('aria-disabled', 'true');
  b.setAttribute('aria-pressed', String(!!opts.on));
  return b;
}

/** One place in a pack, or one worn slot: an icon, a name, and a count if there is more than one. */
export function slot(opts: { icon?: IconName; name?: string; qty?: number; on?: boolean; tag?: string }, onClick?: () => void): HTMLElement {
  const filled = Boolean(opts.name);
  const kids: Child[] = filled
    ? [h('span', { class: 'slot-icon' }, opts.icon ? icon(opts.icon) : null), h('span', { class: 'slot-name' }, opts.name), opts.qty && opts.qty > 1 ? h('em', { class: 'slot-qty' }, String(opts.qty)) : null, opts.tag ? h('span', { class: 'slot-tag' }, opts.tag) : null]
    : [opts.tag ? h('span', { class: 'slot-tag' }, opts.tag) : null, h('span', { class: 'slot-empty' }, 'empty')];
  const cls = `slot${filled ? '' : ' void'}${opts.on ? ' on' : ''}`;
  if (!filled || !onClick) return h('div', { class: cls }, ...kids);
  const b = button(cls, onClick, ...kids);
  b.setAttribute('aria-pressed', String(!!opts.on));
  return b;
}

// ---- lists ------------------------------------------------------------------------------------------

/** A titled entry in a list, with a description and optional actions on the right. */
export function row(title: string, detail: string | null, ...actions: Child[]): HTMLElement {
  return h('li', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, title), detail ? h('div', { class: 'desc' }, detail) : null), actions.some(Boolean) ? h('div', { class: 'acts' }, ...actions) : null);
}

export const list = (...rows: Child[]): HTMLElement => h('ul', { class: 'list' }, ...rows);

// ---- time -------------------------------------------------------------------------------------------

/** "7h 12m", "45m", "less than a minute". Words for a person, not a stopwatch. */
export function duration(ms: number): string {
  if (ms < 60_000) return 'less than a minute';
  const m = Math.floor(ms / 60_000);
  const hrs = Math.floor(m / 60);
  const d = Math.floor(hrs / 24);
  if (d >= 1) return `${d}d ${hrs % 24}h`;
  return hrs >= 1 ? `${hrs}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
}

export function ago(ms: number): string {
  return ms < 60_000 ? 'just now' : `${duration(ms)} ago`;
}
