import { abq, grocer, kimo, type CampaignMission } from './campaignMission';
import type { ScriptLine } from './voiceLines';

/**
 * Mission 5 — «تطهير الحارة» — the residential neighbourhood, at night.
 *
 * Three scenes, forty-two lines, the dialogue document's own order: the street
 * in front of the grocery (opening scene 2 of 12), the alley beside it (scene 3
 * of 10), and the grocer inside afterwards (scene 4 of 10). Every line is
 * copied from that document and cross-checked against Kimo's own line sheet
 * (kimo_026 to kimo_036) and Abqarino's (missions 01-12 v2). Nothing here is
 * rewritten or reordered.
 *
 * Kimo's sheet takes are wired where the sheet has them: 026 to 032 in the alley
 * and 033 to 036 with the grocer. The street scene's six Kimo lines are not on
 * the sheet, so they stay text only.
 *
 * The writing gives this mission one path only, so there is no per-character
 * variant: both Kimo and Abqarino speak whichever character the player took.
 */

/**
 * مهمة 05 · تطهير الحارة — الحارة السكنية، قدام البقالة، بالليل
 * scene: ستة بلطجية قافلين البقالة. أهل الحارة واقفين على السطوح، وكيمو واقف في الزقاق اللي جانب البقالة.
 * camera: الكاميرا من السطوح على البقالة، وبعدين تنزل على الزقاق.
 */
export const MISSION_05_STREET: ScriptLine[] = [
  abq('ستة. واحد على السطوح، وواحد جوّه البقالة.', 27),
  kimo('وأربعة على الباب.', 129),
  abq('والبقال جوّه، ستين سنة، قاعد على كرسي.', 28),
  kimo('يعني مفيش ضرب تقيل.', 130),
  abq('يعني مفيش ضرب خالص. أهل الحارة واقفين على السطوح وبيصوروا.', 29),
  kimo('هما اللي بدأوا.', 131),
  abq('وإنت اللي هيتقال عليه إنك قتلت واحد منهم.', 30),
  kimo('أعمل إيه؟', 132),
  abq('طلّعهم من الباب. اللي يجري متجريش وراه.', 31),
  kimo('واللي مش هيجري؟', 133),
  // The text follows the recording, take 32: the shorter line that was here
  // dropped "المهمة دي" from the end.
  abq('ده اللي هيشهد. الشهود هما اللي بيكسبوا المهمة دي.', 32),
  kimo('ستة، ومفيش حد ميت.', 134),
  abq('ابدأ باللي على السطوح. هو اللي بيخاف.', 33),
];

/**
 * مهمة 05 · الزقاق — الحارة السكنية، الزقاق اللي جانب البقالة، بالليل
 * scene: أربعة بلطجية واقفين على باب البقالة، وواحد على السطوح. كيمو في الزقاق، وعبقرينو وراه.
 * camera: الكاميرا من الزقاق على باب البقالة، وبعدين تطلع على اللي على السطوح.
 */
export const MISSION_05_ALLEY: ScriptLine[] = [
  abq('اللي على السطوح شافك.', 34),
  kimo('عايزه يشوفني.', 26),
  abq('والست اللي في الدور الأرضي فتحت الشباك.', 35),
  kimo('تقفل؟', 27),
  abq('مش هتقفل. هي بتشوف.', 36),
  kimo('يبقى مفيش قزاز يتكسر.', 28),
  abq('ومفيش عربية تتقلب. الشارع ده ضيق.', 37),
  kimo('وأنا أعمل إيه في الضيق؟', 29),
  abq('تخليهم هما اللي يتحركوا. إنت واقف.', 38),
  kimo('الوقوف ده مش أسلوبي.', 30),
  abq('النهاردة أسلوبك.', 39),
  kimo('واللي على السطوح؟', 31),
  abq('هينزل. اللي على السطوح بينزل لما يخاف.', 40),
  kimo('وأنا هخليه يخاف.', 32),
];

