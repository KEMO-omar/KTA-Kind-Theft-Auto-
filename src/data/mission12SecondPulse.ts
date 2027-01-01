import { asilaSaid, type ScriptLine } from './voiceLines';
import { abq, aseela, kimo, type CampaignMission } from './campaignMission';
import { pointOf } from '../game/landmarks';

/**
 * Mission 12 — «النبضة التانية» — the City Hospital, before dawn.
 *
 * The text is the dialogue document's, line for line and in play order. The
 * mission is written twice, once on Kimo's route and once on Abqarino's, and
 * the two share the hospital room: MISSION_12_ROOM is defined once below and
 * both routes play that same array, so the room can never drift between them.
 *
 * Which route plays: the one that matches the character the player started as
 * (Abqarino gets his own route, everyone else gets Kimo's). That is the only
 * difference the game already draws between routes, and it is called out in the
 * notes for review.
 *
 * Abqarino carries the takes the archive recorded for this mission, L173 to
 * L206, matched by exact text in abqarino-take-map.csv. Two of his lines are
 * single words the archive recorded twice - «لأ.» as L189 and L198, «ساكت.» as
 * L192 and L201 - so those four calls carry their number explicitly, by scene,
 * rather than by text. Kimo's room lines carry 115 to 121 and his last line is
 * 122. Aseela speaks here for the first time in the campaign, and the room's
 * first ten lines are the current recording, asila_010 to asila_019, passed
 * explicitly: the aseela counter in campaignMission.ts is module-level and would
 * hand this room the wrong takes. The last two lines stay on aseela 11 and 12,
 * because the delivery's asila_020 and asila_021 were byte-identical to those
 * older files and were never added under the asila names - same audio, and it is
 * the audio this room already played for them. The room itself has no bed, no
 * monitor and no lying-down pose yet; see the missing-assets note.
 */

/**
 * مهمة 12 · النبضة التانية · مسار كيمو — مستشفى المدينة، الرسبشن، قبل الفجر
 * scene: الرسبشن فاضي، والدور اللي فوق نوره هادي. كيمو واقف عند السلم، وعبقرينو وراه.
 * camera: الكاميرا على السلم، وبعدين على إيد كيمو وهي ماسكة الدرابزين.
 */
export const MISSION_12_KIMO_RECEPTION: ScriptLine[] = [
  abq('الدور التالت. أوضة 12.', 173),
  kimo('هي في العناية.'),
  abq('نقلوها امبارح.', 174),
  kimo('ومحدش قالي.'),
  abq('إنت كنت مشغول.', 175),
  kimo('أنا جاي أودعها.'),
  abq('الوقت مش معانا. العربية تحت.', 176),
  kimo('أنا داخل.'),
  abq('أنا معاك لحد الباب.', 177),
  kimo('لو الأوضة فاضية؟'),
  abq('الأوضة مش فاضية.', 178),
  kimo('عرفت منين؟'),
  abq('اطلع. الوقت بيعدي.', 179),
];

/**
 * مهمة 12 · الأوضة — مستشفى المدينة، أوضة 12، قبل الفجر
 * scene: أوضة 12، نور خفيف، وأصيلة في السرير وعينها مفتوحة. كيمو واقف عند الباب، وعبقرينو وراه.
 * camera: الكاميرا على إيدها على الغطا، وبعدين على الباب وهو بيتفتح.
 */
export const MISSION_12_ROOM: ScriptLine[] = [
  kimo('أصيلة.', 115),
  asilaSaid(10, 'صوتك عالي.'),
  kimo('أنا كنت جاي أودعك.', 116),
  asilaSaid(11, 'تودعني؟'),
  kimo('قالوا إنك...', 117),
  asilaSaid(12, 'قالوا إيه؟'),
  kimo('مش مهم.', 118),
  asilaSaid(13, 'وإنت بتبص على المونيتور كده ليه؟'),
  abq('أنا؟', 186),
  asilaSaid(14, 'إنت. من أول ما دخلت.'),
  abq('أنا مبصيتش.', 187),
  asilaSaid(15, 'بصيت، وأنا شفته.'),
  kimo('هو كان عارف.', 119),
  asilaSaid(16, 'عارف إيه؟'),
  kimo('إنك عايشة.', 120),
  asilaSaid(17, 'وعرفت من إمتى؟'),
  abq('من أول ليلة.', 188),
  asilaSaid(18, 'وقلتله؟'),
  abq('لأ.', 189),
  asilaSaid(19, 'ليه؟'),
  abq('لأنه كان هيتورّ.', 190),
  kimo('وأنا كنت هتورّ؟', 121),
  // The delivery's asila_020 and asila_021 were byte-identical to the older
  // aseela takes for these same two lines, so they were never added under the
  // asila names. These two stay on the old files, by number, which is the audio
  // the room already played for them.
  aseela('إنت كنت هتورّ.', 11),
  aseela('وأنا كنت هقوم لوحدي.', 12),
];

