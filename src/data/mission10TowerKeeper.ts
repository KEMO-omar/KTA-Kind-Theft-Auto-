import { MISSION_10_GATE, type ScriptLine } from './voiceLines';
import { abq, kimo, type CampaignMission } from './campaignMission';
import { pointOf } from '../game/landmarks';

/**
 * Mission 10 — «اللي بيحمي البرج» — Palm Island, the bridge and the tower gate.
 *
 * The text is the dialogue document's, line for line and in play order. The
 * gate scene is not repeated here: it lives in voiceLines.ts with the other
 * recorded scenes and is reused as it is.
 *
 * Abqarino carries the takes the archive recorded for this mission, L132 to
 * L156, matched by exact text in abqarino-take-map.csv. The gate scene carries
 * the Counsellor's own takes, mostashar L01-L10. The gate scene's Kimo lines
 * carry his takes 096 to 103; the bridge, the after-gate and the breach are not
 * on his sheet, so those stay text only and the scene holds each one for a
 * readable moment.
 */

/**
 * مهمة 10 · اللي بيحمي البرج — جزيرة النخيل، الكوبري اللي على الجزيرة، بالليل
 * scene: الكوبري على الجزيرة، وقصاده بوابة البرج ونورها الأبيض. أربع درونات بتلف فوق البوابة.
 * camera: الكاميرا من فوق الكوبري على البوابة، وبعدين على الدرونات وهي بتلف.
 */
export const MISSION_10_BRIDGE: ScriptLine[] = [
  abq('أربع درونات. واحدة منهم بتبص على الكوبري.', 132),
  kimo('والبوابة؟', 160),
  abq('ستة حرس، وواحد في الكشك بيشرب شاي.', 133),
  kimo('الدرونات دي بتضرب؟', 161),
  abq('بتبص. الضرب في الكشك.', 134),
  kimo('يعني أول ما أدخل، هي شافتني.', 162),
  abq('أول ما تتحرك على الكوبري، هي شافتك.', 135),
  kimo('طب أدخل منين؟', 163),
  abq('من المية. في سلم ورا البوابة.', 136),
  kimo('والحرس؟'),
  abq('الحرس بيتأجر بالوردية، والوردية بتتغير قبل الفجر.', 137),
  kimo('يعني إحنا مستنيين؟'),
  abq('مستنيين عشر دقايق. مش أكتر.', 138),
];

/**
 * مهمة 10 · بعد البوابة — جزيرة النخيل، جوّه البوابة، بالليل
 * scene: البوابة اتفتحت لجوّه، والحوش فاضي، وأربع درونات فوق. الكشك على الشمال، وفيه واحد واقف بيشرب.
 * camera: الكاميرا على البوابة وهي بتفتح، وبعدين من فوق على الدرونات وهي بتلف.
 */
export const MISSION_10_AFTER_GATE: ScriptLine[] = [
  abq('البوابة فتحت. إنت جوّه.', 139),
  kimo('والدرونات شافت؟'),
  abq('واحدة لفت عليك. اقف مكانك.', 140),
  kimo('واقف.'),
  abq('عدّت. التانية جاية على نفس الخط.', 141),
  kimo('يعني لو مشيت معاها؟'),
  abq('بتمشي وراها. أربع درونات على دايرة، وفي نص الدايرة مش شايفين.', 142),
  kimo('والحرس؟'),
  abq('ستة. واحد في الكشك، وخمسة على الحيطة.', 143),
  kimo('شافوني؟'),
  abq('اللي في الكشك بيشرب. الخمسة باصصين على الباب.', 144),
  kimo('يعني أنا في ضهرهم.'),
  abq('إنت في ضهرهم. امشي على الحيطة ومتطلعش على الباب.', 145),
];

/**
 * مهمة 10 · الاقتحام — جزيرة النخيل، الحوش والكشك، قبل الفجر
 * scene: الحوش واسع، والكشك على الشمال، وتلاتة واقفين على باب البرج، واتنين على البوابة. الدرونات بترتفع وتنزل على نفس الخط.
 * camera: الكاميرا من فوق على الحوش كله، وبعدين على كيمو وهو بيمشي على الحيطة.
 */
