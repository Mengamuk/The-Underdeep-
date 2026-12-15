// Reusable pieces. Each returns plain DOM and knows nothing about game rules.
import { button, h, type Child } from '../dom.js';

export const page = (...children: Child[]): HTMLElement => h('section', { class: 'page' }, ...children);
export const eyebrow = (text: string): HTMLElement => h('div', { class: 'eyebrow' }, text);
export const prose = (text: string, extra = ''): HTMLElement => h('p', { class: `prose ${extra}`.trim() }, text);
export const faint = (text: string): HTMLElement => h('p', { class: 'faint' }, text);
export const heading = (text: string): HTMLElement => h('h3', {}, text);

/** A large tappable row: a label with an optional line of detail. */
export function choice(label: string, detail: string | null, onClick: () => void, opts: { disabled?: boolean } = {}): HTMLButtonElement {
  const b = button('choice', onClick, h('span', { class: 'label' }, label), detail ? h('span', { class: 'desc' }, detail) : null);
  if (opts.disabled) b.setAttribute('aria-disabled', 'true');
  return b;
}

export const small = (label: string, onClick: () => void): HTMLButtonElement => button('small', onClick, label);

/** A titled entry in a list, with a description and optional actions on the right. */
export function row(title: string, detail: string | null, ...actions: Child[]): HTMLElement {
  return h('li', { class: 'row' }, h('div', { class: 'grow' }, h('strong', {}, title), detail ? h('div', { class: 'desc' }, detail) : null), actions.some(Boolean) ? h('div', { class: 'acts' }, ...actions) : null);
}

export const list = (...rows: Child[]): HTMLElement => h('ul', { class: 'list' }, ...rows);
