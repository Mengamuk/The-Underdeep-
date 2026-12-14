import type { CodexDef, Content } from '../engine/types.js';
import { CODEX } from './codex.js';
import { breathingGarden } from './encounters/garden.js';
import { glimmerjaw } from './encounters/glimmerjaw.js';
import { silentLift } from './encounters/lift.js';
import { sleepingMachine } from './encounters/machine.js';
import { emptyNest } from './encounters/nest.js';
import { ITEMS } from './items.js';
import { MAP } from './map.js';
import { TRAITS } from './traits.js';
import { validateContent } from './validate.js';

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Invalid game content:\n- ${problems.join('\n- ')}`);
  }
}

/** Every trait gets a codex entry, written from its own field note. */
function traitEntries(): CodexDef[] {
  return TRAITS.map((t) => ({ id: `trait_${t.id}`, category: 'trait', title: t.name, note: t.note }));
}

export function buildContent(): Content {
  return {
    items: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
    traits: Object.fromEntries(TRAITS.map((t) => [t.id, t])),
    codex: Object.fromEntries([...CODEX, ...traitEntries()].map((c) => [c.id, c])),
    encounters: Object.fromEntries([glimmerjaw, silentLift, breathingGarden, sleepingMachine, emptyNest].map((e) => [e.id, e])),
    map: MAP,
    startingTraits: ['soft_footed', 'tinkerer', 'keen_eyed'],
    startingItems: [
      { item: 'hatchet', qty: 1 },
      { item: 'crowbar', qty: 1 },
      { item: 'rope', qty: 1 },
      { item: 'scarf', qty: 1 },
      { item: 'lamp', qty: 1 },
      { item: 'bell', qty: 2 },
      { item: 'flare', qty: 1 },
    ],
  };
}

export function loadContent(): Content {
  const content = buildContent();
  const problems = validateContent(content);
  if (problems.length) throw new ContentError(problems);
  return content;
}