/**
 * مهمة 12 · الخروج · مسار كيمو — مستشفى المدينة، السلم والرسبشن، قبل الفجر
 * scene: كيمو نازل السلم، وعبقرينو وراه، وباب أوضة 12 مفتوح وراهم.
 * camera: الكاميرا على الباب وهو بيتقفل، وبعدين من فوق على الاتنين وهما نازلين.
 */
export const MISSION_12_KIMO_EXIT: ScriptLine[] = [
  kimo('إنت عارف من أول ليلة.'),
  abq('عارف.', 191),
  kimo('وإنت ساكت.'),
  abq('ساكت.', 192),
  kimo('ليه؟'),
  abq('عشان متتهورش.', 193),
  kimo('وأنا كنت هتهور.'),
  abq('كنت هتودعها.', 194),
  kimo('أنا كنت جاي أودعها.'),
  abq('وأنا كنت جاي أوصلك قبل ما توصل.', 195),
  kimo('هات المفتاح.'),
  abq('إنت هتسوق؟', 196),
  kimo('أنا هتسوق.'),
  abq('الوقت مش معانا.', 197),
  kimo('أنا عارف.'),
  // PLACEHOLDER (missing prop/anim): كيمو بيفتح باب العربية، وعبقرينو بيركب جنبه.
];

/**
 * مهمة 12 · آخر سطر
 */
export const MISSION_12_KIMO_LAST_LINE: ScriptLine[] = [
  kimo('أنا كنت هخسرها مرتين.', 122),
];

/**
 * مهمة 12 · النبضة التانية · مسار عبقرينو — مستشفى المدينة، تحت عند البوابة، قبل الفجر
 * scene: عبقرينو واقف عند بوابة المستشفى، والموبايل على ودنه. عربية كيمو لسه جاية في آخر الشارع.
 * camera: الكاميرا على البوابة، وبعدين على العربية وهي بتقف.
 */
export const MISSION_12_ABQARINO_GATE: ScriptLine[] = [
  kimo('أنا عند البوابة.'),
  abq('اتأخرت.', 180),
  kimo('الطريق كان مقفول من ناحية الكوبري.'),
  abq('وأنا قاعد هنا من ساعة.', 181),
  kimo('أنا داخل أشوفها.'),
  abq('مش هتقدر. الوقت اللي فاضل مش كفاية.', 182),
  kimo('يبقى أمشي دلوقتي.'),
  abq('الدور التالت. أنا طالع معاك.', 183),
  kimo('إنت مالك واقف هنا من ساعة؟'),
  abq('مستني.', 184),
  kimo('مستني إيه؟'),
  abq('مستني أوصلك. اطلع.', 185),
];

/**
 * مهمة 12 · الخروج · مسار عبقرينو — مستشفى المدينة، الشارع اللي قدام المستشفى، قبل الفجر
 * scene: عبقرينو جوّه العربية وبيدوّر المفتاح، وكيمو واقف عند الشباك اللي جنبه.
 * camera: الكاميرا على المفتاح في إيد عبقرينو، وبعدين من بره على العربية وهي واقفة.
 */
export const MISSION_12_ABQARINO_EXIT: ScriptLine[] = [
  kimo('بتدور؟'),
  abq('لأ.', 198),
  kimo('والوقت؟'),
  abq('خلص.', 199),
  kimo('إحداشر مهمة.'),
  abq('إحداشر.', 200),
  kimo('وإنت ساكت.'),
  abq('ساكت.', 201),
  kimo('عشاني؟'),
  abq('عشان توصل.', 202),
  kimo('وأنا وصلت.'),
  abq('وصلت.', 203),
  // PLACEHOLDER (missing prop/anim): عبقرينو بيفتح الكبوت، وكيمو واقف جنبه.
  kimo('محتاج حاجة؟'),
  abq('محتاج نص دقيقة.', 204),
  kimo('عندك نص دقيقة.'),
  // PLACEHOLDER (missing prop/anim): عبقرينو بيقفل الكبوت، والعربية بتدور.
  abq('اركب.', 205),
];

/**
 * مهمة 12 · آخر سطر
 */
export const MISSION_12_ABQARINO_LAST_LINE: ScriptLine[] = [
  abq('وأنا كنت هخسرك إنت كمان.', 206),
];


/**
 * Kimo's whole route in document order: the reception, the room, the way out,
 * his last line. The mission no longer plays this array in one go - it plays the
 * reception, then «الأوضة» when the ward is reached, then the way out - so this
 * is the reading order, not the play order.
 */
export const MISSION_12_KIMO_LINES: ScriptLine[] = [
  MISSION_12_KIMO_RECEPTION,
  MISSION_12_ROOM,
  MISSION_12_KIMO_EXIT,
  MISSION_12_KIMO_LAST_LINE,
].flat();

/** Abqarino's route in the same reading order: gate, room, way out, last line. */
export const MISSION_12_ABQARINO_LINES: ScriptLine[] = [
  MISSION_12_ABQARINO_GATE,
  MISSION_12_ROOM,
  MISSION_12_ABQARINO_EXIT,
  MISSION_12_ABQARINO_LAST_LINE,
].flat();

