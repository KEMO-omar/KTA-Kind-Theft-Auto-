import type { ScriptLine } from './voiceLines';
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
 * Aseela speaks here for the first time in the campaign, and she has no
 * recorded takes, so her lines are text only. The room itself has no bed, no
 * monitor and no lying-down pose yet; see the missing-assets note.
 */

/**
 * مهمة 12 · النبضة التانية · مسار كيمو — مستشفى المدينة، الرسبشن، قبل الفجر
 * scene: الرسبشن فاضي، والدور اللي فوق نوره هادي. كيمو واقف عند السلم، وعبقرينو وراه.
 * camera: الكاميرا على السلم، وبعدين على إيد كيمو وهي ماسكة الدرابزين.
 */
export const MISSION_12_KIMO_RECEPTION: ScriptLine[] = [
  abq('الدور التالت. أوضة 12.'),
  kimo('هي في العناية.'),
  abq('نقلوها امبارح.'),
  kimo('ومحدش قالي.'),
  abq('إنت كنت مشغول.'),
  kimo('أنا جاي أودعها.'),
  abq('الوقت مش معانا. العربية تحت.'),
  kimo('أنا داخل.'),
  abq('أنا معاك لحد الباب.'),
  kimo('لو الأوضة فاضية؟'),
  abq('الأوضة مش فاضية.'),
  kimo('عرفت منين؟'),
  abq('اطلع. الوقت بيعدي.'),
];

/**
 * مهمة 12 · الأوضة — مستشفى المدينة، أوضة 12، قبل الفجر
 * scene: أوضة 12، نور خفيف، وأصيلة في السرير وعينها مفتوحة. كيمو واقف عند الباب، وعبقرينو وراه.
 * camera: الكاميرا على إيدها على الغطا، وبعدين على الباب وهو بيتفتح.
 */
export const MISSION_12_ROOM: ScriptLine[] = [
  kimo('أصيلة.'),
  aseela('صوتك عالي.'),
  kimo('أنا كنت جاي أودعك.'),
  aseela('تودعني؟'),
  kimo('قالوا إنك...'),
  aseela('قالوا إيه؟'),
  kimo('مش مهم.'),
  aseela('وإنت بتبص على المونيتور كده ليه؟'),
  abq('أنا؟'),
  aseela('إنت. من أول ما دخلت.'),
  abq('أنا مبصيتش.'),
  aseela('بصيت، وأنا شفته.'),
  kimo('هو كان عارف.'),
  aseela('عارف إيه؟'),
  kimo('إنك عايشة.'),
  aseela('وعرفت من إمتى؟'),
  abq('من أول ليلة.'),
  aseela('وقلتله؟'),
  abq('لأ.'),
  aseela('ليه؟'),
  abq('لأنه كان هيتورّ.'),
  kimo('وأنا كنت هتورّ؟'),
  aseela('إنت كنت هتورّ.'),
  aseela('وأنا كنت هقوم لوحدي.'),
];

/**
 * مهمة 12 · الخروج · مسار كيمو — مستشفى المدينة، السلم والرسبشن، قبل الفجر
 * scene: كيمو نازل السلم، وعبقرينو وراه، وباب أوضة 12 مفتوح وراهم.
 * camera: الكاميرا على الباب وهو بيتقفل، وبعدين من فوق على الاتنين وهما نازلين.
 */
export const MISSION_12_KIMO_EXIT: ScriptLine[] = [
  kimo('إنت عارف من أول ليلة.'),
  abq('عارف.'),
  kimo('وإنت ساكت.'),
  abq('ساكت.'),
  kimo('ليه؟'),
  abq('عشان متتهورش.'),
  kimo('وأنا كنت هتهور.'),
  abq('كنت هتودعها.'),
  kimo('أنا كنت جاي أودعها.'),
  abq('وأنا كنت جاي أوصلك قبل ما توصل.'),
  kimo('هات المفتاح.'),
  abq('إنت هتسوق؟'),
  kimo('أنا هتسوق.'),
  abq('الوقت مش معانا.'),
  kimo('أنا عارف.'),
  // PLACEHOLDER (missing prop/anim): كيمو بيفتح باب العربية، وعبقرينو بيركب جنبه.
];

/**
 * مهمة 12 · آخر سطر
 */
export const MISSION_12_KIMO_LAST_LINE: ScriptLine[] = [
  kimo('أنا كنت هخسرها مرتين.'),
];

/**
 * مهمة 12 · النبضة التانية · مسار عبقرينو — مستشفى المدينة، تحت عند البوابة، قبل الفجر
 * scene: عبقرينو واقف عند بوابة المستشفى، والموبايل على ودنه. عربية كيمو لسه جاية في آخر الشارع.
 * camera: الكاميرا على البوابة، وبعدين على العربية وهي بتقف.
 */
export const MISSION_12_ABQARINO_GATE: ScriptLine[] = [
  kimo('أنا عند البوابة.'),
  abq('اتأخرت.'),
  kimo('الطريق كان مقفول من ناحية الكوبري.'),
  abq('وأنا قاعد هنا من ساعة.'),
  kimo('أنا داخل أشوفها.'),
  abq('مش هتقدر. الوقت اللي فاضل مش كفاية.'),
  kimo('يبقى أمشي دلوقتي.'),
  abq('الدور التالت. أنا طالع معاك.'),
  kimo('إنت مالك واقف هنا من ساعة؟'),
  abq('مستني.'),
  kimo('مستني إيه؟'),
  abq('مستني أوصلك. اطلع.'),
];

/**
 * مهمة 12 · الخروج · مسار عبقرينو — مستشفى المدينة، الشارع اللي قدام المستشفى، قبل الفجر
 * scene: عبقرينو جوّه العربية وبيدوّر المفتاح، وكيمو واقف عند الشباك اللي جنبه.
 * camera: الكاميرا على المفتاح في إيد عبقرينو، وبعدين من بره على العربية وهي واقفة.
 */
export const MISSION_12_ABQARINO_EXIT: ScriptLine[] = [
  kimo('بتدور؟'),
  abq('لأ.'),
  kimo('والوقت؟'),
  abq('خلص.'),
  kimo('إحداشر مهمة.'),
  abq('إحداشر.'),
  kimo('وإنت ساكت.'),
  abq('ساكت.'),
  kimo('عشاني؟'),
  abq('عشان توصل.'),
  kimo('وأنا وصلت.'),
  abq('وصلت.'),
  // PLACEHOLDER (missing prop/anim): عبقرينو بيفتح الكبوت، وكيمو واقف جنبه.
  kimo('محتاج حاجة؟'),
  abq('محتاج نص دقيقة.'),
  kimo('عندك نص دقيقة.'),
  // PLACEHOLDER (missing prop/anim): عبقرينو بيقفل الكبوت، والعربية بتدور.
  abq('اركب.'),
];

/**
 * مهمة 12 · آخر سطر
 */
export const MISSION_12_ABQARINO_LAST_LINE: ScriptLine[] = [
  abq('وأنا كنت هخسرك إنت كمان.'),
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
      ar: 'ادخل المستشفى واوصل أوضة ١٢ قبل الفجر',
    },
    checkpoints: [{ x: MISSION_12_STAGING.doors.x, z: MISSION_12_STAGING.doors.z, radius: 4 }],
    reach: { x: MISSION_12_STAGING.ward.x, z: MISSION_12_STAGING.ward.z, radius: 3.2 },
    timeLimit: 120,
    startBanner: { en: 'Before dawn. Move.', ar: 'قبل الفجر. امشي.' },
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
