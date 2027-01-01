import { abq, kimo, type CampaignMission } from './campaignMission';
import type { ScriptLine } from './voiceLines';

/**
 * Mission 4 — «مين سمع إيه» — the residential neighbourhood, at night.
 *
 * The scene is the Chapter 1 opening sheet's, line for line: ten lines, five
 * for Abqarino and five for Kimo, under the sheet's own start condition
 * («المهمة تبدأ لما كيمو يقرع باب البواب»). The campaign dialogue document
 * lists mission 04 as zero lines, so the opening is all the writing that exists
 * for this mission; what the player does after it - the four conversations, and
 * the one witness who runs - is the design document's, and has no lines.
 *
 * Kimo's five lines are kimo_021 to kimo_025: the sheet's mission-04 opening is
 * five Kimo lines, and it sits between mission 03 (kimo_016 to 020) and mission
 * 05 (kimo_026 to 036), so the run is forced at both ends. Abqarino's lines here
 * are build-written and have no take, so those are text only and the scene holds
 * each one for a readable moment.
 */

/**
 * مهمة 04 · مين سمع إيه — الحارة السكنية، مدخل حارة سكنية، بالليل
 * scene: بيوت قريبة من بعضها وسلالم، ونور لمبة صفرا. كيمو وعبقرينو واقفين عند المدخل.
 * camera: الكاميرا من فوق المدخل، وبعدين تنزل على الاتنين وهما واقفين جانب بعض.
 */
export const MISSION_04_ENTRANCE: ScriptLine[] = [
  abq('أربعة ناس بس كانوا صاحيين بالليل ده.', 22),
  kimo('مين الأربعة؟', 21),
  abq('البواب، والست اللي في الدور الأرضي، وراجل قاعد على القهوة، وواحد في آخر الحارة.', 23),
  kimo('أبدأ بمين؟', 22),
  abq('بالبواب. ده بيحب يتكلم.', 24),
  kimo('واللي في آخر الحارة؟', 23),
  abq('ده أول ما يشوفك هيمشي.', 25),
  kimo('طيب لو جري أسيبك إنت تكمل؟', 24),
  abq('لو جري، سيبك منه وكمّل على اللي بعده. الوقت مش معانا.', 26),
  kimo('ماشي. البواب الأول، واللي في آخر الحارة آخر واحد.', 25),
];

/**
 * The four people who were awake, and what each one does when Kimo gets there.
 *
 * The bawab, the woman on the ground floor and the man at the coffee shop
 * answer where they stand. The man at the end of the alley is the one the
 * sheet says bolts the moment he sees Kimo: he is the run's only moving part,
 * and the line in the scene already says what to do about him - let him go and
 * carry on. So a witness who runs is finished, not failed.
 *
 * Every position here is TEMPORARY. They are measured on the built map - four
 * 7 m houses around (-94,-94), (-74,-94), (-94,-74) and (-74,-74), an 8.4 m
 * alley between the pairs at x -84, an east-west street at z -84 between the
 * rows, and a stall row south of the z -56 road - and not on the design
 * document's hara, which is not built. They move when the hara does.
 */
export const MISSION_04_WITNESSES = [
  /** The bawab, at the door on the east side of the alley. */
  { key: 'bawab', x: -80.4, z: -71.5, radius: 2.6 },
  /** The woman on the ground floor, at the door across the alley. */
  { key: 'ground-floor', x: -87.4, z: -75.5, radius: 2.6 },
  /** The man at the coffee shop, at the stall on the far side of the street. */
  { key: 'coffee-shop', x: -74, z: -44, radius: 2.6 },
  /**
   * The one at the end of the hara: he runs as soon as he sees Kimo. Sixteen
   * metres is the sight line the street gives him; he keeps running away for
   * as long as the mission lasts, and the street east of him is open.
   */
  { key: 'alley-end', x: -56, z: -84, radius: 3, runs: true, sightRadius: 16 },
];

/**
 * Mission 4 as the engine runs it.
 *
 * The ring stands on the road at z -56, at the mouth of the street the sheet
 * opens on. The bawab is the first witness Abqarino sends Kimo to, and his door
 * is the mission's first stop; the other three are the states the run counts.
 * The four-witness interview and its runaway are the design document's, and
 * they are the gameplay block's `witnesses`.
 */
export const MISSION_04: CampaignMission = {
  id: 'who-heard-what',
  title: { en: 'Who Heard What', ar: 'مين سمع إيه' },
  place: { en: 'The residential alley · night', ar: 'مدخل الحارة السكنية · بالليل' },
  objective: {
    en: 'Ask the four people who were awake: the bawab, the woman on the ground floor, the man at the coffee shop, the one at the end of the alley.',
    ar: 'اسأل الأربعة اللي كانوا صاحيين: البواب، والست اللي في الدور الأرضي، والراجل اللي على القهوة، واللي في آخر الحارة.',
  },
  rewardCash: 1100,
  timeLeft: 0,
  spot: {
    id: 'who-heard-what',
    title: { en: 'Who Heard What', ar: 'مين سمع إيه' },
    description: {
      en: 'The entrance to the residential alley, at night.',
      ar: 'مدخل الحارة السكنية، بالليل.',
    },
    // At the alley mouth, west side of the map: the four houses.
    x: -84,
    z: -64,
    reward: 1100,
    color: 0xa16207,
  },
  // The witnesses are spawned by the gameplay block, not stood up as scene
  // cast: the bawab's look key is not one of CHARACTER_LOOKS, so a cast entry
  // here spawned nobody. One spawn path, one body each.
  cast: [],
  lines: () => MISSION_04_ENTRANCE,
  gameplay: {
    objective: {
      en: 'Ask the four people who were awake',
      ar: 'اسأل الأربعة اللي كانوا صاحيين',
    },
    witnesses: MISSION_04_WITNESSES,
    timeLimit: 0,
    startBanner: { en: 'Start with the bawab. He likes to talk.', ar: 'ابدأ بالبواب. ده بيحب يتكلم.' },
  },
};
