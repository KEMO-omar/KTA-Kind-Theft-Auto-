import { abq, kimo, type CampaignMission } from './campaignMission';
import type { ScriptLine } from './voiceLines';

/**
 * Mission 3 — «توصيلة على السريع» — the Corniche, at night.
 *
 * One scene, ten lines, from the Chapter 1 opening sheet: Kimo beside the bike,
 * Abqarino in front of him with the hard drive in his hand, the sea behind
 * them. The sheet's own start condition is «المهمة تبدأ لما كيمو يعدّي النقطة
 * الأولى والعداد يبدأ يعد تسعين ثانية», and ninety seconds is the document's
 * number, not a choice made here.
 *
 * Every line is the sheet's, in its order, and cross-checked against Kimo's
 * line sheet (kimo_016 to kimo_020) and Abqarino's. Nothing is rewritten, and
 * Kimo's five lines carry those five takes.
 */

/**
 * مهمة 03 · توصيلة على السريع — الكورنيش، ليل
 * scene: على الكورنيش. كيمو جانب موتوسيكل، وعبقرينو واقف قصاده والهارد في إيده. البحر وراهم، والطريق لسه فاضي.
 * camera: الكاميرا ورا كتف عبقرينو على وش كيمو، وبعدين تطلع على الطريق الفاضي لآخره.
 */
export const MISSION_03_CORNICHE: ScriptLine[] = [
  abq('الساعي مستنيك عند بوابة الميناء.', 17),
  kimo('وقد إيه معايا وقت؟', 16),
  abq('تسعين ثانية من أول نقطة.', 18),
  kimo('والتسعين بتحسب منين؟', 17),
  // The text follows the recording, take 19: our copy had the shadda on تعّدي
  // instead of تعدّي. Same word, and the audio is the fixed artifact.
  abq('من أول ما تعدّي النقطة الأولى. تلات نقاط وبعدها البوابة.', 19),
  kimo('ولو عديت التسعين؟', 18),
  abq('الساعي يمشي. وهو مش بيستنى.', 20),
  kimo('والعصابة عارفة إيه؟', 19),
  abq('عارفة إن في هارد طالع. مش عارفة إمتى.', 21),
  kimo('يبقى أنا ماشي دلوقتي.', 20),
];

/**
 * Where the run starts, where it turns, and where it ends.
 *
 * Every number here is chosen for the built map, not taken from a document:
 * the city has no port, so the "port gate" is the south road of the old town's
 * industrial row (the carriageway at z = -168), and the three checkpoints are
 * junctions on real roads so the run can be driven. They are TEMPORARY: the
 * peer's port and its gate are not built, and these move with them.
 *
 * Roads in this city run on a 56 m grid (x and z at -168, -112, -56, 0, 56,
 * 112, 168), so the route below is: south-north up the x = 112 street, west
 * along z = -112, north up x = 56, then west along z = -168 to the gate.
 */
export const MISSION_03_ROUTE = {
  /** The ring: the junction of the x = 112 street and the z = -56 street. */
  start: { x: 112, z: -56 },
  /**
   * The three checkpoints, in the order the sheet asks for them. The third one
   * is on the x = 56 street at z -150: the block at x 52-80, z -182 to -158 is
   * built, and the junction at z -168 sits inside it.
   */
  checkpoints: [
    { x: 112, z: -112, radius: 4.5 },
    { x: 56, z: -112, radius: 4.5 },
    { x: 56, z: -150, radius: 4.5 },
  ],
  /** The courier's gate: the z = -168 road, west of the x = 56 junction. */
  gate: { x: 28, z: -164, radius: 5 },
  /**
   * The bike the drive goes on, parked on the east side of the junction facing
   * north up the street. TEMPORARY like the route: it is put here so the
   * delivery has a vehicle the mission can watch, not because the sheet says
   * where a bike stands.
   */
  bike: { x: 114.5, z: -59.5, yaw: Math.PI, color: 0xef4444 },
};

/**
 * Mission 3 as the engine runs it.
 *
 * The document's mission is three checkpoints and then the gate, on ninety
 * seconds counted from the first checkpoint, and it fails if the delivery
 * vehicle is destroyed. All four of those are in the gameplay block:
 * `checkpoints` are touched in order, `reach` is the gate the last one opens,
 * `clockFromFirstCheckpoint` holds the clock until the first checkpoint, and
 * `deliveryVehicle` is the bike the run is watched on.
 */
export const MISSION_03: CampaignMission = {
  id: 'fast-delivery',
  title: { en: 'Express Delivery', ar: 'توصيلة على السريع' },
  place: { en: 'The Corniche · night', ar: 'الكورنيش · بالليل' },
  objective: {
    en: 'Take the drive from Abqarino on the Corniche',
    ar: 'خد الهارد من عبقرينو على الكورنيش',
  },
  rewardCash: 850,
  timeLeft: 0,
  spot: {
    id: 'fast-delivery',
    title: { en: 'Express Delivery', ar: 'توصيلة على السريع' },
    description: {
      en: 'Kimo and the bike on the Corniche, with the hard drive in Abqarino’s hand.',
      ar: 'كيمو والموتوسيكل على الكورنيش، والهارد في إيد عبقرينو.',
    },
    x: MISSION_03_ROUTE.start.x,
    z: MISSION_03_ROUTE.start.z,
    reward: 850,
    color: 0x0ea5e9,
  },
  cast: [],
  lines: () => MISSION_03_CORNICHE,
  gameplay: {
    objective: {
      en: 'Get the drive to the courier at the port gate inside ninety seconds',
      ar: 'وصّل الهارد للساعي عند بوابة الميناء في تسعين ثانية',
    },
    checkpoints: MISSION_03_ROUTE.checkpoints,
    reach: { x: MISSION_03_ROUTE.gate.x, z: MISSION_03_ROUTE.gate.z, radius: MISSION_03_ROUTE.gate.radius },
    timeLimit: 90,
    clockFromFirstCheckpoint: true,
    deliveryVehicle: {
      kind: 'bike',
      x: MISSION_03_ROUTE.bike.x,
      z: MISSION_03_ROUTE.bike.z,
      yaw: MISSION_03_ROUTE.bike.yaw,
      color: MISSION_03_ROUTE.bike.color,
    },
    startBanner: { en: 'Ninety seconds from the first checkpoint.', ar: 'تسعين ثانية من أول نقطة.' },
  },
};