/**
 * Where mission 12 happens, in the hospital the landmark table already measures.
 *
 * The ward is on the ground floor of the built hospital, not on the third floor
 * the dialogue names: the corridor point is the floor between the ward and the
 * hospital doors, and the car waits on the street past those doors. Nothing here
 * is a guess about the building - every point is the landmark's own.
 */
export const MISSION_12_STAGING = {
  /** The hospital doors, the first thing to reach on the way in. */
  doors: { x: pointOf('hospital', 'corridor').x, z: pointOf('hospital', 'corridor').z + 4 },
  /** The ward, where Aseela is. */
  ward: { x: pointOf('hospital', 'ward').x, z: pointOf('hospital', 'ward').z },
  /**
   * The car, on the open street past the hospital's two walls, where both exits
   * end. The hospital is a walled compound: the door is at z 26.6, a courtyard
   * runs to a wall at 34, a second yard to a wall at 38, and the street starts
   * past 40. Twelve metres past the doors is inside the compound, not on a road.
   */
  car: { x: pointOf('hospital', 'corridor').x, z: pointOf('hospital', 'corridor').z + 18.4 },
} as const;

/**
 * Mission 12 as the engine runs it.
 *
 * The design doc pays nothing for this one, so rewardCash is 0 on purpose and
 * the passed banner leaves the money off rather than saying +$0.
 *
 * WHAT THERE IS TO DO. This used to be a scene that completed itself. It is now
 * the same shape as 07 and 08: the opening scene, then the hospital - in through
 * the doors, down the corridor to the ward - then «الأوضة», then out to the car,
 * then the exit scene and the campaign's last line. The doc's "fail if time runs
 * out before you arrive" is the clock on the first stage; time is the only way to
 * fail this mission, so no guards and no fight.
 */
export const MISSION_12: CampaignMission = {
  id: 'second-pulse',
  title: { en: 'The Second Pulse', ar: 'النبضة التانية' },
  place: { en: 'The City Hospital · before dawn', ar: 'مستشفى المدينة · قبل الفجر' },
  objective: {
    en: 'Stand and listen: the reception, then the room, then the way out.',
    ar: 'اقف اتفرج: الاستقبال، وبعدها الأوضة، وبعدها الخروج.',
  },
  rewardCash: 0,
  // The clocks live on the two stages, not here: the mission opens on a scene,
  // and a clock that runs while the player is reading is a clock that kills him
  // in the dialogue. Time is still the only way to fail this one.
  timeLeft: 0,
  spot: {
    id: 'second-pulse',
    title: { en: 'The Second Pulse', ar: 'النبضة التانية' },
    description: {
      en: 'Back to the City Hospital before dawn: Aseela is awake.',
      ar: 'ارجع لمستشفى المدينة قبل الفجر: أصيلة صحيت.',
    },
    // The ward corridor, not the plaza: the mission opens inside the hospital
    // and the marker used to sit seven metres from the room it starts in.
    x: pointOf('hospital', 'corridor').x,
    z: pointOf('hospital', 'corridor').z,
    reward: 0,
    color: 0xec4899,
  },
  // No cast: Aseela is meant to be lying in the room and there is no rig, no
  // bed and no pose for her. Kimo and Abqarino are the player and the buddy.
  // PLACEHOLDER — see the missing-assets note.
  cast: [],
  // The opening scene only. «الأوضة» plays when the ward is reached, and the
  // exit scene when the car is, because both of them happen there.
  lines: (ctx) =>
    ctx.characterId === 'abqarino' ? MISSION_12_ABQARINO_GATE : MISSION_12_KIMO_RECEPTION,
  gameplay: (ctx) => ({
    objective: {
      en: 'Get in and reach room 12 before dawn',
      ar: 'ادخل المستشفى ووصل أوضة 12 قبل الفجر',
    },
    checkpoints: [{ x: MISSION_12_STAGING.doors.x, z: MISSION_12_STAGING.doors.z, radius: 4 }],
    reach: { x: MISSION_12_STAGING.ward.x, z: MISSION_12_STAGING.ward.z, radius: 3.2 },
    timeLimit: 120,
    startBanner: { en: 'Before dawn. Move.', ar: 'قبل الفجر. اتحرك.' },
    then: {
      scene: MISSION_12_ROOM,
      play: {
        objective: {
          en: 'Get out to the car',
          ar: 'اطلع للعربية',
        },
        reach: { x: MISSION_12_STAGING.car.x, z: MISSION_12_STAGING.car.z, radius: 4 },
        timeLimit: 60,
        startBanner: { en: 'The clock is the only thing left.', ar: 'الوقت هو اللي فاضل.' },
        then: {
          scene: [
            ...(ctx.characterId === 'abqarino' ? MISSION_12_ABQARINO_EXIT : MISSION_12_KIMO_EXIT),
            ...(ctx.characterId === 'abqarino' ? MISSION_12_ABQARINO_LAST_LINE : MISSION_12_KIMO_LAST_LINE),
          ],
        },
      },
    },
  }),
};
