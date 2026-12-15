// The Refuge's own spatial layout: a grid of rooms, not a hex map.
import { button, h } from '../dom.js';
import type { Room } from '../../systems/refuge/types.js';
import { icon, type IconName } from './icons.js';

const ROOM_ICON: Record<Room['state'], IconName> = { ruined: 'wrench', cleared: 'door', built: 'gear' };

export function renderRoomGrid(rooms: Room[], grid: { w: number; h: number }, facilityName: (id: string) => string, selected: string | null, onPick: (id: string) => void): HTMLElement {
  const el = h('div', { class: 'roomgrid', style: `grid-template-columns: repeat(${grid.w}, 1fr)`, role: 'group', 'aria-label': 'Rooms of the Refuge' });
  for (let y = 0; y < grid.h; y++) {
    for (let x = 0; x < grid.w; x++) {
      const room = rooms.find((r) => r.cell.x === x && r.cell.y === y);
      if (!room) {
        el.append(h('div', { class: 'room empty' }));
        continue;
      }
      const label = room.name.replace(/^The /, '');
      const fac = room.state === 'built' && room.facility ? facilityName(room.facility) : '';
      const sub = fac ? (fac.toLowerCase() === label.toLowerCase() ? 'in use' : fac) : room.state === 'ruined' ? 'ruined' : 'empty';
      el.append(button(`room ${room.state}${room.id === selected ? ' on' : ''}`, () => onPick(room.id), icon(ROOM_ICON[room.state]), h('span', { class: 'rname' }, label), h('span', { class: 'rsub' }, sub)));
    }
  }
  return el;
}
