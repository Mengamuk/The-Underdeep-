// Illustrated things, drawn in code: cave backdrops, objects you can work with, and the creatures you meet.
// Every sprite is drawn in a 100 by 100 box with its feet on y=100, and takes its colours from the page's palette.
import { svg } from '../dom.js';

export type Look = 'stone' | 'crystal' | 'fungus' | 'water' | 'soot' | 'machine' | 'garden';

const make = (markup: string, cls = ''): SVGGElement => {
  const g = svg('g', { class: `spr ${cls}`.trim() });
  g.innerHTML = markup;
  return g;
};

const LOOK: Record<Look, { a: string; b: string; glow: string }> = {
  stone: { a: '#3a2d20', b: '#1f1710', glow: '#c79a45' },
  crystal: { a: '#1d3a4a', b: '#10202c', glow: '#4eaaff' },
  fungus: { a: '#2c3a22', b: '#17200f', glow: '#9fe06a' },
  water: { a: '#1d3140', b: '#0f1c27', glow: '#2fc0ad' },
  soot: { a: '#2e2420', b: '#16100d', glow: '#ff8a3e' },
  machine: { a: '#3c3223', b: '#1b150d', glow: '#f2d58f' },
  garden: { a: '#24402a', b: '#122015', glow: '#6fa85a' },
};

/** The cave around the objects: a ceiling arch, hanging stone, a floor, and a pool of light that follows the look of the place. */
export function backdrop(look: Look, w: number, h: number): SVGGElement {
  const c = LOOK[look];
  const floor = h * 0.78;
  const lights = look === 'crystal'
    ? '<path d="M40 0l8 30-8 8-8-8z M290 0l9 38-9 8-9-8z" fill="#4eaaff" opacity=".5"/>'
    : look === 'fungus' || look === 'garden'
      ? '<circle cx="60" cy="40" r="3" fill="#9fe06a"/><circle cx="300" cy="55" r="2.5" fill="#9fe06a"/><circle cx="210" cy="30" r="2" fill="#9fe06a"/>'
      : look === 'soot'
        ? '<ellipse cx="180" cy="40" rx="70" ry="22" fill="#ff8a3e" opacity=".08"/>'
        : '';
  return make(`
    <defs>
      <linearGradient id="bk-${look}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.b}"/><stop offset="1" stop-color="${c.a}"/></linearGradient>
      <radialGradient id="gl-${look}" cx=".5" cy=".62" r=".6"><stop offset="0" stop-color="${c.glow}" stop-opacity=".38"/><stop offset="1" stop-color="${c.glow}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#bk-${look})"/>
    <path d="M0 0H${w}V${h * 0.3}Q${w * 0.5} ${h * 0.12} 0 ${h * 0.3}z" fill="#0d0a07" opacity=".75"/>
    <path d="M10 0v24l7 12 7-12V0 M70 0v18l5 10 5-10V0 M250 0v26l7 14 7-14V0 M320 0v16l5 9 5-9V0" fill="#0d0a07" opacity=".7"/>
    ${lights}
    <rect width="${w}" height="${h}" fill="url(#gl-${look})"/>
    <path d="M0 ${floor}Q${w * 0.3} ${floor - 9} ${w * 0.55} ${floor - 3}T${w} ${floor - 6}V${h}H0z" fill="#120d08" opacity=".9"/>
    <path d="M0 ${floor + 10}Q${w * 0.4} ${floor + 2} ${w} ${floor + 8}V${h}H0z" fill="#241a10"/>`, 'backdrop');
}

