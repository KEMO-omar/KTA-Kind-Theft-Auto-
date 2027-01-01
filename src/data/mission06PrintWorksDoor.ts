import { abq, kimo, type CampaignMission } from './campaignMission';
import { PRINT_WORKS_SPOTS } from '../game/newCity/printWorks';
import type { ScriptLine } from './voiceLines';

/**
 * Mission 6 — «باب المطبعة» — the print works in downtown, at night.
 *
 * This is the campaign's one mission written twice: Kimo goes in through the
 * back door and up the storeroom stair, Abqarino works from the car at the main
 * door and takes the room behind the press. The two paths meet on the last
 * scene, «بعد الاقتحام · على المسارين», which is the same thirteen lines on
 * both. So `lines` reads the character the player took and returns that path's
 * scenes plus the shared one.
 *
 * Every line is the dialogue document's, in its order, and cross-checked
 * against Kimo's line sheet (kimo_037 to kimo_056) and Abqarino's. Nothing is
 * rewritten, reordered or merged between the paths.
 *
 * Kimo's sheet takes are wired where the sheet has them: 037 to 043 in the
 * storeroom, 044 to 050 in the room, 051 to 056 after the breach. The back-door
 * and main-door scenes are not on the sheet, so those lines stay text only.
 *
 * The document's count for this mission is 67 lines: 12 + 13 + 15 + 14 + 13.
 */

/**
 * Where this mission stands in the world - NOT FINAL.
 *
 * The print works is the shared block 72: centred at (-125, -28), 24 x 24 m, so
 * its east face - the back door this mission opens on - stands at x -113. The
 * ring and the guards below are a proposal: the other side owns the building's
 * final geometry and has not finished its walk test, so these are the only two
 * numbers to change when it lands. Nothing else in this file depends on them.
 */
export const MISSION_06_STAGING = {
  /** 2.3 m out from the back door, on the road. From the building's own points. */
  ring: { x: PRINT_WORKS_SPOTS.backDoor.x + 2.3, z: PRINT_WORKS_SPOTS.backDoor.z },
  /** The eight guards, inside the warehouse behind the door, not round the ring. */
  guards: { x: PRINT_WORKS_SPOTS.warehouse.x, z: PRINT_WORKS_SPOTS.warehouse.z, spread: 10 },
};

/**
 * مهمة 06 · باب المطبعة · مسار كيمو — ورا مطبعة وسط البلد، الباب الخلفي، بالليل
 * scene: باب حديد صغير ورا المطبعة، وجنبه علبة كهربا مفتوحة. عبقرينو واقف على العلبة، وكيمو مستند على الحيطة.
 * camera: الكاميرا على الباب الحديدي، وبعدين على إيد عبقرينو جوّه العلبة.
 */
export const MISSION_06_BACK_DOOR: ScriptLine[] = [
  abq('تمانين حارس. رشاش واحد على السطح.', 44),
  kimo('والباب ده بيوّدي فين؟', 135),
  abq('على المخزن. والمخزن على السلم.', 45),
  kimo('يعني أنا داخل من هنا لوحدي.', 136),
  abq('أنا معاك للباب وبس. لو دخلت أنا، محدش هيعرف يفتحه تاني.', 46),
  kimo('وإنت هتقعد بره؟', 137),
  abq('هقعد على السلم وأقولك فين كل واحد.', 47),
  kimo('لو اتأخرت؟', 138),
  abq('هفتح الباب وأنا داخل وراك. ده آخر حل، ومش عايز أوصله.', 48),
  kimo('متجيش.', 139),
  abq('متتأخرش.', 49),
  kimo('دقيقتين وأنا فوق.', 140),
];

/**
 * مهمة 06 · باب المطبعة · مسار عبقرينو — قدام مطبعة وسط البلد، الباب الرئيسي، بالليل
 * scene: عبقرينو قاعد في العربية والتابلت على رجليه. كيمو واقف قصاد الباب الرئيسي، وإيده في جيبه.
 * camera: الكاميرا على الباب الرئيسي، وبعدين تلف على العربية اللي واقفة على الناصية.
 */
