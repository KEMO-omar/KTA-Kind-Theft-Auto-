import { abq, kimo, type CampaignMission } from './campaignMission';
import { PRINT_WORKS_SPOTS } from '../game/newCity/printWorks';
import type { ScriptLine } from './voiceLines';

/**
 * Mission 08 — «الفلوس اللي مش بتاعتهم» — downtown, opposite the bank, at night.
 *
 * The text is the dialogue document's, in its order: the opening (13 lines),
 * «الشنطة» (15), «الهروب» (15) and «قبل القسم» (18), which is the document's own
 * count (61). Abqarino carries takes 084 to 115, matched by exact text in
 * abqarino-take-map.csv. One line is the exception and it is named below.
 *
 * Kimo carries 066 to 072 on the bag, 073 to 078 on the escape and 079 to 087
 * before the station. One escape line, «يعني أسيبها؟», is not on his sheet and
 * stays text only, and so does the whole opening scene.
 *
 * THE SHAPE. The document is four scenes with two things to do between them: take
 * the bag, then get away with it. So the mission runs as
 *   scene (28) -> take the bag, 15 s -> three stars + escape scene (15)
 *   -> the run, 90 s -> the police-station scene (18) -> done.
 * The stars are not decoration: `wantedStars: 3` on the stage's `then` is the
 * moment the bag leaves the ground, which is the line «تلات نجوم من أول ما تلمسها».
 *
 * WHERE IT PLAYS, AND WHAT IS NOT BUILT. There is no bank in the world. What there
 * is, and is measured, is the print works block and the open street round it: the
 * block's own note says 34.4 m of clear street to the south, 31.6 m to the east
 * and 44 m to the west. So the ring stands on the east street, the bag is on the
 * south-east corner, and the escape runs along the south frontage to the block's
 * outside stair and up onto the roof - the stair and the roof from the document's
 * «فيه سلم حديد على يمينك ... سطح بيوصل على شارع تاني» are the block's real ones.
 * The bank frontage and the armoured van are NOT built; the bank is the building
 * behind the ring. That is the one staging gap in this mission and it is written
 * here rather than hidden.
 */

/** The street east of the print works: 31.6 m of open ground, per the block. */
const EAST_STREET_X = PRINT_WORKS_SPOTS.backDoor.x + 10;
/** The street south of the print works: 34.4 m of open ground, per the block. */
const SOUTH_STREET_Z = PRINT_WORKS_SPOTS.mainDoor.z + 5;

export const MISSION_08_STAGING = {
  /** The ring: the corner opposite the bank, where the car waits. */
  ring: { x: EAST_STREET_X, z: PRINT_WORKS_SPOTS.backDoor.z - 10 },
  /** The bag, on the pavement outside the bank's door. */
  bag: { x: EAST_STREET_X, z: SOUTH_STREET_Z },
  /** The run: along the south frontage, then the block's stair foot. */
  run: [
    { x: EAST_STREET_X - 8, z: SOUTH_STREET_Z - 2 },
    { x: PRINT_WORKS_SPOTS.mainDoor.x - 3, z: SOUTH_STREET_Z },
    // The stair foot itself, not the corner beside it: the outside stair runs
    // between two 4.6 m walls, and a point three metres south of the entrance
    // sits inside the lower flight's own geometry.
    { x: PRINT_WORKS_SPOTS.stairFoot.x, z: PRINT_WORKS_SPOTS.stairFoot.z },
  ],
  /** The car, on the street the roof leads to: the roof point itself. */
  car: { x: PRINT_WORKS_SPOTS.roof.x, z: PRINT_WORKS_SPOTS.roof.z, y: PRINT_WORKS_SPOTS.roof.y },
} as const;

/**
 * مهمة 08 · الفلوس اللي مش بتاعتهم — وسط البلد، قصاد البنك، بالليل
 * scene: عربية مصفحة واقفة قصاد البنك، واتنين حراس واقفين جنبها. كيمو وعبقرينو في عربية على الناصية.
 * camera: (الكاميرا من جوه العربية على العربية المصفحة، وبعدين على الشنطة وهي بتتنقل.)
 */
