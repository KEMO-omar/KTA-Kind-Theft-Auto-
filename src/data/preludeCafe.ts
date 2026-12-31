import { aseela, kimo, type CampaignMission } from './campaignMission';
import { pointOf } from '../game/landmarks';
import type { ScriptLine } from './voiceLines';

/**
 * التمهيد · قبل ما الكافيه يقفل — كافيه أصيلة، قبل القفل، بالليل
 *
 * The text is the recording scripts', not the build's: nine Aseela lines
 * (asila_001 to asila_009) and five Kimo lines (kimo_001 to kimo_005), in the
 * order those two files keep them. Nothing is written here.
 *
 * The interleaving is the one Kareem approved. The two files each keep their own
 * order and neither says which line answers which, so the order below is the
 * only thing this file decides:
 *
 *   1  asila_001   2  kimo_001   3  asila_002   4  kimo_002
 *   5  asila_003   6  asila_004  7  asila_005   8  kimo_003
 *   9  asila_006  10  asila_007 11  kimo_004   12  asila_008
 *  13  asila_009  14  kimo_005
 *
 * Aseela's takes are numbered explicitly (aseela(text, 1) … aseela(text, 9)).
 * The helper in campaignMission.ts counts in a module-level variable that
 * mission 12 also draws on, so leaning on the counter would hand mission 12 the
 * wrong takes the moment both scenes are built in the same session. Passing the
 * number is the condition Kareem set.
 *
 * There is no authored staging for this scene: no source gives a place line, a
 * scene description or a camera for it. Only the tag «قبل ما الكافيه يقفل» and
 * Aseela's own «الكافيه بيقفل الساعة اتنين» place it. The spot below is that,
 * nothing more.
 */
export const PRELUDE_CAFE_LINES: ScriptLine[] = [
  aseela('قعدوا هنا تلات ساعات.', 1),
  kimo('مين؟'),
  aseela('ناس بشنطة. قالوا إنهم بيشتروا الأرض.', 2),
  kimo('وبعدين؟'),
  aseela('قالوا برقم. أنا قولت لأ.', 3),
  aseela('قاموا ومشيو. واحد فيهم بس اللي بص على الكاميرا.', 4),
  aseela('دي. وعدّها بإيده وهو خارج.', 5),
  kimo('ما نقفل الكافيه ليلة؟'),
  aseela('الكافيه بيقفل الساعة اتنين. مش قبل كده.', 6),
  aseela('وأنا أقعد فين؟', 7),
  kimo('هنا. إحنا الاتنين هنا.'),
  aseela('طيب. بس أنا مش هقفل بدري.', 8),
  aseela('كيمو.', 9),
  kimo('أصيلة.'),
];

/**
 * The prelude as the engine runs it: a scene, no fight, no clock, no pay.
 *
 * It sits on the café pavement, seven metres west of mission 1's own ring so
 * the two prompts never fight over the same E press.
 *
 * The prelude is in the plan, so mission 1 is gated behind it: one line in
 * MISSION_PREREQUISITE (`'left-of-the-cafe': 'prelude-cafe'`) and nothing else.
 * The café conversation comes before the café is emptied.
 */
export const PRELUDE_CAFE: CampaignMission = {
  id: 'prelude-cafe',
  title: { en: 'Before the Café Closes', ar: 'قبل ما الكافيه يقفل' },
  objective: {
    en: 'Sit with Aseela before the café closes',
    ar: 'اقعد مع أصيلة قبل ما الكافيه يقفل',
  },
  // A prologue pays nothing.
  rewardCash: 0,
  timeLeft: 0,
  spot: {
    id: 'prelude-cafe',
    title: { en: 'Before the Café Closes', ar: 'قبل ما الكافيه يقفل' },
    description: {
      en: 'Aseela is closing up and wants to tell you who came to the café.',
      ar: 'أصيلة بتقفل الكافيه وعايزة تقولك مين جه الكافيه.',
    },
    // Five metres west of mission 1's ring, along the café's apron. The old
    // seven was measured against the old café's pavement; the new café's apron
    // ends at x -235.5 (engine.ts CAFE_PARTS.apron), so seven would have put
    // this ring a metre and a half off the paving and in the street. Five keeps
    // both rings on the apron and still leaves a metre of clear ground between
    // them. Both read the café's own front point, so they cannot drift apart.
    x: pointOf('cornicheCafe', 'front').x - 5,
    z: pointOf('cornicheCafe', 'front').z,
    reward: 0,
    color: 0xec4899,
  },
  cast: [
    // Aseela by her own door, facing the pavement.
    { key: 'aseela', x: pointOf('cornicheCafe', 'front').x - 2.5, z: pointOf('cornicheCafe', 'front').z, yaw: -Math.PI / 2 },
  ],
  lines: () => PRELUDE_CAFE_LINES,
};