export const MISSION_06_MAIN_DOOR: ScriptLine[] = [
  abq('الباب الخلفي مقفول من جوّه.', 50),
  kimo('وأنا قدام الباب الرئيسي.', 141),
  abq('قعد كده. عايزهم يطلعوا.', 51),
  kimo('أنا واقف في النور.', 142),
  abq('عشان يشوفوك.', 52),
  kimo('ولو طلعوا؟', 143),
  abq('تجري. إنت مش هتضرب.', 53),
  kimo('وأنا بجري، إنت بتعمل إيه؟', 144),
  abq('بفتح الباب التاني.', 54),
  kimo('هعرف إزاي؟', 145),
  abq('هتلاقيه مفتوح.', 55),
  kimo('وتمانين حارس؟', 146),
  abq('تمانين حارس في وشك. ده اللي أنا عايزه.', 56),
];

/**
 * مهمة 06 · جوّه المخزن · مسار كيمو — مطبعة وسط البلد، المخزن، بالليل
 * scene: المخزن ضلمة والورق على الرفوف. كيمو جوّه، وعبقرينو على باب السلم بيبعت في ودنه.
 * camera: الكاميرا من رفوف الورق على كيمو، وبعدين على السلم اللي فوق.
 */
export const MISSION_06_STOREROOM: ScriptLine[] = [
  abq('تمانين. واحد على السلم، وواحد في الأوضة اللي على يمينك.', 57),
  kimo('والرشاش؟', 37),
  abq('فوق. أنا مش شايفه، بس سامع الدرج.', 58),
  kimo('أنا في المخزن.', 38),
  abq('متطلعش السلم ده. السلم ده بيتعدّ.', 59),
  kimo('أطلع منين؟', 39),
  abq('فيه سلم تاني ورا الماكينة، بيفتح على الأوضة اللي فيها الرشاش.', 60),
  kimo('والتمانين حارس؟', 40),
  abq('تمانين حارس مش هيمنعوك. الرشاش هو اللي هيمنعك.', 61),
  kimo('وأنا أعمل إيه في الرشاش؟', 41),
  abq('تخليه يبص عليك مرة واحدة، وأنا هبص على اللي بيديره.', 62),
  kimo('يعني أنا الطعم.', 42),
  abq('إنت اللي بيشد، وأنا اللي بيلحق.', 63),
  kimo('ولو اتأخرت؟', 43),
  abq('متستناني. اطلع.', 64),
];

/**
 * مهمة 06 · الأوضة · مسار عبقرينو — مطبعة وسط البلد، الأوضة اللي ورا المطبعة، بالليل
 * scene: عبقرينو قاعد قصاد جهاز قديم في أوضة صغيرة، وكيمو واقف عند الباب الرئيسي بره. الشاشة فيها كاميرات المطبعة.
 * camera: الكاميرا على الشاشة، وبعدين من بره على كيمو واقف في النور.
 */
export const MISSION_06_ROOM: ScriptLine[] = [
  kimo('طلعوا. تمانين.', 44),
  abq('تمانين؟ استنى.', 65),
  kimo('أستنى إيه؟ أنا واقف في نص الشارع.', 45),
  abq('الرشاش على السطح، وبيتحرك مع اللي بيديره. مستني أشوفه بيتحرك.', 66),
  kimo('وأنا أعمل إيه؟', 46),
  abq('تفضل واقف. أول ما يبص عليك، أنا هشوف اللي بيديره.', 67),
  kimo('وإنت جوّه؟', 47),
  abq('أنا في الأوضة اللي ورا المطبعة، والباب الخلفي مفتوح ورايا.', 68),
  kimo('يعني أنا بره، وإنت جوّه، والتمانين في النص.', 48),
  abq('تمانين في النص، ومش عارفين مين فيهم اللي بيوجّههم.', 69),
  kimo('ولو دخلوا عليّا؟', 49),
  abq('هتجري، وأنا هقفل الباب الخلفي. متجيش ناحيتي.', 70),
  kimo('ولو اتقفل الباب؟', 50),
  abq('هفتحه. بس مش قبل ما أخلص.', 71),
];

