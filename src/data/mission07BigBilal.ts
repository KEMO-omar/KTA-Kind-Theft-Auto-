import { abq, kimo, type CampaignMission } from './campaignMission';
import { PRINT_WORKS_SPOTS } from '../game/newCity/printWorks';
import type { ScriptLine } from './voiceLines';

/**
 * Mission 07 — «بلال الكبير» — the print works roof, at night.
 *
 * The text is the dialogue document's, line for line and in play order: the
 * opening scene (13 lines), «السطح» (15) and «بعد السطح» (16), which is the
 * document's own count for this mission (44).
 *
 * Bilal is text only. His seven recorded takes are the paper-shop sentences in
 * voiceLines.ts, and a take is never attached to words it does not say. Abqarino
 * carries the takes the archive recorded for this mission: 079 to 083, matched by
 * the line's exact text in abqarino-take-map.csv. Kimo carries 057 to 060 on the
 * roof and 061 to 065 after it; the press scene's six lines are not on his sheet,
 * so they stay text only.
 *
 * WHERE IT PLAYS. «سطح مطبعة وسط البلد، بالليل» is the roof of the print works on
 * block 72, and that roof is not a proposal: the block registers its deck at
 * y 8.8 as a walkable surface, its outside stair climbs the west face from the
 * pavement, and every tread is registered too. So the ring stands on the roof
 * point the block already exports, the player walks up the stair to it, and the
 * fight happens on the deck.
 */

const bilal = (text: string): ScriptLine => ({ speaker: 'bilal', text });

/** The roof point the print works registers, and the fight's centre. */
const ROOF = PRINT_WORKS_SPOTS.roof;

/**
 * Where the mission stands on the roof. The ring is the block's own roof point,
 * Bilal sits where the scene puts him (his chair, facing the stair door), and
 * Abqarino is on the stair head behind him.
 */
export const MISSION_07_STAGING = {
  ring: { x: ROOF.x, z: ROOF.z, y: ROOF.y },
  /** Five of his men on the deck. The document does not give a number. */
  hostiles: { x: ROOF.x, z: ROOF.z, spread: 9, y: ROOF.y },
  bilal: { x: ROOF.x + 2.4, z: ROOF.z + 2.2, y: ROOF.y, yaw: -2.31 },
  abqarino: { x: PRINT_WORKS_SPOTS.stairFoot.x + 1.2, z: PRINT_WORKS_SPOTS.stairFoot.z + 3.0, y: ROOF.y, yaw: -1.86 },
} as const;

/**
 * مهمة 07 · بلال الكبير — سطح مطبعة وسط البلد، بالليل
 * scene: بلال قاعد على كرسي على السطح، والدرون واقف جنبه على الترابيزة. كيمو واقف عند باب السلم.
 * camera: الكاميرا من ورا بلال على باب السلم، وبعدين على الدرون وهو بيفتح عينه.
 */
export const MISSION_07_PRESS: ScriptLine[] = [
  bilal('إنت اللي كسرت باب المطبعة؟'),
  kimo('أنا.', 147),
  bilal('وأنا قاعد فوق، ومحدش قالي.'),
  kimo('اللي تحت مش بتاعك.', 148),
  bilal('كل اللي تحت بتاعي، وأنا بتاع اللي فوق.'),
  kimo('مين اللي فوق؟', 149),
  bilal('اللي بيدفع. وأنا مش بسأل هو مين.'),
  kimo('بس بتاخد أوامر.', 150),
  bilal('باخد فلوس. الأوامر بتاعة اللي بيخاف.'),
  kimo('جاي آخد اللي في السيرفر.', 151),
  bilal('السيرفر ده أنا قلت فيه كلام كتير.'),
  kimo('عشان كده جاي.', 152),
  bilal('الدرون ده مش محتاج أفهمه. بدوس وهو بيطير.'),
];

/**
 * مهمة 07 · السطح — سطح مطبعة وسط البلد، بالليل
 * scene: بلال واقف جنب الدرون، والسطح فاضي وراه. كيمو عند باب السلم، وعبقرينو على السلم تحته.
 * camera: الكاميرا من فوق الدرون على السطح، وبعدين على بلال وهو بيشاور على كيمو.
 */
export const MISSION_07_ROOF: ScriptLine[] = [
  bilal('قرب. أنا مش بحب أتكلم من بعيد.'),
  kimo('أنا قريب.', 57),
  bilal('إنت اللي كسر بابي.'),
  kimo('وأنا اللي هكسر التاني.', 58),
  bilal('أنا على السطح ده من عشر سنين. محدش طلع عليّا.'),
  abq('الدرون ده مش لعبة. ليه وشين.', 79),
  bilal('الدرون ده بيسأل قبل ما يضرب؟ لأ. أنا اللي بسأل.'),
  kimo('وبتسأل مين؟', 59),
  bilal('بسأل نفسي، وبعدين بضرب.'),
  abq('كيمو، الدرون بيرتفع.', 80),
  bilal('متجريش. الجري بيخلّي الضرب أوجع.'),
  kimo('أنا مش هجري.', 60),
  bilal('يبقى إنت أول واحد.'),
  abq('باب السلم وراه. لو نزل، خلصت.', 81),
  bilal('السلم ده بتاعي. متبصش عليه.'),
];