const SPRITES: Record<string, string> = {
  rubble: '<path d="M8 100l12-26 18-8 14 10 18-16 22 18 4 22z" fill="#5a4730"/><path d="M22 100l8-14 12 4 10-10 14 12 8 8z" fill="#7a6040"/><path d="M60 80l8-6 6 8" stroke="#c9b48a" stroke-width="2" fill="none"/>',
  searched: '<path d="M14 100l10-8 14 3 12-5 16 6 14-3 6 7z" fill="#3a2d20"/><path d="M30 92h8 M54 90h10 M72 95h8" stroke="#6b5a40" stroke-width="2"/>',
  dome: '<path d="M6 100V70a44 44 0 0 1 88 0v30z" fill="#6a5b3f"/><path d="M6 100V70a44 44 0 0 1 22-38" stroke="#c79a45" stroke-width="3" fill="none"/><path d="M20 100l10-22 12 6 10-12 16 14 12-2 10 16z" fill="#4a3a29"/><path d="M38 100V84a12 12 0 0 1 24 0v16z" fill="#16100a"/><circle cx="50" cy="40" r="5" fill="#f2d58f" opacity=".7"/>',
  vein: '<path d="M2 100l6-70 24-18 30 6 32 30 4 52z" fill="#33302e"/><path d="M22 30l22 20-4 50 14-46 22-26 M52 22l-8 28" stroke="#4eaaff" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M22 30l22 20-4 50 14-46 22-26" stroke="#bfe3ff" stroke-width="2" fill="none"/>',
  garden: '<path d="M0 100h100V84q-20-8-50 0T0 84z" fill="#27402a"/><path d="M50 90V40 M50 70c-14-4-22-14-22-28 14 2 22 12 22 28z M50 62c14-4 22-14 22-28-14 2-22 12-22 28z M50 50c-8-2-14-8-14-18 8 2 14 8 14 18z" stroke="#6fa85a" stroke-width="3" fill="#4d8a46"/><circle cx="30" cy="80" r="6" fill="#9fe06a"/><circle cx="72" cy="78" r="5" fill="#9fe06a"/><circle cx="52" cy="30" r="4" fill="#f2d58f"/>',
  drop: '<path d="M0 100V56h38l8 6v38z" fill="#4a3a29"/><path d="M46 62q22 8 22 38H46z" fill="#16100a"/><path d="M68 100q0-30 32-38v38z" fill="#2c4a2a"/><path d="M40 56v30" stroke="#c9b48a" stroke-width="3"/><circle cx="82" cy="82" r="5" fill="#9fe06a"/><circle cx="70" cy="92" r="3" fill="#6fa85a"/>',
  archive: '<path d="M0 100V80q50-12 100 0v20z" fill="#1d3140"/><path d="M26 82V24h48v58" stroke="#c79a45" stroke-width="5" fill="#0a0806"/><path d="M34 82V32h32v50z" fill="#0f1c27"/><path d="M0 88q12-6 25 0t25 0 25 0 25 0" stroke="#2fc0ad" stroke-width="2" fill="none"/>',
  bones: '<path d="M0 100l8-12 84 0 8 12z" fill="#4a3a29"/><path d="M14 88Q20 30 54 28 M30 88Q36 40 64 38 M48 88Q54 50 76 50" stroke="#eadcb8" stroke-width="6" stroke-linecap="round" fill="none"/>',
  lift: '<path d="M14 100V8 M86 100V8" stroke="#7d6128" stroke-width="5"/><path d="M22 36h56v52H22z" fill="#2b2218" stroke="#c79a45" stroke-width="4"/><path d="M22 36l56 52 M78 36L22 88" stroke="#c79a45" stroke-width="2"/><circle cx="50" cy="14" r="8" fill="none" stroke="#c79a45" stroke-width="4"/>',
  machine: '<path d="M6 100V44h88v56z" fill="#3c3223" stroke="#7d6128" stroke-width="3"/><circle cx="34" cy="64" r="16" fill="none" stroke="#c79a45" stroke-width="5" stroke-dasharray="7 5"/><circle cx="34" cy="64" r="5" fill="#c79a45"/><circle cx="72" cy="58" r="10" fill="none" stroke="#c79a45" stroke-width="4" stroke-dasharray="5 4"/><path d="M60 80h28M60 88h20" stroke="#7d6128" stroke-width="3"/><circle cx="84" cy="30" r="6" fill="#2fc0ad"/><path d="M84 36v8" stroke="#2fc0ad" stroke-width="3"/>',
  nest: '<path d="M8 100q0-30 42-30t42 30z" fill="#a89a78"/><path d="M16 94q34-18 68 0 M24 86q26-12 52 0 M32 98q18-8 36 0" stroke="#eadcb8" stroke-width="3" fill="none"/><path d="M40 80l8-12 6 10 8-8" stroke="#6b5a40" stroke-width="2" fill="none"/>',
  gate: '<path d="M10 100V20h80v80" stroke="#7d6128" stroke-width="6" fill="#120d08"/><path d="M28 20v80 M50 20v80 M72 20v80" stroke="#5a4730" stroke-width="5"/><path d="M14 60q36 14 72 0 M14 68q36 14 72 0" stroke="#a8553a" stroke-width="4" fill="none"/><rect x="42" y="56" width="16" height="18" rx="3" fill="#c79a45"/>',
  haze: '<ellipse cx="50" cy="60" rx="46" ry="34" fill="#ffb23e" opacity=".25"/><ellipse cx="50" cy="70" rx="34" ry="24" fill="#ffb23e" opacity=".25"/><path d="M30 100V70 M30 84c-10-2-14-10-14-18 10 2 14 8 14 18z M62 100V62 M62 78c10-2 14-10 14-18-10 2-14 8-14 18z" stroke="#6fa85a" stroke-width="3" fill="#4d8a46"/><circle cx="44" cy="46" r="3" fill="#ffd27a"/><circle cx="70" cy="40" r="2.5" fill="#ffd27a"/><circle cx="24" cy="52" r="2" fill="#ffd27a"/>',
  crack: '<path d="M0 100l10-8 30 2 12-10 40 10v6z" fill="#2c2118"/><path d="M52 8l-8 30 10 14-8 22 6 26h8l-4-28 8-22-10-14 6-28z" fill="#050403"/><path d="M52 8l-8 30" stroke="#7d6128" stroke-width="1.5"/>',
  pickup: '<path d="M50 94l-18-8V68l18-10 18 10v18z" fill="#2fc0ad" opacity=".95"/><path d="M50 58v36 M32 68l18 10 18-10" stroke="#bff5ee" stroke-width="2" fill="none"/><circle cx="50" cy="38" r="3" fill="#f2d58f"/><path d="M50 26v6 M38 36h6 M56 36h6" stroke="#f2d58f" stroke-width="2"/>',
  wall: '<path d="M6 100V20l20-14 20 10 22-8 20 16v76z" fill="#1d3a4a"/><path d="M24 80V30 M44 84V24 M64 80V34 M82 84V40" stroke="#4eaaff" stroke-width="5" stroke-linecap="round"/><path d="M12 60q10-6 20 0t20 0 20 0 18 0" stroke="#bfe3ff" stroke-width="2" fill="none" opacity=".7"/>',
  cache: '<path d="M22 100l-4-34h64l-4 34z" fill="#6a4a2a" stroke="#c79a45" stroke-width="3"/><path d="M30 66q0-24 20-24t20 24" stroke="#c79a45" stroke-width="4" fill="none"/><path d="M36 76h28" stroke="#c79a45" stroke-width="3"/>',
  door: '<path d="M16 100V20q34-18 68 0v80z" fill="#241a10" stroke="#c79a45" stroke-width="5"/><path d="M50 14v86" stroke="#7d6128" stroke-width="3"/><circle cx="62" cy="62" r="4" fill="#f2d58f"/>',
  hatch: '<path d="M10 100V50q40-34 80 0v50z" fill="#2b2218" stroke="#c79a45" stroke-width="5"/><path d="M26 100V60q24-18 48 0v40z" fill="#f2d58f" opacity=".35"/><path d="M50 36v8" stroke="#f2d58f" stroke-width="4"/>',
  sign: '<path d="M50 14l3 8 8 1-6 6 2 8-7-4-7 4 2-8-6-6 8-1z" fill="#f2d58f"/>',
  generic: '<path d="M14 100V50l36-24 36 24v50z" fill="#4a3a29" stroke="#c79a45" stroke-width="3"/><path d="M34 100V66h32v34z" fill="#16100a"/>',
  // creatures
  gnawling: '<ellipse cx="46" cy="76" rx="30" ry="18" fill="#5a4730"/><circle cx="76" cy="66" r="14" fill="#6b5538"/><path d="M84 60l8-8 M82 58l4-12" stroke="#5a4730" stroke-width="3"/><path d="M78 74l8 3-2-6z M82 72l8 2" fill="#f4eed8"/><circle cx="80" cy="63" r="3" fill="#ff5a3c"/><path d="M26 90l-6 10 M40 92l-2 8 M58 92l2 8 M70 90l4 10" stroke="#3a2d20" stroke-width="4"/><path d="M18 74q-14 0-16 14" stroke="#6b5538" stroke-width="4" fill="none"/>',
  glimmerjaw: '<path d="M30 20l12 30-8 40 M70 20L58 50l8 40" stroke="#d9e8f0" stroke-width="6" stroke-linecap="round" fill="none"/><ellipse cx="50" cy="52" rx="16" ry="26" fill="#cfe0e8"/><circle cx="50" cy="30" r="14" fill="#dbe9ef"/><path d="M40 38l4 10 6-8 6 8 4-10" fill="#fff" stroke="#bcd" stroke-width="1"/><circle cx="44" cy="28" r="3.5" fill="#4eaaff"/><circle cx="56" cy="28" r="3.5" fill="#4eaaff"/><path d="M34 92l-8 8 M66 92l8 8" stroke="#cfe0e8" stroke-width="5"/>',
  ridge_stalker: '<path d="M0 22h100" stroke="#3a2d20" stroke-width="3"/><path d="M14 22l12 32 M86 22L74 54 M36 22l8 30 M64 22l-8 30" stroke="#6b5a40" stroke-width="6" stroke-linecap="round"/><ellipse cx="50" cy="62" rx="26" ry="18" fill="#7a6a58"/><circle cx="50" cy="44" r="13" fill="#8c7b66"/><circle cx="45" cy="42" r="3" fill="#ffb23e"/><circle cx="55" cy="42" r="3" fill="#ffb23e"/><path d="M42 52l4 8 4-6 4 6 4-8" fill="#f4eed8"/><path d="M26 76l-10 22 M74 76l10 22" stroke="#6b5a40" stroke-width="6" stroke-linecap="round"/>',
  deep_stalker: '<path d="M2 100q-4-50 28-64 20-8 40 0 30 14 28 64z" fill="#2c231b"/><path d="M14 100q2-30 20-38 M86 100q-2-30-20-38" stroke="#4a3a29" stroke-width="5" fill="none"/><circle cx="38" cy="52" r="5" fill="#ff5a3c"/><circle cx="62" cy="52" r="5" fill="#ff5a3c"/><path d="M30 70l6 12 8-10 6 12 6-12 8 10 6-12" fill="#f4eed8"/><path d="M10 20l10 22 M90 20L80 42" stroke="#4a3a29" stroke-width="7" stroke-linecap="round"/>',
};

