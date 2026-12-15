import type { Effect, EncounterDef } from '../../systems/scene/types.js';
import { addV, any, chance, codex, f, fmax, gain, give, item, setF, setV, tag, take, v, vmax } from '../dsl.js';

const cycle: Effect = { op: 'var', name: 'phase', add: 1, mod: 4 };

// Hidden rules:
//  - the garden breathes on a count of four: phases 0-1 inhale (safe), 2-3 exhale (spores)
//  - being among the vines on an exhale costs you; a damp scarf halves it; Spore-lung makes you immune
//  - a closed pod can be cut safely; an open one bursts
//  - the dew changes your eyes; fire clears the garden for good
//  - every action takes a beat, including waiting
export const breathingGarden: EncounterDef = {
  id: 'breathing_garden',
  title: 'The Breathing Garden',
  replay: 'always',
  startVars: { phase: 1 },
  starts: [
    { when: [f('w_garden_burned')], node: 'burnt', fx: [codex('breathing_garden')] },
    { node: 'edge', fx: [codex('breathing_garden')] },
  ],
  nodes: {
    edge: {
      id: 'edge',
      intro:
        'Beyond the tunnel mouth the ceiling lifts into a cathedral of hanging vines and swollen pods, pale as lungs. The whole place shivers, very slowly, the way a sleeper’s chest does. On the far side, something glints.',
      state: [
        { when: [v('phase', 2)], text: 'A sweet taste coats your tongue. Fine gold dust drifts between the vines.' },
        { when: [vmax('phase', 1)], text: 'The air is clean and still. The pods hang shut.' },
        { when: [f('k_breath'), v('phase', 2)], text: 'It is breathing out.' },
        { when: [f('k_breath'), vmax('phase', 1)], text: 'It is breathing in.' },
        { when: [v('progress')], text: 'You are among the vines now.' },
        { when: [v('masked')], text: 'The scarf is cold and damp against your face.' },
      ],
      options: [
        {
          id: 'watch',
          label: 'Stand at the edge and watch it breathe',
          when: [vmax('progress', 0)],
          outcomes: [
            { when: [f('k_breath')], text: 'You time your next move to its breath, and it does not disappoint you.' },
            {
              when: [any(v('watched'), tag('observant'))],
              text: 'The swell, the shiver, the gold mist, and then stillness. A slow count of four. The pods gape on the out-breath, and the mist comes then, and only then.',
              fx: [setF('k_breath'), codex('garden_breath')],
            },
            { text: 'Something is happening, slowly. You cannot yet say what.', fx: [addV('watched', 1)] },
          ],
        },
        {
          id: 'mask',
          label: 'Tie the damp scarf over your nose and mouth',
          when: [item('scarf'), vmax('masked', 0)],
          // Tying a scarf is quick work: it should not cost the garden a breath (net zero with the end-of-round beat).
          outcomes: [{ text: 'You tie it tight. It smells of wool and old rain.', fx: [setV('masked', 1), { op: 'var', name: 'phase', add: 3, mod: 4 }] }],
        },
        {
          id: 'advance',
          label: 'Push on through the vines',
          outcomes: [
            { when: [v('phase', 2)], text: 'You wade through the gold mist, ducking under a pod that sags like a held breath.', fx: [addV('progress', 1)] },
            { text: 'You duck under a hanging vine and ease forward between the shut pods.', fx: [addV('progress', 1)] },
          ],
        },
        {
          id: 'wait',
          label: 'Hold still and wait',
          outcomes: [{ text: 'You wait. The garden shivers around you.' }],
        },
        {
          id: 'harvest',
          label: 'Cut a pod free with your hatchet',
          when: [tag('blade')],
          outcomes: [
            { when: [v('phase', 2)], text: 'It bursts open in your face: a gold cloud, thick and sweet.', fx: [addV('spores', 2)] },
            {
              chance: chance(0.85),
              text: 'The pod comes away heavy and warm, as if it had a pulse. You wrap it in cloth.',
              fx: [give('spore_pod')],
            },
            { text: 'The pod splits and sags, useless.' },
          ],
        },
        {
          id: 'dew',
          label: 'Rub the dew from a leaf across your eyes',
          when: [fmax('k_dew', 0)],
          outcomes: [
            {
              chance: chance(0.8),
              text: 'Cold, then bright, then the whole garden resolves in soft detail, each vein of each leaf. You blink and the lamp in your hand looks much too loud.',
              fx: [setF('k_dew'), gain('lantern_eyed')],
            },
            { text: 'It stings, and does nothing else.', fx: [setF('k_dew')] },
          ],
        },
        {
          id: 'burn',
          label: 'Touch a flare to the nearest vine',
          when: [item('flare')],
          outcomes: [
            {
              text: 'The spores catch. A hissing sheet of cold white fire runs the length of the garden and is gone. When it clears the vines are black lace and the way through is open.',
              fx: [take('flare'), setF('w_garden_burned'), setV('progress', 3)],
            },
          ],
        },
        {
          id: 'retreat',
          label: 'Back out of the garden',
          outcomes: [{ text: 'You back out the way you came, slowly, as if it might notice.', end: 'neutral' }],
        },
      ],
    },
    burnt: {
      id: 'burnt',
      intro: 'A black lace of burnt vines, a smell like struck matches, ash falling like snow. The garden is dead, and the air is only air.',
      options: [
        {
          id: 'cross',
          label: 'Walk through to the far side',
          outcomes: [
            {
              text: 'The far side is an old stonecutter’s alcove. Scratched into its wall, a tally: three strokes, a gap, two. Someone wanted it remembered.',
              fx: [setF('k_lift_rhythm'), codex('lift_rhythm')],
              end: 'success',
            },
          ],
        },
        { id: 'leave', label: 'Leave the ashes alone', outcomes: [{ text: 'You leave the ashes to settle.', end: 'neutral' }] },
      ],
    },
  },
  guards: [
    {
      when: [v('progress', 3), v('spores', 2)],
      outcomes: [
        {
          text: 'You stumble out of the last vines into cool air, coughing. In an old stonecutter’s alcove, a tally is scratched into the wall: three strokes, a gap, two. Your chest tickles. It will pass, you think.',
          fx: [gain('spore_lung', 'imposed'), setF('k_lift_rhythm'), codex('lift_rhythm')],
          end: 'success',
        },
      ],
    },
    {
      when: [v('progress', 3)],
      outcomes: [
        {
          text: 'You step out of the last vines clean and unhurried. In an old stonecutter’s alcove, a tally is scratched into the wall: three strokes, a gap, two. Someone wanted it remembered.',
          fx: [setF('k_lift_rhythm'), codex('lift_rhythm')],
          end: 'success',
        },
      ],
    },
    {
      when: [v('spores', 3)],
      outcomes: [
        {
          text: 'The world folds up. You crawl back to the tunnel mouth on hands and knees, and lie there tasting sweetness until it fades.',
          fx: [gain('spore_lung', 'imposed')],
          end: 'setback',
          toCamp: true,
        },
      ],
    },
  ],
  reactions: [
    {
      when: [v('progress'), v('phase', 2), tag('spore_resist')],
      outcomes: [{ text: 'The golden dust rolls over you and tastes strangely like home.' }],
    },
    {
      when: [v('progress'), v('phase', 2), v('masked')],
      outcomes: [{ text: 'The garden exhales. The scarf drinks most of it.', fx: [addV('spores', 1)] }],
    },
    {
      when: [v('progress'), v('phase', 2)],
      outcomes: [{ text: 'The garden exhales around you. The gold dust is in your mouth, your nose, your eyes.', fx: [addV('spores', 2)] }],
    },
  ],
  endOfRound: [cycle],
};
