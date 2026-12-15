import type { EncounterDef } from '../../systems/scene/types.js';
import { addV, chance, codex, f, fmax, gain, give, item, revealMap, setF, setV, swap, tag, take, v, vmax } from '../dsl.js';

// Hidden rules:
//  - it reacts to behaviour: light stirs it, noise angers it, patience pleases it
//  - waking it fully (aware 3) smashes your lamp, unless you have fed it first
//  - spore pods calm it; a glimmer shard shows it a light worth answering with a map
//  - a rhythm (three, then two) or a Glimmerjaw tooth opens its hidden panel
//  - listening long enough gets into your bones; Tinkerer + Hum evolves into a whisperer
//  - taking the core kills it for good
export const sleepingMachine: EncounterDef = {
  id: 'sleeping_machine',
  title: 'The Sleeping Machine',
  replay: 'always',
  starts: [
    { when: [f('w_machine_dead')], node: 'dead' },
    { node: 'hall', fx: [codex('sleeping_machine')] },
  ],
  nodes: {
    hall: {
      id: 'hall',
      intro:
        'A machine the size of a barn lies folded in the dust, plates stacked like the scales of something asleep. Somewhere in its chest a mechanism ticks, slowly, patiently, like a clock in an empty house.',
      state: [
        { when: [vmax('aware', 0), vmax('fed', 0)], text: 'It sleeps.' },
        { when: [vmax('aware', 0), v('fed')], text: 'It sighs through its vents, content.' },
        { when: [v('aware', 1), vmax('aware', 1)], text: 'Lenses along its flank have cracked open a finger-width.' },
        { when: [v('aware', 2)], text: 'It is awake, and it is watching you. Plates shift.' },
      ],
      options: [
        {
          id: 'touch',
          label: 'Lay your palm on a warm plate',
          once: true,
          outcomes: [
            { when: [tag('resonant')], text: 'The plate hums back through your bones, as if it knew you.', fx: [setF('k_machine_warm')] },
            { text: 'Warm, like a sleeping animal. Under your hand something turns over.', fx: [setF('k_machine_warm')] },
          ],
        },
        {
          id: 'listen',
          label: 'Sit beside it and listen',
          outcomes: [
            {
              when: [v('listened', 2)],
              text: 'The ticking falls into step with your pulse, then your pulse into step with it. When you stand, the world has a faint hum under it that was not there before.',
              fx: [addV('listened', 1), gain('hum_in_the_bones')],
            },
            { text: 'Tick. Tick-tick. A long pause. Tick.', fx: [addV('listened', 1)] },
          ],
        },
        {
          id: 'study',
          label: 'Study the dust on its flank',
          once: true,
          outcomes: [
            {
              chance: chance(0.55, [tag('observant'), 0.3]),
              text: 'The dust is worn bare in two places, as if by knuckles. Three strokes, a gap, two. Someone knocked here, over and over, for years.',
              fx: [setF('k_lift_rhythm'), codex('lift_rhythm')],
            },
            { text: 'Dust, and the ghosts of old dust.' },
          ],
        },
        {
          id: 'lamp',
          label: 'Raise your lamp to its lenses',
          when: [tag('lamp')],
          outcomes: [{ text: 'The lenses swivel, bright as coins. One of them closes like an eyelid.', fx: [addV('aware', 1)] }],
        },
        {
          id: 'strike',
          label: 'Strike a plate with your crowbar to see what answers',
          when: [tag('force')],
          outcomes: [{ text: 'The ring runs through the hall like a struck bell. Somewhere inside, a latch lets go.', fx: [addV('aware', 2)] }],
        },
        {
          id: 'knock_slow',
          label: 'Knock once, slowly',
          outcomes: [{ text: 'Dust sifts down. The ticking pauses, then resumes.' }],
        },
        {
          id: 'knock_pair',
          label: 'Knock twice, quickly',
          outcomes: [{ text: 'The vents shudder, annoyed.', fx: [addV('aware', 1)] }],
        },
        {
          id: 'knock_32',
          label: 'Knock three, then two',
          when: [f('k_lift_rhythm')],
          outcomes: [{ text: 'A seam of plates folds open like a hand, with the ease of something that has done it before.', goto: 'panel' }],
        },
        {
          id: 'feed',
          label: 'Slide a spore pod into its vent',
          when: [item('spore_pod')],
          outcomes: [
            {
              text: 'The vents draw it in with a long, contented sigh. The lenses relax. Whatever it is, it has just been fed.',
              fx: [take('spore_pod'), setV('aware', 0), addV('fed', 1)],
            },
          ],
        },
        {
          id: 'shard',
          label: 'Hold a glimmer shard up to its lenses',
          when: [item('glimmer_shard')],
          outcomes: [
            {
              when: [vmax('aware', 1)],
              text: 'The lenses open like flowers. Light pours onto the ceiling, and the ceiling becomes a map: tunnels, shafts, halls, drawn in threads of white. It shows you all of it, and then it lets the light fade.',
              fx: [take('glimmer_shard'), revealMap, setF('w_machine_mapped'), codex('machine_map')],
            },
            { text: 'It is too awake for this. The light is too much for it. Plates snap and grind.', fx: [addV('aware', 2)] },
          ],
        },
        {
          id: 'tooth',
          label: 'Press the Glimmerjaw tooth against a plate',
          when: [item('glimmer_tooth')],
          outcomes: [
            {
              text: 'A seam you never noticed flares green in the tooth’s glow. It was built to recognise this. A panel unlatches.',
              goto: 'panel',
            },
          ],
        },
        {
          id: 'whisper',
          label: 'Rest your forehead against it and ask',
          when: [tag('machine_trust'), fmax('w_machine_mapped', 0)],
          outcomes: [
            {
              text: 'It opens itself without a sound. Light pours up and unrolls a map across the ceiling, and a small brass cog is pressed gently into your hand, like a gift from a very old friend.',
              fx: [revealMap, setF('w_machine_mapped'), give('brass_cog'), setF('w_machine_cog'), codex('machine_map')],
              end: 'success',
            },
          ],
        },
        {
          id: 'pry',
          label: 'Pry a plate loose with the crowbar',
          when: [tag('force')],
          outcomes: [
            {
              chance: chance(0.45, [tag('clumsy'), -0.15], [v('aware'), -0.15]),
              text: 'The plate pops. Behind it, a dull green cylinder, warm as a hand. You lift it out and the ticking stops mid-beat. The hall is suddenly very cold.',
              fx: [give('dormant_core'), setF('w_machine_dead')],
              end: 'neutral',
            },
            { text: 'The plate bites down on the crowbar. Something enormous turns over inside the machine.', fx: [addV('aware', 3)] },
          ],
        },
        {
          id: 'leave',
          label: 'Leave it to its sleep',
          outcomes: [{ text: 'You back out of the hall on tiptoe, as you would from a sleeping dog.', end: 'neutral' }],
        },
      ],
    },
    panel: {
      id: 'panel',
      intro: 'The plates have folded back, revealing a hollow lined with cloth gone to dust: a hand-sized cog, a lens, and a dull green core still warm to look at.',
      options: [
        {
          id: 'cog',
          label: 'Take the cog',
          when: [fmax('w_machine_cog', 0)],
          once: true,
          outcomes: [{ text: 'The cog lifts out clean. Behind you the ticking continues, undisturbed.', fx: [give('brass_cog'), setF('w_machine_cog')] }],
        },
        {
          id: 'core',
          label: 'Lift out the core',
          outcomes: [
            {
              text: 'The core comes away in your hands, and the ticking stops mid-beat. The hall is suddenly very cold.',
              fx: [give('dormant_core'), setF('w_machine_dead')],
              end: 'neutral',
            },
          ],
        },
        {
          id: 'close',
          label: 'Close the panel and leave it sleeping',
          outcomes: [{ text: 'The plates fold shut with a satisfied click. The ticking never missed a beat.', end: 'success' }],
        },
      ],
    },
    dead: {
      id: 'dead',
      intro: 'The machine is a cold husk. Dust has already begun to settle on the opened plate. You can still hear, faintly, a ticking that is not there.',
      options: [{ id: 'leave', label: 'Leave it', outcomes: [{ text: 'You leave the hall to its quiet.', end: 'neutral' }] }],
    },
  },
  guards: [
    {
      when: [v('aware', 3), v('fed')],
      outcomes: [{ text: 'It grumbles and rolls a lens at you, like an old dog being woken. But it knows you now, and it settles.', fx: [setV('aware', 1)] }],
    },
    {
      when: [v('aware', 3)],
      outcomes: [
        {
          text: 'A plate snaps shut across your lamp and the glass splinters. Vents scream. You run, and the hall does not follow, but you hear it breathing for a long time.',
          fx: [swap('lamp', 'cracked_lamp')],
          end: 'setback',
          toCamp: true,
        },
      ],
    },
  ],
};
