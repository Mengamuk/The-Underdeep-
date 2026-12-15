// Tiny DOM helpers shared by every screen and component.
export type Child = Node | string | null | false | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

export function button(cls: string, onClick: () => void, ...children: Child[]): HTMLButtonElement {
  const b = h('button', { type: 'button', class: cls }, ...children);
  b.addEventListener('click', onClick);
  return b;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

const WORDS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
export const count = (n: number): string => WORDS[n] ?? 'several';
