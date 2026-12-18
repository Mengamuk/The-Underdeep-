// A hex map drawn as SVG. It draws whatever cells it is given; what they mean is up to the screen.
import type { HexCoord } from '../../core/hex.js';
import { svg } from '../dom.js';

export type CellStyle = 'here' | 'go' | 'plain' | 'unknown' | 'glimpsed' | 'visited' | 'explored';
export type CellMark = 'hostile' | 'refuge';

export interface MapCell {
  coord: HexCoord;
  label: string;
  style: CellStyle;
  marks?: CellMark[];
  tip?: string;
  onClick?: () => void;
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

export function renderHexMap(cells: MapCell[], label: string, size = 40): SVGSVGElement {
  const centers = cells.map((c) => center(c.coord.q, c.coord.r, size));
  const xs = centers.map((c) => c[0]);
  const ys = centers.map((c) => c[1]);
  const pad = size + 6;
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const map = svg('svg', { viewBox: `${minX} ${minY} ${Math.max(...xs) + pad - minX} ${Math.max(...ys) + pad - minY}`, class: 'map', role: 'img', 'aria-label': label });
  cells.forEach((cell, i) => {
    const [cx, cy] = centers[i]!;
    const g = svg('g', { class: `cell ${cell.style}${cell.onClick ? ' tappable' : ''}` });
    if (cell.tip) {
      const t = svg('title', {});
      t.textContent = cell.tip;
      g.append(t);
    }
    g.append(svg('polygon', { class: 'hex-shadow', points: hexPoints(cx, cy + 3, size - 2) }), svg('polygon', { class: 'hex', points: hexPoints(cx, cy, size - 2) }));
    if (cell.label) {
      const text = svg('text', { x: String(cx), y: String(cy + (cell.style === 'here' ? 16 : 4)) });
      text.textContent = cell.label;
      g.append(text);
    }
    if (cell.style === 'here') {
      // A small figure with a lamp: you are here.
      g.append(svg('circle', { cx: String(cx), cy: String(cy - 12), r: '5', class: 'me-head' }), svg('path', { d: `M${cx - 8} ${cy + 6}c0-8 4-12 8-12s8 4 8 12z`, class: 'me-body' }));
    }
    for (const mark of cell.marks ?? []) {
      const mx = cx + (mark === 'hostile' ? size * 0.5 : -size * 0.5);
      const my = cy - size * 0.5;
      g.append(svg('circle', { cx: String(mx), cy: String(my), r: '9', class: `mark ${mark}` }));
      const glyph = svg('text', { x: String(mx), y: String(my + 4), class: 'mark-glyph' });
      glyph.textContent = mark === 'hostile' ? '!' : '⌂';
      g.append(glyph);
    }
    if (cell.onClick) g.addEventListener('click', cell.onClick);
    map.append(g);
  });
  return map;
}
