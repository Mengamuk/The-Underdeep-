import type { ConditionDef } from '../systems/character/types.js';

/** Injuries and temporary states. They heal; traits do not. */
export const CONDITIONS: ConditionDef[] = [
  {
    id: 'old_wound',
    name: 'Old Wound',
    description: 'It aches when the weather turns, which underground means always.',
    note: 'I came away from that hurt, and favour it still. It will fade, I think, if I give it time.',
    tags: ['clumsy'],
    fadesAfter: 2,
  },
];