/**
 * مهمة 07 · بعد السطح — سطح مطبعة وسط البلد، بعد القتال
 * scene: بلال قاعد على الأرض، والدرون مقلوب جنبه. كيمو واقف فوقه، وعبقرينو طالع من باب السلم.
 * camera: الكاميرا على الدرون المقلوب، وبعدين على بلال وهو بيمسح دم من على شفته.
 */
export const MISSION_07_AFTER: ScriptLine[] = [
  bilal('خلصت؟'),
  kimo('خلصت.', 61),
  bilal('طيب. أنا مش هقول حاجة تانية.'),
  kimo('مين اللي دفع؟', 62),
  bilal('مش هقول.'),
  kimo('إنت قلت كلام كتير في السيرفر.', 63),
  bilal('قلت كلام. مقلتش أسماء.'),
  abq('الاسم مش في السيرفر. الاسم في ورق.', 82),
  bilal('يبقى أنا مالي؟'),
  kimo('إنت اللي واخد الفلوس.', 64),
  bilal('أنا واخد. واللي بيدفع مش بيسأل عني.'),
  kimo('وأنا هسأل عنه.', 65),
  bilal('اسأل. هو مش هيرد عليك.'),
  bilal('بس لو سألت، قوله إني عملت اللي عليّا.'),
  abq('والشنطة اللي في وسط البلد؟', 83),
  bilal('الشنطة مش بتاعتي. أنا بسلّمها وبس.'),
];

/**
 * Mission 7 as the engine runs it.
 *
 * The document writes it as scene, fight, scene: the roof confrontation is the
 * scene, the crew and the drone are the fight, and «بعد السطح» plays when it is
 * over. That is what `then` is for: the second scene is the same mission, not a
 * reward banner.
 *
 * The five men are stationed and they fire back. Stationed, because a roof is
 * 22 m across and a wandering guard walks off it; firing, because a fight the
 * player cannot lose is not a fight. Nothing about the other campaign missions
 * changes: firing is opt-in on this mission's own stage.
 */
export const MISSION_07: CampaignMission = {
  id: 'big-bilal',
  title: { en: 'Big Bilal', ar: 'بلال الكبير' },
  place: { en: 'The print works roof · after dark', ar: 'سطح المطبعة · بعد المغرب' },
  objective: {
    en: 'Climb to the print works roof. He is up there.',
    ar: 'اطلع سطح المطبعة. هو فوق.',
  },
  // The document pays nothing for any mission; this follows the campaign's own
  // curve (06 pays 1850, 09 pays 1600). Kareem can move it.
  rewardCash: 2000,
  timeLeft: 0,
  spot: {
    id: 'big-bilal',
    title: { en: 'Big Bilal', ar: 'بلال الكبير' },
    description: {
      en: 'The print works roof, after dark. Bilal sits up there with his drone.',
      ar: 'سطح المطبعة، بالليل. بلال قاعد فوق بالدرون بتاعه.',
    },
    x: MISSION_07_STAGING.ring.x,
    z: MISSION_07_STAGING.ring.z,
    y: MISSION_07_STAGING.ring.y,
    reward: 2000,
    color: 0x0ea5e9,
  },
  cast: [
    { key: 'bilal', x: MISSION_07_STAGING.bilal.x, z: MISSION_07_STAGING.bilal.z, y: MISSION_07_STAGING.bilal.y, yaw: MISSION_07_STAGING.bilal.yaw },
    { key: 'abqarino', x: MISSION_07_STAGING.abqarino.x, z: MISSION_07_STAGING.abqarino.z, y: MISSION_07_STAGING.abqarino.y, yaw: MISSION_07_STAGING.abqarino.yaw },
  ],
  lines: () => [...MISSION_07_PRESS, ...MISSION_07_ROOF],
  gameplay: {
    objective: {
      en: 'Take the roof: five of Bilal\'s men',
      ar: 'خد السطح: خمسة من رجالة بلال',
    },
    hostiles: {
      count: 5,
      x: MISSION_07_STAGING.hostiles.x,
      z: MISSION_07_STAGING.hostiles.z,
      spread: MISSION_07_STAGING.hostiles.spread,
      y: MISSION_07_STAGING.hostiles.y,
      stationed: true,
      fire: true,
    },
    startBanner: { en: 'He is not going down the stair.', ar: 'هو مش هينزل السلم.' },
    then: { scene: MISSION_07_AFTER },
  },
};