export const MISSION_10_BREACH: ScriptLine[] = [
  abq('الكشك ده مش هيضرب. هو بس اللي بيقول إنه شافك.', 146),
  kimo('يعني أسيبه.'),
  abq('سيبه، بس متعديش قصاده. عدّي من وراه.', 147),
  kimo('والتلاتة؟'),
  abq('دول اللي بيمنعوك. واحد فيهم بيفتح باب البرج من جوّه.', 148),
  kimo('هو الأول.'),
  abq('هو الأول. والتاني بيتكلم في الراديو. أول ما يتكلم، الخمسة كلهم بيسمعوا.', 149),
  kimo('واللي بيفتح الباب؟'),
  abq('بيفتحه من جوّه. لو ضربت، الباب هيفضل مقفول.', 150),
  kimo('يبقى أدخل معاه.'),
  abq('تدخل معاه، وأنا هقفل الدرونات.', 151),
  kimo('بتقفلها إزاي؟'),
  abq('كلهم على نفس الشبكة. الكشك هو اللي بيوجّهها.', 152),
  kimo('أروح للكشك.'),
  abq('الكشك بيشوف كل حاجة. لو دخلته، هيشوفك.', 153),
  kimo('طب؟'),
  abq('أنا هدخل على الجهاز من بره. إنت خليك على الباب.', 154),
  kimo('والوقت؟'),
  abq('أربع دقايق.', 155),
  kimo('الباب فتح.'),
  abq('الدرونات وقفت. اطلع قبل ما حد يلاحظ.', 156),
];


/**
 * Mission 10 as the engine runs it.
 *
 * The design doc's gameplay for this mission (four drones over the gate, six
 * guards, a stealth entry through the courtyard, fail on the clock or on two
 * deaths) is not built yet. Until it is, the mission plays as the scene the
 * document writes: the bridge, the gate, the courtyard, the breach. timeLeft
 * stays 0 so the clock cannot fail a scene, exactly as mission 9 does. The
 * doc's 2,600 reward is kept.
 */
export const MISSION_10: CampaignMission = {
  id: 'tower-keeper',
  title: { en: 'The Tower Keeper', ar: 'اللي بيحمي البرج' },
  place: { en: 'Palm Island · the bridge and the tower gate', ar: 'جزيرة النخيل · كوبري البرج والبوابة' },
  objective: {
    en: 'Stand and listen: the bridge, then the gate, then the courtyard.',
    ar: 'اقف اتفرج: الكوبري، وبعدها البوابة، وبعدها الحوش.',
  },
  rewardCash: 2600,
  timeLeft: 0,
  spot: {
    id: 'tower-keeper',
    title: { en: 'The Tower Keeper', ar: 'اللي بيحمي البرج' },
    description: {
      en: 'Take the island bridge to the Palm Tower gate on Palm Island.',
      ar: 'خد كوبري الجزيرة لحد بوابة برج النخيل.',
    },
    // On the island link road at the north bridge, facing the tower gate.
    x: 270,
    z: -56,
    reward: 2600,
    color: 0xf59e0b,
  },
  cast: [
    // The Counsellor waits on the apron in front of the tower door. The point
    // comes from the landmark table, so a moved tower moves him with it.
    { key: 'mostashar', x: pointOf('palmTower', 'forecourt').x, z: pointOf('palmTower', 'forecourt').z, yaw: -Math.PI / 2 },
  ],
  lines: () => [MISSION_10_BRIDGE, MISSION_10_GATE, MISSION_10_AFTER_GATE, MISSION_10_BREACH].flat(),
  // The gate the scene talks about: six guards, and the clock the design doc
  // puts on the entry. The drones are still missing meshes.
  gameplay: {
    objective: {
      en: 'Take down the six guards holding the tower gate',
      ar: 'خلّص على الستة حرس اللي واقفين على بوابة البرج',
    },
    hostiles: {
      count: 6,
      x: pointOf('palmTower', 'forecourt').x,
      z: pointOf('palmTower', 'forecourt').z,
      spread: 20,
    },
    timeLimit: 120,
    startBanner: { en: 'Six guards on the gate. Go!', ar: 'ستة حرس على البوابة. يلا بينا!' },
  },
};