/**
 * مهمة 05 · البقال — الحارة السكنية، جوّه البقالة، بعد ما البلطجية مشيو
 * scene: البقال قاعد على كرسي ورا الكاونتر، والكرسي اللي جنبه مقلوب. كيمو واقف عند الباب، وعبقرينو بيلف في المكان.
 * camera: الكاميرا على الكراسي المقلوبة، وبعدين على البقال وهو بيرفع راسه.
 */
export const MISSION_05_GROCER: ScriptLine[] = [
  grocer('ستة؟'),
  kimo('ستة.', 33),
  grocer('وواحد منهم كان على السطوح؟'),
  abq('نزل.', 41),
  grocer('أنا قاعد هنا من سنة ٨٤. مفيش حد دخل البقالة دي بالطريقة دي.'),
  kimo('إنت كويس؟', 34),
  grocer('أنا كويس. الدرج اللي ورا بيودّي على السطوح، وأنا قافله.'),
  abq('عشان كده محدش طلع غير واحد.', 42),
  grocer('هما مش من الحارة.'),
  kimo('عرفت منين؟', 35),
  grocer('اللي من الحارة بياخد بالحساب. دول كانوا بيسألوا عن العنوان.'),
  abq('سألوا عن إيه بالظبط؟', 43),
  grocer('سألوا عن المطبعة.'),
  kimo('مين اللي بعتهم؟', 36),
  grocer('محدش بعت حد. دول كان معاهم ورق مطبوع.'),
];

/**
 * Mission 5 as the engine runs it.
 *
 * The design document's objective is the scene's own: six thugs around the
 * grocery, cleared without a single one of the neighbourhood's people dying.
 * The six are the fight; the civilians are not built as targets, so the
 * document's fail state (more than one civilian dead) has nothing to count yet
 * and is not wired.
 *
 * The ring is on the residential street outside the grocery. The grocer stands
 * at his door facing the street, which is where the third scene finds him; the
 * shop's interior is not built, so he is stood outside it rather than inside.
 */
export const MISSION_05: CampaignMission = {
  id: 'neighbourhood-clear',
  title: { en: 'Clearing the Neighbourhood', ar: 'تطهير الحارة' },
  place: { en: 'The grocery street · the neighbourhood · night', ar: 'شارع البقالة · الحارة · بالليل' },
  objective: {
    en: 'Stand and listen: the street, then the alley, then the grocer.',
    ar: 'اقف اتفرج: الشارع، وبعدها الزقاق، وبعدها البقال.',
  },
  rewardCash: 1100,
  timeLeft: 0,
  spot: {
    id: 'neighbourhood-clear',
    title: { en: 'Clearing the Neighbourhood', ar: 'تطهير الحارة' },
    description: {
      en: 'Six thugs have the neighbourhood grocery surrounded, at night.',
      ar: 'ستة بلطجية قافلين بقالة الحارة، بالليل.',
    },
    // In front of the neighbourhood grocery, بقالة النور, which is now a real
    // enterable interior on block (-140, -28): its door faces south at z -9.6,
    // so the ring sits three metres out from it on the street. The shop stands
    // 5.3 m west of the block centre (city.ts says why), so the ring stands in
    // front of the shop, not in front of the empty middle of the block.
    x: -145.3,
    z: -6.5,
    reward: 1100,
    color: 0xef4444,
  },
  cast: [
    // The grocer, at his own door on the block's east face, facing the street.
    // Inside his own shop, two metres behind the door, facing out at the
    // player. The shop is enterable and has its own vendor behind the counter;
    // this is the mission's grocer, in the scene the document writes him in.
    { key: 'grocer', x: -145.3, z: -11.2, yaw: Math.PI },
  ],
  lines: () => [MISSION_05_STREET, MISSION_05_ALLEY, MISSION_05_GROCER].flat(),
  gameplay: {
    objective: {
      en: 'Clear the six thugs off the grocery without touching the neighbourhood',
      ar: 'خلّص على الستة اللي على البقالة من غير ما تلمس أهل الحارة',
    },
    hostiles: { count: 6, x: -140, z: -1.5, spread: 12 },
    timeLimit: 0,
    startBanner: { en: 'Six on the door. Clear them.', ar: 'ستة على الباب. خلّص عليهم.' },
  },
};