export const MISSION_08_OPENING: ScriptLine[] = [
  abq('الشنطة طلعت من البنك.', 84),
  kimo('وفيها قد إيه؟', 153),
  abq('مش مهم. المهم إنها مش بتاعتهم.', 85),
  kimo('بتاعة مين؟', 154),
  abq('بتاعة ناس دفعت ضرايب.', 86),
  kimo('والحراس؟', 155),
  abq('اتنين. واحد فيهم بيبص على الموبايل.', 87),
  kimo('يعني الشنطة مش متحراسة.', 156),
  abq('الشنطة محترمة. اللي وراها هو المشكلة.', 88),
  kimo('الشرطة؟', 157),
  abq('تلات نجوم من أول ما تلمسها.', 89),
  kimo('وأنا هلمسها.', 158),
  abq('تاخدها وتجري. متبصش ورا.', 90),
];

/**
 * مهمة 08 · الشنطة — وسط البلد، قصاد البنك، بالليل
 * scene: العربية المصفحة واقفة على الرصيف، والشنطة على الأرض جنبها. حارس بيبص على الموبايل، والتاني نازل من العربية.
 */
export const MISSION_08_BAG: ScriptLine[] = [
  abq('الحارس اللي على الشمال مش شايف حاجة.', 91),
  kimo('والتاني؟', 66),
  abq('التاني نازل من العربية، وبيفتح الشنطة التانية.', 92),
  kimo('يعني الشنطة على الأرض لوحدها.', 67),
  abq('لوحدها ثانية واحدة. بعد كده حد هيشيلها.', 93),
  kimo('أنا جاي.', 68),
  abq('لو لمستها، النجوم هتبدأ من تلاتة.', 94),
  kimo('أنا عارف.', 69),
  abq('لأ، إنت مش عارف. تلاتة يعني دوريات في كل شارع، ومفيش طريق سهل.', 95),
  kimo('وأنا هجري فين؟', 70),
  abq('الزقاق اللي وراك بيودّي على الكورنيش.', 96),
  kimo('والشنطة تقيلة؟', 71),
  abq('تقيلة. متشيلهاش على ضهرك.', 97),
  kimo('هشيلها في إيدي.', 72),
  abq('واهرب. متبصش ورا.', 98),
];

/**
 * مهمة 08 · الهروب — وسط البلد، الشوارع اللي ورا البنك، بالليل
 * scene: كيمو في الزقاق والشنطة في إيده، والدوريات بتلف. عبقرينو في العربية على الناصية.
 */
export const MISSION_08_ESCAPE: ScriptLine[] = [
  abq('فيه دورية على الشمال، وواحدة جاية من ورا.', 99),
  kimo('أروح فين؟', 73),
  abq('يمين. الزقاق الضيق.', 100),
  kimo('الزقاق ده مقفول.', 74),
  abq('مقفول على العربية، مش على الراجل.', 101),
  kimo('والشنطة؟', 75),
  abq('الشنطة هي اللي بتخليك بطيء.', 102),
  kimo('يعني أسيبها؟', 159),
  abq('لو سبتها، المهمة ضاعت.', 103),
  kimo('يبقى أنا مش هسيبها.', 76),
  abq('فيه سلم حديد على يمينك. اطلع منه، وأنا هستناك فوق.', 104),
  kimo('فوق فين؟', 77),
  abq('سطح بيوصل على شارع تاني، وفيه عربية واقفة.', 105),
  kimo('عربية مين؟', 78),
  abq('عربية أنا جبتها. اطلع.', 106),
];

/**
 * مهمة 08 · قبل القسم — وسط البلد، العربية واقفة قصاد مقر الشرطة، بالليل
 * scene: العربية واقفة في شارع جانبي قصاد مقر الشرطة، والنور الأحمر فوق الباب شغال.
 */
