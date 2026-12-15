import type { EncounterDef } from '../../systems/scene/types.js';
import { addV, any, chance, codex, f, gain, give, hurt, item, no, setF, setV, tag, take, v, vmax } from '../dsl.js';

// Hidden rules (all discoverable by experiment):
//  - hunts sound and motion; stillness confuses it; light dazzles it; it forgets a hider after two passes
//  - wounded badly it stops being careful; a bell can lure it away; hurt enough and it falls
//  - quiet and muffled characters hide better; Hum-in-the-bones makes you easier to find;
//    Spore-lung coughs at the worst moment; Lantern-eyed is blinded by its own flare
export const glimmerjaw: EncounterDef = {
  id: 'glimmerjaw',
  title: 'The Glimmerjaw',
  replay: 'until_success',
  starts: [
    {
      when: [f('w_alerted')],
      node: 'hollow',
      text: 'It is already awake. Whatever happened in the shaft carried through the rock, and it has been waiting.',
      fx: [setV('alerted', 1), setF('w_alerted', 0), codex('glimmerjaw')],
    },
    {
      when: [f('w_tenant_fed')],
      node: 'hollow',
      text: 'Something has been at its roost. Old wounds weep along its flank and it flinches at shadows.',
      fx: [setV('wound', 1), codex('glimmerjaw')],
    },
    { node: 'hollow', fx: [codex('glimmerjaw')] },
  ],
  nodes: {
    hollow: {
      id: 'hollow',
      intro:
        'Crystals line the hollow, throwing your lamplight back in splinters. Something long and pale unfolds from the ceiling ahead, its jaw lit from within by a row of ghostly teeth. It has not looked at you, exactly. It is listening.',
      state: [
        { when: [v('hidden')], text: 'You are pressed into a seam of shadow. Its jaw glows as it searches.' },
        { when: [v('dazzle')], text: 'It claws at its own eyes, reeling from the light.' },
        { when: [no(v('hidden')), vmax('dazzle', 0), v('wound', 2)], text: 'It is hurt, and it has stopped being careful.' },
        { when: [no(v('hidden')), vmax('dazzle', 0), vmax('wound', 1)], text: 'It hangs from the ceiling, jaw glowing, head tilting toward every small sound.' },
      ],
      options: [
        {
          id: 'watch',
          label: 'Stay where you are and watch it',
          when: [no(v('hidden'))],
          outcomes: [
            {
              when: [tag('observant'), vmax('studied', 0)],
              text: 'You make yourself small and study it. It answers every drip and click with its whole body, but it flinches, hard, when a bar of crystal-light crosses its flank. Sound draws it. Light hurts it. Stillness, you notice, makes you nothing at all.',
              fx: [addV('studied', 2), setV('still', 1), setF('k_gj_sound'), setF('k_gj_light')],
            },
            {
              when: [vmax('studied', 0)],
              text: 'You make yourself small and watch. It never looks at you. Every drip, every click of settling stone, it answers with its whole body. When you do not move, you do not exist to it.',
              fx: [addV('studied', 1), setV('still', 1), setF('k_gj_sound')],
            },
            {
              when: [v('studied', 1), vmax('studied', 1)],
              text: 'A glint of crystal slides across its flank and it flinches as from a blow. It is not you it recoils from. It is the light.',
              fx: [addV('studied', 1), setV('still', 1), setF('k_gj_light')],
            },
            { text: 'You learn nothing new. It has not noticed you.', fx: [setV('still', 1)] },
          ],
        },
        {
          id: 'hide',
          label: 'Slip into the shadows between the crystals',
          when: [no(v('hidden'))],
          outcomes: [
            {
              chance: chance(0.5, [tag('quiet'), 0.25], [tag('dark_sight'), 0.15], [tag('muffle'), 0.1], [tag('clumsy'), -0.2]),
              text: 'You fold yourself into a seam of shadow and let the dark take your outline.',
              fx: [setV('hidden', 1), setV('hide_t', 0), setV('still', 1)],
            },
            { text: 'A shard clinks underfoot. The jaw swings toward the sound.', fx: [setV('noisy', 1)] },
          ],
        },
        {
          id: 'stay',
          label: 'Hold your breath and stay hidden',
          when: [v('hidden')],
          outcomes: [{ text: 'You become part of the wall.', fx: [setV('still', 1)] }],
        },
        {
          id: 'ambush',
          label: 'Strike from the dark with your hatchet',
          when: [v('hidden'), tag('blade')],
          outcomes: [
            {
              chance: chance(0.75, [tag('clumsy'), -0.2]),
              text: 'You come out of the wall behind its jaw and the hatchet bites deep. It shrieks.',
              fx: [addV('wound', 2), setV('hidden', 0), setV('noisy', 1)],
            },
            { text: 'You lunge from the dark, but it hears you and twists away. The hatchet only grazes crystal.', fx: [setV('hidden', 0), setV('noisy', 1)] },
          ],
        },
        {
          id: 'attack',
          label: 'Hack at it with your hatchet',
          when: [no(v('hidden')), tag('blade')],
          outcomes: [
            {
              chance: chance(0.55, [tag('clumsy'), -0.15], [v('dazzle'), 0.25]),
              text: 'The hatchet lands in something that gives. The Glimmerjaw screams.',
              fx: [addV('wound', 1), setV('noisy', 1)],
            },
            { text: 'You swing and it flows aside like water. Your own noise rings around the hollow.', fx: [setV('noisy', 1)] },
          ],
        },
        {
          id: 'lamp',
          label: 'Raise your lamp and let the light fall on it',
          when: [no(v('hidden')), tag('lamp')],
          outcomes: [
            {
              text: 'The beam crosses its face. It recoils, jaw clacking, and swings its blind head from side to side.',
              fx: [setV('dazzle', 2), setF('k_gj_light')],
            },
          ],
        },
        {
          id: 'flare',
          label: 'Crack a flare and hurl the white fire at it',
          when: [item('flare')],
          outcomes: [
            {
              when: [tag('light_sensitive')],
              text: 'The flare erupts, and for you it is a hammer to the eyes. The creature shrieks and thrashes, but you are blind as well. Shapes, colours, nothing you can use.',
              fx: [take('flare'), setV('dazzle', 4), setV('blind', 2), setV('hidden', 0), setF('k_gj_light')],
            },
            {
              text: 'The flare erupts in a white roar. The Glimmerjaw throws itself against the ceiling, shrieking, and loses all sense of where you are.',
              fx: [take('flare'), setV('dazzle', 4), setV('hidden', 0), setF('k_gj_light')],
            },
          ],
        },
        {
          id: 'bell',
          label: 'Throw a tin bell far into the dark',
          when: [item('bell')],
          outcomes: [
            {
              chance: chance(0.65, [f('k_gj_sound'), 0.2]),
              text: 'The bell rings off the far wall, bright as a coin. The Glimmerjaw swivels toward it, and its whole body follows.',
              fx: [take('bell'), setV('lured', 1), setF('k_gj_sound')],
            },
            { text: 'The bell lands too close. It rings, and the jaw turns toward you instead.', fx: [take('bell'), setV('noisy', 1)] },
          ],
        },
        {
          id: 'shard',
          label: 'Pry a glimmer shard from the wall while it is blinded',
          when: [v('dazzle'), any(tag('blade'), tag('force'))],
          once: true,
          outcomes: [
            {
              chance: chance(0.7),
              text: 'The shard comes away with a tooth-aching crack and glows faintly in your palm.',
              fx: [give('glimmer_shard')],
            },
            { text: 'The shard snaps and shatters, and the sound is much too loud.', fx: [setV('noisy', 1)] },
          ],
        },
        {
          id: 'retreat',
          label: 'Back away toward the tunnel mouth',
          outcomes: [
            {
              chance: chance(0.5, [v('dazzle'), 0.3], [v('hidden'), 0.25], [tag('quiet'), 0.15], [tag('muffle'), 0.1], [tag('clumsy'), -0.25], [v('wound', 2), -0.15]),
              text: 'You back away one slow step at a time until the tunnel swallows you. It does not follow.',
              end: 'neutral',
              toCamp: true,
            },
            { text: 'Your boot scrapes on stone. The jaw snaps around.', fx: [setV('noisy', 1)] },
          ],
        },
      ],
    },
  },
  guards: [
    {
      when: [v('wound', 3)],
      outcomes: [
        {
          text: 'The Glimmerjaw folds in on itself and drops, jaw dimming tooth by tooth. The hollow is quiet at last. One long tooth lies where it fell.',
          fx: [give('glimmer_tooth'), codex('glimmerjaw_lore')],
          end: 'success',
        },
      ],
    },
    {
      when: [v('lured')],
      outcomes: [
        {
          text: 'It drops from the ceiling and bounds off after the sound, forgetting you entirely. The hollow is yours.',
          fx: [codex('glimmerjaw_lore')],
          end: 'success',
        },
      ],
    },
    {
      when: [v('harm', 3)],
      outcomes: [
        {
          text: 'Teeth rake your shoulder and your lamp skitters across the stone. You stumble out through the tunnel with your arm numb, and the creature lets you go.',
          fx: [hurt('old_wound')],
          end: 'setback',
          toCamp: true,
        },
      ],
    },
  ],
  reactions: [
    {
      when: [v('alerted')],
      outcomes: [
        {
          chance: chance(0.8, [tag('tough'), -0.15]),
          text: 'It is on you before you have drawn breath. Teeth find your shoulder.',
          fx: [setV('alerted', 0), addV('harm', 1)],
        },
        { text: 'It drops at you out of the dark. You throw yourself aside and it lands where you stood.', fx: [setV('alerted', 0)] },
      ],
    },
    {
      when: [v('dazzle')],
      outcomes: [
        {
          when: [v('blind')],
          chance: chance(0.55),
          text: 'Half-blind yourself, you cannot see where it flails. Its jaw clips your arm.',
          fx: [addV('harm', 1), addV('dazzle', -1), addV('blind', -1)],
        },
        { text: 'It thrashes in the dark behind its own eyes and cannot find you.', fx: [addV('dazzle', -1), addV('blind', -1)] },
      ],
    },
    {
      when: [v('hidden')],
      outcomes: [
        {
          when: [tag('spore_cough'), v('hide_t')],
          chance: chance(0.7),
          text: 'A tickle climbs your throat. You swallow, and swallow, and cough once, and the whole hollow hears it.',
          fx: [setV('hidden', 0), setF('coughed')],
        },
        {
          chance: chance(0.35, [tag('hum'), 0.25], [tag('quiet'), -0.15]),
          text: 'Its head swings toward your seam of shadow, as if it felt you. The jaw lights. It has found you.',
          fx: [setV('hidden', 0)],
        },
        {
          when: [v('hide_t')],
          text: 'Twice it passes close, tasting the air, and finds nothing. It loses interest and drifts back into the dark. You wait a long time before you move.',
          fx: [codex('glimmerjaw_lore')],
          end: 'success',
        },
        { text: 'It prowls past, jaw glowing, a handspan from your boots.', fx: [addV('hide_t', 1)] },
      ],
    },
    {
      outcomes: [
        {
          when: [v('noisy'), v('wound', 2)],
          chance: chance(0.85, [tag('tough'), -0.15]),
          text: 'Past caution now, it hits you like a falling ceiling.',
          fx: [addV('harm', 2)],
        },
        {
          when: [v('noisy')],
          chance: chance(0.7, [tag('hum'), 0.1], [tag('tough'), -0.15]),
          text: 'It lunges at the sound of you and its teeth find your arm.',
          fx: [addV('harm', 1)],
        },
        { when: [v('noisy')], text: 'It lunges at the noise. You throw yourself aside and its teeth snap shut on air.' },
        { when: [v('still')], chance: chance(0.6), text: 'It circles slowly, tasting the air, unsure where you are.' },
        { when: [v('still')], chance: chance(0.3), text: 'It snaps blindly and clips you.', fx: [addV('harm', 1)] },
        { when: [v('still')], text: 'It loses your position and settles, head tilting.' },
        { when: [v('wound', 2)], chance: chance(0.8, [tag('tough'), -0.15]), text: 'In a frenzy it hits you with the whole of its weight.', fx: [addV('harm', 2)] },
        { chance: chance(0.5, [tag('tough'), -0.15]), text: 'It snaps out of the dark and you feel the teeth.', fx: [addV('harm', 1)] },
        { text: 'It snaps at the air where you were a moment ago.' },
      ],
    },
  ],
  endOfRound: [setV('noisy', 0), setV('still', 0)],
};
