// Small line icons, drawn here so the game needs no icon font or image files. All use currentColor.
import type { ItemDef } from '../../systems/inventory/types.js';
import { svg } from '../dom.js';

const PATHS = {
  gear: 'M10.3 3h3.4l.5 2.4 1.7.7 2-1.4 2.4 2.4-1.4 2 .7 1.7 2.4.5v3.4l-2.4.5-.7 1.7 1.4 2-2.4 2.4-2-1.4-1.7.7-.5 2.4h-3.4l-.5-2.4-1.7-.7-2 1.4-2.4-2.4 1.4-2-.7-1.7L3 13.7v-3.4l2.4-.5.7-1.7-1.4-2 2.4-2.4 2 1.4 1.7-.7z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  crystal: 'M12 2l5 7-5 13-5-13z M7 9h10 M10 9l2 13 M14 9l-2 13',
  leaf: 'M5 19C5 10 10 5 20 4c0 10-5 15-14 15z M5 19l8-8',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6 M17 10a2.5 2.5 0 1 0 0-5 M16.5 14c2.6.3 4.5 2.5 4.5 5',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8',
  sword: 'M19 5l-9 9 M16 5h3v3 M7 12l5 5 M5 19l3-3',
  flask: 'M9 3h6 M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3 M7.5 15h9',
  radio: 'M4 9h16v11H4z M8 9l8-5 M15 14.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z M7 17h1',
  hourglass: 'M6 3h12 M6 21h12 M7 3c0 5 3 6 5 9-2 3-5 4-5 9 M17 3c0 5-3 6-5 9 2 3 5 4 5 9',
  skull: 'M12 3a8 8 0 0 0-5 14v3h10v-3a8 8 0 0 0-5-14z M9 12h.01 M15 12h.01 M10 20v-2 M14 20v-2',
  bag: 'M7 8h10l2 12H5z M9 8V6a3 3 0 0 1 6 0v2 M9 13h6',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 5v16 M8 7h7',
  compass: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M15.5 8.5l-2 5-5 2 2-5z',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14',
  home: 'M3 11l9-7 9 7 M5 10v10h14V10 M10 20v-6h4v6',
  lamp: 'M9 3h6 M8 3l-1 4h10l-1-4 M7 7v10a5 5 0 0 0 10 0V7 M12 10v5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  cloak: 'M8 4h8l3 16H5z M9 4c0 3 6 3 6 0',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  flame: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z',
  bell: 'M6 17h12l-1.5-2V10a4.5 4.5 0 0 0-9 0v5z M10 20a2 2 0 0 0 4 0',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.5 1.5 M17.5 17.5L19 19 M19 5l-1.5 1.5 M6.5 17.5L5 19',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z',
  alert: 'M12 4v10 M12 19h.01',
  check: 'M5 12l5 5 9-10',
  wrench: 'M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 1-2-2z',
  door: 'M6 21V4h12v17 M4 21h16 M14 12h.01',
  box: 'M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5 M12 13v9',
  flag: 'M6 3v18 M6 4h11l-2 4 2 4H6',
  menu: 'M4 7h16 M4 12h16 M4 17h16',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, cls = ''): SVGSVGElement {
  const el = svg('svg', { viewBox: '0 0 24 24', class: `icon ${cls}`.trim(), 'aria-hidden': 'true', focusable: 'false' });
  const p = svg('path', { d: PATHS[name] });
  el.append(p);
  return el;
}

const BY_ID: Record<string, IconName> = { flare: 'flame', bell: 'bell', rope: 'gear', crowbar: 'wrench', glimmer_shard: 'crystal', glimmer_tooth: 'star' };
const BY_CATEGORY: Record<ItemDef['category'], IconName> = { weapon: 'sword', tool: 'wrench', garment: 'cloak', light: 'lamp', consumable: 'flask', material: 'leaf', relic: 'crystal', curio: 'star' };

export const itemIcon = (def: Pick<ItemDef, 'id' | 'category'>): IconName => BY_ID[def.id] ?? BY_CATEGORY[def.category];
