import type { EncounterDef } from '../../systems/scene/types.js';
import { addV, any, chance, codex, f, gain, give, item, setF, setV, tag, take, v } from '../dsl.js';

// Hidden rules:
//  - the tenant comes back at dusk; each lingering act (bones, materials, tunnel, waiting) brings it closer
//  - quiet, muffled characters slip away or watch unseen; clumsy ones do not
//  - what you read, and in which order, decides what you understand (all three clues give the full picture)
//  - the tenant eats Glimmerjaws: an offering of a tooth makes the Hollow safer; burning the nest makes an enemy
export const emptyNest: EncounterDef = {
  id: 'empty_nest',
  title: 'The Empty Nest',
  replay: 'always',
  starts: [
    { when: [f('w_nest_burned')], node: 'ash' },
    {
      when: [f('visits_empty_nest', 2)],
      node: 'nest',
      text: 'Fresh marks since your last visit. It has been back.',
      fx: [setV('returning', 1), codex('tenant_sign')],
    },
    { node: 'nest', fx: [codex('tenant_sign')] },
  ],
  nodes: {
    nest: {
      id: 'nest',
      intro:
        'A bowl of matted fibre sits in the angle of two crags, big enough to lie down in, wide enough for something that does not lie down as you do. Bones are heaped at one side. Long scratches climb the walls. Nothing is in it.',
      state: [
        { when: [v('watching')], text: 'You are folded into the crevice, very still.' },
        { when: [v('returning', 2)], text: 'Far off, in the tunnel behind the nest, claws are ticking on stone. Patient. Unhurried.' },
      ],
      options: [
        {
          id: 'bedding',
          label: 'Part the matted bedding with your hands',
          once: true,
          outcomes: [
            {
              chance: chance(0.7, [tag('observant'), 0.2]),
              text: 'Warm at the core: it left within the day. The fibre is shed down, and woven through it, small bones, picked clean.',
              fx: [setV('c_bed', 1), addV('clues', 1)],
            },
            { text: 'Matted fibre and a smell of wet iron. You are not sure what you are looking at.', fx: [setV('c_bed', 1)] },
          ],
        },
        {
          id: 'claws',
          label: 'Read the scratches on the walls',
          once: true,
          outcomes: [
            {
              when: [tag('tracking')],
              text: 'They climb. Four toes, reaching high, and one dragging mark where a hind limb trails. It hunts from the ceiling and lets itself fall.',
              fx: [setV('c_claw', 1), addV('clues', 1)],
            },
            {
              chance: chance(0.6, [tag('observant'), 0.2]),
              text: 'Long, parallel gouges, higher than you can reach. It climbs, or it is very large. Possibly both.',
              fx: [setV('c_claw', 1), addV('clues', 1)],
            },
            { text: 'Scratches. Many, old and new, and no sense in them.' },
          ],
        },
        {
          id: 'bones',
          label: 'Sift through the bone pile',
          once: true,
          outcomes: [
            {
              text: 'Cave-fish, mostly. And in the middle, the snapped jaw of a Glimmerjaw, its teeth gone dull. Whatever lives here eats them.',
              fx: [setV('c_bone', 1), addV('clues', 1), addV('returning', 1)],
            },
          ],
        },
        {
          id: 'tunnel',
          label: 'Follow the drag marks to the tunnel mouth',
          once: true,
          outcomes: [
            {
              chance: chance(0.65, [tag('quiet'), 0.15], [tag('tracking'), 0.15]),
              text: 'Fresh droppings, glittering with crystal dust, and a cold draught. The tunnel runs toward the Hollow.',
              fx: [setV('c_track', 1), addV('clues', 1), addV('returning', 1)],
            },
            {
              text: 'Dark, and a sound at the far end that might be breathing. You decide it was not.',
              fx: [setV('c_track', 1), addV('returning', 1)],
            },
          ],
        },
        {
          id: 'fresh',
          label: 'Look closely at the fresh droppings',
          when: [f('visits_empty_nest', 2)],
          once: true,
          outcomes: [{ text: 'Still wet. It came back last night and will again at dusk.', fx: [addV('clues', 1)] }],
        },
        {
          id: 'down',
          label: 'Gather the soft down from the bedding',
          once: true,
          outcomes: [{ text: 'It is warm and astonishingly soft. You stuff a handful into your pack and it swallows every sound.', fx: [give('nest_down'), addV('returning', 1)] }],
        },
        {
          id: 'scale',
          label: 'Pry a shed scale from the wall',
          when: [any(tag('force'), tag('blade'))],
          once: true,
          outcomes: [
            {
              chance: chance(0.7, [tag('clumsy'), -0.2]),
              text: 'It comes away with a crack: a plate the size of a saucer, tough as horn.',
              fx: [give('shed_scale'), addV('returning', 1)],
            },
            { text: 'The tool rings off the stone like a struck bell, and the sound runs a long way into the tunnel.', fx: [addV('returning', 2)] },
          ],
        },
        {
          id: 'interpret',
          label: 'Piece together what lived here',
          when: [v('clues', 3)],
          once: true,
          outcomes: [
            {
              when: [v('c_bed'), v('c_claw'), v('c_bone')],
              text: 'It comes together like a drawn picture: a solitary ceiling hunter, a feeder on Glimmerjaws, returning to this bed at dusk. It is not hunting you. It does not know you exist. Not yet.',
              fx: [setF('k_tenant'), gain('reader_of_signs'), codex('the_tenant')],
            },
            { text: 'Large, patient, and a returner. You cannot say more than that, and you suspect you have missed something.', fx: [setF('k_tenant_partial')] },
          ],
        },
        {
          id: 'offer',
          label: 'Leave a Glimmerjaw tooth among the bones',
          when: [f('k_tenant'), item('glimmer_tooth')],
          outcomes: [
            {
              text: 'You set it among the bones the way you might leave bread for a stray. Somewhere in the stone, you feel something decide not to mind you.',
              fx: [take('glimmer_tooth'), setF('w_tenant_fed')],
              end: 'success',
            },
          ],
        },
        {
          id: 'burn',
          label: 'Burn the nest',
          when: [item('flare')],
          outcomes: [
            {
              text: 'The fibre catches with a sigh. Smoke funnels down the tunnel, and far away, something screams once.',
              fx: [take('flare'), setF('w_nest_burned'), setV('returning', 3)],
            },
          ],
        },
        {
          id: 'wait',
          label: 'Fold yourself into a crevice and wait for it',
          outcomes: [
            {
              when: [tag('spore_cough')],
              text: 'Time passes. A cough claws up your throat, and you smother it in your sleeve with your heart going like a hammer. The ticking in the tunnel does not change. You are fairly sure you got away with it.',
              fx: [setV('watching', 1), addV('returning', 2), setF('coughed')],
            },
            { text: 'Time passes, a great deal of it, and your knees go numb.', fx: [setV('watching', 1), addV('returning', 2)] },
          ],
        },
        {
          id: 'slip',
          label: 'Gather what you have learned and slip away',
          when: [v('clues')],
          outcomes: [
            { when: [f('k_tenant')], text: 'You leave quietly, and a little taller. You know whose house this is.', end: 'success' },
            { text: 'You leave quietly with half a story, which is the kind that keeps you awake.', end: 'neutral' },
          ],
        },
        {
          id: 'leave',
          label: 'Leave without touching anything',
          outcomes: [{ text: 'You back away from the nest, the way you would leave a stranger’s bedroom.', end: 'neutral' }],
        },
      ],
    },
    ash: {
      id: 'ash',
      intro: 'Blackened fibre and a smell of scorched hair. The tunnel is silent. Whatever lived here will not forgive this.',
      options: [{ id: 'leave', label: 'Leave', outcomes: [{ text: 'You leave quickly.', end: 'neutral' }] }],
    },
  },
  reactions: [
    {
      when: [v('returning', 3), v('watching')],
      outcomes: [
        {
          chance: chance(0.45, [tag('quiet'), 0.3], [tag('muffle'), 0.2], [tag('clumsy'), -0.2]),
          text: 'It comes down the tunnel like something poured. Pale. The size of a cart. Too many careful hands. It pauses to taste the Glimmerjaw jaw on the bone pile, then moves on, and never once looks your way. You do not breathe for a very long time.',
          fx: [setF('k_tenant_seen'), codex('the_tenant_seen')],
          end: 'success',
        },
        {
          text: 'A head the size of a door swings round to your crevice. You do not remember running, only the tunnel mouth, and the camp lights, and the sound behind you of something that has decided not to bother.',
          end: 'setback',
          toCamp: true,
        },
      ],
    },
    {
      when: [v('returning', 3)],
      outcomes: [
        {
          chance: chance(0.4, [tag('quiet'), 0.3], [tag('muffle'), 0.2], [tag('clumsy'), -0.2]),
          text: 'You hear it in time, the tick of claws, and slip out through the back crack as it comes in the front. You never see it. You are not sorry.',
          end: 'neutral',
        },
        {
          text: 'It is in the tunnel mouth before you hear it. You drop what you are holding and run.',
          end: 'setback',
          toCamp: true,
        },
      ],
    },
  ],
};