/**
 * مهمة 06 · بعد الاقتحام · على المسارين — مطبعة وسط البلد، الأوضة اللي تحت السطح، بعد القتال
 * scene: الرشاش مقلوب على الأرض، والورق متبعتر. كيمو واقف عند السلم، وعبقرينو طالع من الأوضة.
 * camera: الكاميرا على الرشاش المقلوب، وبعدين على السلم اللي طالع على السطح.
 */
export const MISSION_06_AFTER: ScriptLine[] = [
  abq('الرشاش ده كان بيديره واحد. واحد بس.', 72),
  kimo('والباقي؟', 51),
  abq('الباقي بياخد أوامر. والأوامر جاية من فوق.', 73),
  kimo('يعني بلال فوق.', 52),
  abq('بلال فوق، وللسطح باب واحد.', 74),
  kimo('وأنا طالع.', 53),
  abq('استنى. الورق ده مش ورق مطبعة.', 75),
  kimo('ده إيه؟', 54),
  abq('ده ورق شركة. اسم الشركة مش مطبوع، بس رقم القيد مطبوع.', 76),
  kimo('رقم القيد ده بيتسجل فين؟', 55),
  abq('في مكان واحد. ومكانش هنا.', 77),
  kimo('فين؟', 56),
  abq('مقر الشرطة.', 78),
];

/**
 * Mission 6 as the engine runs it.
 *
 * The ring is on the road behind the print works, at its back door, which is
 * where Kimo's path opens. The cast is empty on purpose: this mission's staging
 * is not the same on both paths - Kimo stands at the main door while the player
 * works from the car - and a campaign cast is one fixed set of bodies, so
 * standing either one up would put him in the wrong place on the other path.
 *
 * The design document's objective is eight guards and the roof gun, with
 * Abqarino dying or the clock running out as the fail. Eight guards are the
 * fight and the clock is Kimo's own «دقيقتين وأنا فوق»; the partner cannot die
 * in this engine, so that half of the fail state has nothing to watch.
 */
export const MISSION_06: CampaignMission = {
  id: 'print-works-door',
  title: { en: 'The Print Works Door', ar: 'باب المطبعة' },
  place: { en: 'The print works door · downtown · night', ar: 'باب المطبعة · وسط البلد · بالليل' },
  objective: {
    en: 'Stand and listen: the door, then the storeroom, then the room under the roof.',
    ar: 'اقف اتفرج: الباب، وبعدها المخزن، وبعدها الأوضة اللي تحت السطح.',
  },
  rewardCash: 1850,
  timeLeft: 0,
  spot: {
    id: 'print-works-door',
    title: { en: 'The Print Works Door', ar: 'باب المطبعة' },
    description: {
      en: 'The back door of the print works in downtown, at night.',
      ar: 'الباب الخلفي لمطبعة وسط البلد، بالليل.',
    },
    // Not final: see MISSION_06_STAGING at the top of this file.
    x: MISSION_06_STAGING.ring.x,
    z: MISSION_06_STAGING.ring.z,
    reward: 1850,
    color: 0x8b5cf6,
  },
  cast: [],
  lines: ({ characterId }) =>
    characterId === 'abqarino'
      ? [MISSION_06_MAIN_DOOR, MISSION_06_ROOM, MISSION_06_AFTER].flat()
      : [MISSION_06_BACK_DOOR, MISSION_06_STOREROOM, MISSION_06_AFTER].flat(),
  gameplay: {
    objective: {
      en: 'Breach the print works: eight guards, and the machine gun on the roof',
      ar: 'اقتحم المطبعة: تمانية حرس، والرشاش اللي على السطح',
    },
    hostiles: {
      count: 8,
      x: MISSION_06_STAGING.guards.x,
      z: MISSION_06_STAGING.guards.z,
      spread: MISSION_06_STAGING.guards.spread,
    },
    timeLimit: 120,
    startBanner: { en: 'Two minutes. Go up.', ar: 'دقيقتين. اطلع.' },
  },
};
