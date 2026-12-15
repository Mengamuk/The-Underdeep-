import type { EncounterDef } from '../../systems/scene/types.js';
import { addV, chance, codex, f, fis, fmax, gain, give, hurt, item, no, setF, setV, swap, tag, take, v, vmax, world } from '../dsl.js';

// Hidden rules:
//  - understanding the mechanism makes repair far likelier (Tinkerer's Hands, Keen-eyed, a spare cog all help)
//  - forcing it works sometimes, destroys the lift for good, and the noise travels (the Glimmerjaw wakes)
//  - the cage answers a rhythm (three, then two) that can be learned from the cage, the garden or the machine
//  - clumsy characters should not climb
export const silentLift: EncounterDef = {
  id: 'silent_lift',
  title: 'The Silent Lift',
  replay: 'always',
  starts: [
    { when: [fis('w_lift', 2)], node: 'broken' },
    { when: [fis('w_lift', 1)], node: 'repaired' },
    { node: 'landing' },
  ],
  nodes: {
    landing: {
      id: 'landing',
      intro:
        'The shaft is a throat of black stone. In it hangs a brass cage, a handspan below the landing, its gate half open. No cables sing. No gears turn. The air above the cage is perfectly, unnaturally still.',
      state: [
        { when: [v('examined')], text: 'The drive gear is cracked through at one tooth, and the housing is missing a cog.' },
        { when: [v('jammed')], text: 'The gear housing is jammed solid.' },
        { when: [f('k_lift_rhythm')], text: 'Three, then two. The rhythm will not leave your head.' },
      ],
      options: [
        {
          id: 'examine',
          label: 'Study the winding gear and the cage',
          when: [vmax('examined', 0)],
          outcomes: [
            {
              chance: chance(0.55, [tag('mechanical'), 0.3], [tag('observant'), 0.15]),
              text: 'It comes together: a cracked drive gear, a seat for a cog that is simply gone, and a tidy little lever that was never meant to be pulled. It is not ruined. It is waiting.',
              fx: [addV('examined', 1), setF('k_lift_gear'), codex('silent_lift')],
            },
            { text: 'Rust and shadow. You cannot tell what is broken from what is merely old.' },
          ],
        },
        {
          id: 'pebble',
          label: 'Drop a pebble down the shaft and listen',
          once: true,
          outcomes: [
            {
              text: 'Seven heartbeats before the sound returns, and it is not a splash but a single metallic tick, as if the stone had touched something that does not want to be touched.',
            },
          ],
        },
        {
          id: 'bell',
          label: 'Ring a bell against the cage bars',
          when: [item('bell')],
          once: true,
          outcomes: [
            {
              text: 'The note dies. Then, deep inside the cage, a mechanism answers: tick-tick-tick. A pause. Tick-tick. Three, then two. It waits, as if for you to reply.',
              fx: [take('bell'), setF('k_lift_rhythm'), codex('lift_rhythm')],
            },
          ],
        },
        {
          id: 'knock',
          label: 'Knock three, then two, on the cage',
          when: [f('k_lift_rhythm')],
          outcomes: [
            {
              chance: chance(0.8, [tag('resonant'), 0.15]),
              text: 'The cage shudders like a sleeper roused. Gears you cannot see take up the beat, and it drops level with the landing. It will carry you, this once, on nothing but manners.',
              fx: [setV('rhythm_ride', 1)],
              goto: 'ride',
            },
            { text: 'The cage gives one wrong tick and goes still. You must have rushed it.' },
          ],
        },
        {
          id: 'repair',
          label: 'Re-seat the drive gear and fit what you can',
          when: [v('examined'), no(v('jammed'))],
          outcomes: [
            {
              chance: chance(0.25, [tag('mechanical'), 0.45], [item('brass_cog'), 0.3], [tag('observant'), 0.05]),
              text: 'The gear bites. The cage settles with a soft, ancient sigh and the lever moves under your hand as if it had missed you.',
              fx: [setF('w_lift', 1), world('lift_repaired'), gain('tinkerer'), take('brass_cog'), codex('silent_lift')],
              goto: 'repaired',
            },
            { when: [v('tries')], text: 'The teeth shear. Something inside the housing locks. The lift is dead for now.', fx: [setV('jammed', 1)] },
            { text: 'The gear slips and the cage lurches. Not yet.', fx: [addV('tries', 1)] },
          ],
        },
        {
          id: 'force',
          label: 'Wedge the crowbar into the gear and heave',
          when: [tag('force')],
          outcomes: [
            {
              chance: chance(0.3, [tag('clumsy'), -0.15]),
              text: 'The gear leaps its crack. The cage screams, drops, and strikes the dark below. The sound goes on a very long time, and rolls out through the rock in every direction. The landing ends in torn brass and cold wind. The lift is gone.',
              fx: [setF('w_lift', 2), setF('w_alerted', 1)],
              goto: 'broken',
            },
            {
              chance: chance(0.5),
              text: 'A tooth of the gear shears off and takes the skin of your forearm with it. The crash of the crowbar travels a long way down the shaft, and farther through the rock.',
              fx: [hurt('old_wound'), setF('w_alerted', 1)],
            },
            { text: 'The crowbar rings off the gear and the cage does not move. The sound carries.', fx: [setF('w_alerted', 1)] },
          ],
        },
        {
          id: 'climb',
          label: 'Climb down the cables on your rope',
          when: [tag('climb'), fmax('w_lift', 0)],
          once: true,
          outcomes: [
            {
              chance: chance(0.6, [tag('clumsy'), -0.3]),
              text: 'Below the cage, a maintenance ledge, and on it a toolbox gone green with age. Inside, wrapped in cloth, a brass cog as bright as the day it was cut.',
              fx: [give('brass_cog')],
            },
            {
              chance: chance(0.5),
              text: 'Your boot slips and you swing hard into the shaft wall. You climb out the long way, one arm useless, with nothing to show for it.',
              fx: [hurt('old_wound')],
            },
            { text: 'You lose your nerve on the second cable and climb back up, breathing hard.' },
          ],
        },
        {
          id: 'leave',
          label: 'Step back from the edge',
          outcomes: [{ text: 'You step back from the edge. The stillness closes behind you like a door.', end: 'neutral' }],
        },
      ],
    },
    repaired: {
      id: 'repaired',
      intro: 'The cage hangs level with the landing, gate open, humming faintly as if it has been waiting for you.',
      options: [
        { id: 'ride', label: 'Step in and ride down', outcomes: [{ text: 'The gate closes with a sound like a held breath. The cage sinks.', goto: 'ride' }] },
        { id: 'leave', label: 'Leave it humming', outcomes: [{ text: 'You leave the lift as you found it, which is to say, ready.', end: 'neutral' }] },
      ],
    },
    ride: {
      id: 'ride',
      intro: 'Rock slides past in the lamplight, then a lower landing, a sealed alcove, and old lamps that still hold a little oil.',
      options: [
        {
          id: 'search',
          label: 'Search the lower landing',
          once: true,
          outcomes: [
            {
              when: [item('cracked_lamp')],
              text: 'In a drawer, a lens of good cut glass wrapped in a rag. It fits your cracked lamp exactly, and the light comes back clean.',
              fx: [swap('cracked_lamp', 'lamp'), setF('w_lift_loot')],
            },
            {
              text: 'Dust holds the prints of someone with too many fingers, and a drawer has been emptied in a hurry. You find a coil of good cord and not much else.',
              fx: [setF('w_lift_loot')],
            },
          ],
        },
        {
          id: 'up',
          label: 'Ride back up',
          outcomes: [{ text: 'The cage lifts with a sigh, almost tired. At the top the gate opens and the air feels thin and warm. You did that. You and an old machine.', end: 'success' }],
        },
      ],
    },
    broken: {
      id: 'broken',
      intro: 'The landing ends in torn brass and a cold wind. Far below, nothing moves. The lift is gone, and whatever carried that crash through the rock has long since heard it.',
      options: [{ id: 'leave', label: 'Turn away from the edge', outcomes: [{ text: 'You turn away from the edge and do not look back.', end: 'neutral' }] }],
    },
  },
};
