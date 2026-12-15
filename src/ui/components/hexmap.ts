// A hex map drawn as SVG. It draws whatever cells it is given; what they mean is up to the screen.
import type { HexCoord } from '../../core/hex.js';
import { svg } from '../dom.js';

export type CellStyle = 'here' | 'go' | 'plain' | 'unknown' | 'glimpsed' | 'explored';

export interface MapCell {
  coord: HexCoord;
  label: string;
  style: CellStyle;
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
    const poly = svg('polygon', { class: `hex ${cell.style}`, points: hexPoints(cx, cy, size - 2) });
    if (cell.onClick) poly.addEventListener('click', cell.onClick);
    const text = svg('text', { x: String(cx), y: String(cy + 4) });
    text.textContent = cell.label;
    map.append(poly, text);
  });
  return map;
}