export const spriteNames = Object.keys(SPRITES);

/** A sprite, positioned so its base sits at (x, y) and scaled to `size` pixels wide. */
export function sprite(name: string, x: number, y: number, size: number, cls = ''): SVGGElement {
  const s = size / 100;
  const g = make(SPRITES[name] ?? SPRITES.generic!, cls);
  g.setAttribute('transform', `translate(${x - size / 2} ${y - size}) scale(${s})`);
  return g;
}

/** Which sprite stands for which point of interest. Anything unlisted falls back to a plain doorway. */
const BY_POI: Record<string, string> = {
  rotunda_dome: 'dome', vein_wall: 'vein', garden_heart: 'garden', garden_drop: 'drop', archive_door: 'archive', gut_bones: 'bones', the_lift: 'lift',
  the_machine: 'machine', the_nest: 'nest', sealed_gate: 'gate', spore_hollow: 'haze', hairline_crack: 'crack', fallen_shard: 'pickup', rubble_pile: 'rubble', humming_wall: 'wall',
};
export const spriteForPoi = (poiId: string): string => BY_POI[poiId] ?? 'generic';
export const spriteForEnemy = (enemyId: string): string => (SPRITES[enemyId] ? enemyId : 'gnawling');

/** The look of a place, worked out from what is there. */
export function lookOf(ids: { pois: string[]; salvage: string[] }): Look {
  const p = ids.pois;
  if (p.includes('garden_heart') || p.includes('garden_drop') || p.includes('spore_hollow')) return 'garden';
  if (p.includes('the_machine') || p.includes('the_lift') || p.includes('rotunda_dome')) return 'machine';
  if (p.includes('vein_wall') || p.includes('the_hollow') || p.includes('fallen_shard')) return 'crystal';
  if (p.includes('archive_door')) return 'water';
  if (ids.salvage.includes('glimmer_shard')) return 'crystal';
  if (ids.salvage.includes('spore_pod')) return 'fungus';
  if (ids.salvage.includes('brass_cog')) return 'soot';
  if (ids.salvage.includes('bandage')) return 'water';
  return 'stone';
}
