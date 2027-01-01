import { abq, kimo, type CampaignMission } from './campaignMission';
import { pointOf } from '../game/landmarks';
import type { ScriptLine } from './voiceLines';

/**
 * مهمة 01 · اللي فضل من الكافيه — كافيه أصيلة، آخر بلوك في الكورنيش، بالليل
 *
 * The opening is the Chapter 1 document's, line for line: ten lines, nothing
 * added, nothing moved. The document also fixes where it happens (كافيه أصيلة,
 * last block on the Corniche), what the camera does, and the trigger that
 * starts the mission (المهمة تبدأ لما كيمو يفتح درج الكاشير).
 *
 * The document stops at the trigger. What follows - the men who come for the
 * same phone, the numbers below - is gameplay this file designs, not text: no
 * line here is written by the build. Every number the document does not give is
 * named in a comment so it can be changed in one place.
 *
 * scene: ليل. جوّه كافيه أصيلة. الحيطة اللي على البحر مسودة، والكراسي مقلوبة على
 *        الطاولات. كيمو واقف عند الباب، وعبقرينو وراه بيكشف بكشاف على الأرض.
 * camera: الكاميرا على إيد عبقرينو وهو بيحرّك الكشاف على الأرض، وبعدين تطلع على
 *        كيمو وهو بيدخل جوّه.
 */
export const MISSION_01_CAFE: ScriptLine[] = [
  abq('كاميرات الشارع اتشالت.', 1),
  // Kimo's takes 6-10 are these five lines: they are the numbers the opening
  // film asks for, and its per-line holds are each take's own length plus
  // 0.35 s (kimo_006 is 1.59 s against a 1.94 s hold, kimo_010 3.79 s against
  // 4.14 s), so the takes are confirmed to say these words. Without them the
  // fallback scene played him silent - the film had both voices, the replay
  // had only Abqarino, and the lines were never asking for a take at all.
  kimo('كلها؟', 6),
  abq('اللي على الناصية واللي عند البوابة. فاضل واحد.', 2),
  kimo('وأنا فاكر إنهم جم بالدرونات وبس.', 7),
  abq('اللي شال الكاميرات مش بيطير.', 3),
  kimo('يعني في حد تاني عارف المكان.', 8),
  abq('في حد عارف المكان أحسن مننا.', 4),
  kimo('أنا داخل آخد الموبايل من درج الكاشير وأطلع.', 9),
  abq('أنا معاك لحد الدرج. وبعد الدرج بنطلع سوا.', 5),
  kimo('ماشي. الدرج وبعدها الشارع.', 10),
];

/**
 * Mission 01 as the engine runs it.
 *
 * The café is the story's first marker, so the spot is the landmark table's own
 * front point and moves with the building. Abqarino stands behind Kimo, away
 * from the door, which is where the staging puts him.
 *
 * The body: the men who pulled the street cameras know the café too, and the
 * phone in the drawer is what they came for. Three of them, at the café front,
 * no clock - the document gives mission 01 no timer, and a first mission that
 * fails on time teaches the player the wrong lesson.
 */
export const MISSION_01: CampaignMission = {
  id: 'left-of-the-cafe',
  title: { en: 'What’s Left of the Café', ar: 'اللي فضل من الكافيه' },
  place: { en: 'Aseela Cafe · the last block on the Corniche · night', ar: 'كافيه أصيلة · آخر بلوك في الكورنيش · بالليل' },
  objective: {
    en: 'Get in and take the phone from the cashier’s drawer',
    ar: 'ادخل خد الموبايل من درج الكاشير',
  },
  // Chosen here: the same 900 the chapter 1 marker pays, so the first mission
  // of the campaign pays like the first mission of the old story did.
  rewardCash: 900,
  // No clock. The document puts none on this mission.
  timeLeft: 0,
  spot: {
    id: 'left-of-the-cafe',
    title: { en: 'What’s Left of the Café', ar: 'اللي فضل من الكافيه' },
    description: {
      en: 'The café is shut and the street cameras are gone. Get the phone from the cashier’s drawer.',
      ar: 'الكافيه مقفول وكاميرات الشارع اتشالت. هات الموبايل من درج الكاشير.',
    },
    x: pointOf('cornicheCafe', 'front').x,
    z: pointOf('cornicheCafe', 'front').z,
    reward: 900,
    color: 0xf59e0b,
  },
  cast: [
    // Behind Kimo, facing the café door: the staging's «وراه».
    { key: 'abqarino', x: pointOf('cornicheCafe', 'front').x, z: pointOf('cornicheCafe', 'front').z + 2.2, yaw: Math.PI },
  ],
  lines: () => MISSION_01_CAFE,
  gameplay: {
    objective: {
      en: 'Take down the three who came for the same phone',
      ar: 'خلّص على التلاتة اللي جم على نفس الموبايل',
    },
    // Chosen here: three men, scattered 10m around the café front. Enough to
    // make the first fight a fight, few enough to win with the starter pistol.
    hostiles: { count: 3, x: pointOf('cornicheCafe', 'front').x, z: pointOf('cornicheCafe', 'front').z, spread: 10 },
    // No clock, for the same reason the mission has none.
    timeLimit: 0,
    startBanner: {
      en: 'Three of them, and they know the café.',
      ar: 'تلاتة، وعارفين الكافيه.',
    },
  },
};