export const MISSION_08_STATION: ScriptLine[] = [
  kimo('وقفت ليه؟', 79),
  abq('عشان وصلنا.', 107),
  kimo('ده قسم شرطة.', 80),
  abq('ده المكان الوحيد اللي فيه الورق.', 108),
  kimo('والتلاتة نجوم؟', 81),
  abq('التلاتة لسه. عشان كده إنت مش هتتحرك في الشارع.', 109),
  kimo('الوصل بيقول رقم قيد.', 82),
  abq('ورقم القيد بيتسجل فوق، في مكتب المأمور.', 110),
  kimo('عرفت منين؟', 83),
  // The recorded take (111) says «والرقم ده بيودّي على اللي بيسجّل» where the
  // document has «والرقم بيودّي على اللي سجّله». Same sentence; the take is the
  // recorded performance of this line, and the subtitle follows the audio rather
  // than leaving one line of eighteen silent.
  abq('اسم الشركة مش في السجل، ورقمها في. والرقم ده بيودّي على اللي بيسجّل.', 111),
  kimo('طيب. أنا داخل.', 84),
  abq('الباب اللي على الشمال باب خدمة. مش مقفول.', 112),
  kimo('وإنت؟', 85),
  abq('هقعد هنا على الراديو. لو الدورية لفت عليّا، هتحرك. ولو سمعت إنذار، هطلع.', 113),
  kimo('ولو مطلعش؟', 86),
  abq('هطلع أنا. بس متخلّينيش أطلع.', 114),
  kimo('خد الوصل.', 87),
  abq('سيبه معاك. أنا شفت اللي محتاج أشوفه.', 115),
];

export const MISSION_08: CampaignMission = {
  id: 'their-money',
  title: { en: 'Their Money', ar: 'الفلوس اللي مش بتاعتهم' },
  place: { en: 'Downtown · opposite the bank · after dark', ar: 'وسط البلد · قصاد البنك · بعد المغرب' },
  objective: {
    en: 'The bag outside the bank in Downtown. Take it and run.',
    ar: 'الشنطة قصاد البنك في وسط البلد. خدها واجري.',
  },
  // Between 07 (2000) and 09 (1600) on the campaign's own curve.
  rewardCash: 2200,
  timeLeft: 0,
  spot: {
    id: 'their-money',
    title: { en: 'Their Money', ar: 'الفلوس اللي مش بتاعتهم' },
    description: {
      en: 'The bank in Downtown, after dark. The bag is on the pavement.',
      ar: 'البنك في وسط البلد، بالليل. الشنطة على الرصيف.',
    },
    x: MISSION_08_STAGING.ring.x,
    z: MISSION_08_STAGING.ring.z,
    reward: 2200,
    color: 0x22c55e,
  },
  cast: [],
  lines: () => [...MISSION_08_OPENING, ...MISSION_08_BAG],
  gameplay: {
    // Stage one: the bag. «لوحدها ثانية واحدة» is the clock.
    objective: {
      en: 'Take the bag: it is alone for one second',
      ar: 'خد الشنطة: ثانية واحدة بس',
    },
    reach: { x: MISSION_08_STAGING.bag.x, z: MISSION_08_STAGING.bag.z, radius: 2.4 },
    timeLimit: 15,
    startBanner: { en: 'One second. Go.', ar: 'ثانية واحدة. اجري.' },
    then: {
      wantedStars: 3,
      scene: MISSION_08_ESCAPE,
      // Stage two: the run, with three stars on you and the alley to the roof.
      play: {
        objective: {
          en: 'Get to the car on the far street',
          ar: 'وصل للعربية اللي في الشارع التاني',
        },
        checkpoints: MISSION_08_STAGING.run.map((p) => ({ x: p.x, z: p.z, radius: 4 })),
        reach: { x: MISSION_08_STAGING.car.x, z: MISSION_08_STAGING.car.z, y: MISSION_08_STAGING.car.y, radius: 3.6 },
        timeLimit: 90,
        startBanner: { en: 'Three stars. Run.', ar: 'تلات نجوم. اجري.' },
        then: { scene: MISSION_08_STATION },
      },
    },
  },
};
