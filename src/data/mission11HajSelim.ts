import { MISSION_11_TOWER, type ScriptLine } from './voiceLines';
import { abq, kimo, mostashar, selim, type CampaignMission } from './campaignMission';
import { pointOf } from '../game/landmarks';

/**
 * Mission 11 — «الحاج عبد الغفور البرعي» — the Palm Tower: the entrance, the service lift,
 * the top floor, and the helicopter outside it.
 *
 * The text is the dialogue document's, line for line and in play order. The top
 * floor scene is not repeated here: it lives in voiceLines.ts as
 * MISSION_11_TOWER with the Counsellor's takes L11-L19 and Abdel Ghaffar's L01-L07.
 *
 * Every line here has a take. The Counsellor's top-floor lines are L11-L19 and
 * Abdel Ghaffar's are L01-L07, both in voiceLines.ts; the lobby, lift and post-helicopter
 * beats carry their numbers explicitly at each call, the Counsellor from L20 and
 * Abdel Ghaffar from L08, so a line inserted here can never shift the audio under the
 * words. Abqarino carries L157 to L172, matched by exact text in
 * abqarino-take-map.csv. The top-floor scene's Kimo lines carry his takes 104 to
 * 114; the lobby and the lift are not on his sheet, so those stay text only.
 */

/**
 * مهمة 11 · الحاج عبد الغفور البرعي — برج النخيل، المدخل من جوه، قبل الفجر
 * scene: مدخل البرج من جوه، وتلات لمبات حمرا على السلم. صوت الهليكوبتر جاي من فوق.
 * camera: الكاميرا على السلم، وبعدين على السقف وهو بيهتز.
 */
export const MISSION_11_LOBBY: ScriptLine[] = [
  abq('خمس دقايق.', 157),
  kimo('وآخر دور؟'),
  abq('سبعتاشر دور، والسلم مقفول من تحت.', 158),
  kimo('يعني مفيش سلم.'),
  abq('فيه مصعد خدمة بيفتح على الستاشر.', 159),
  kimo('والدور اللي بعده؟'),
  abq('سلم واحد، عليه راجل واحد.', 160),
  kimo('والمستشار؟'),
  abq('فوق معاه. بقاله ساعة.', 161),
  kimo('والهليكوبتر؟'),
  abq('بتلف. لسه مش نازلة.', 162),
  kimo('خمس دقايق.'),
  abq('أربع، من أول ما المصعد يفتح.', 163),
];

/**
 * مهمة 11 · المصعد والراجل — برج النخيل، مصعد الخدمة والسلم، قبل الفجر
 * scene: مصعد خدمة صغير، والباب بيتفتح على دور ضلمة، والسلم طالع منه. راجل واقف على البسطة، والراديو بتاعه على الدرجة اللي تحته.
 * camera: الكاميرا من جوّه المصعد على الباب وهو بيتفتح، وبعدين من تحت على الراجل واقف على البسطة.
 */
export const MISSION_11_ELEVATOR: ScriptLine[] = [
  abq('الستاشر. الباب اللي قصادك سلم، وبعده دور واحد.', 164),
  kimo('والراجل؟'),
  abq('على البسطة، والراديو بتاعه على الدرجة اللي تحته.', 165),
  kimo('يعني مش سامع.'),
  abq('بيسمع. بس بيسمع الراديو.', 166),
  kimo('بيستنى إيه؟'),
  abq('بيستنى المصعد. لو ناديته، هيجي.', 167),
  kimo('وأنا واقف في المصعد.'),
  abq('إنت واقف في نص المصعد، والنور مش بيوصلك.', 168),
  kimo('والوقت؟'),
  abq('تلات دقايق.', 169),
  kimo('طالع.'),
  abq('سيب باب المصعد مفتوح.', 170),
  kimo('ليه؟'),
  abq('عشان لو حد بص، يشوف مصعد فاضي ومش يشوف سلم.', 171),
  kimo('ولو اتقفل؟'),
  abq('الباب اللي فوق بيتقفل من جوّه. لو اتقفل، أنا مش هعرف أفتحه من هنا.', 172),
];

/**
 * مهمة 11 · بعد الهليكوبتر — برج النخيل، آخر دور، الفجر
 * scene: الشباك الزجاجي مفتوح، والهليكوبتر بتنزل على البسطة بره. الحاج عبد الغفور البرعي واقف، والمستشار جنبه، والورق في إيد كيمو.
 * camera: الكاميرا على الهليكوبتر وهي بتنزل، وبعدين من جوّه على الورق في إيد كيمو.
 */
export const MISSION_11_AFTER_HELI: ScriptLine[] = [
  mostashar('الهليكوبتر بتنزل. وقتها مش وقتنا.', 20),
  kimo('ووقتي؟'),
  mostashar('إنت جبت ورق. الورق بيفضل، وإحنا بنمشي.', 21),
  kimo('إنت مش ماشي.'),
  mostashar('أنا محامي. المحامي مبيجريش.', 22),
  selim('أنا ماشي.', 8),
  kimo('ومعايا الورق.'),
  selim('عارف. الورق مش هو اللي بيمشي.', 9),
  kimo('الورق هو اللي بيفضل.'),
  selim('أيوه.', 10),
  mostashar('الاسم محتاج تلات ورقات. الاسم مش بيقف على ورقتين.', 23),
  kimo('اللي يكفي.'),
  mostashar('اللي يكفي مش رقم. الرقم تلاتة.', 24),
  selim('إنت جاي؟', 11),
  mostashar('لأ. أنا هقعد.', 25),
  // PLACEHOLDER (missing prop/anim): الحاج عبد الغفور البرعي بيمشي ناحية الهليكوبتر، والمستشار واقف مكانه.
  mostashar('تصبح على خير.', 26),
  // PLACEHOLDER (missing prop/anim): الهليكوبتر بترتفع، ونورها بيلف على الأوضة، والمستشار واقف عند الشباك.
];


/**
 * Mission 11 as the engine runs it.
 *
 * The design doc's gameplay (reach him before the helicopter leaves, five
 * minutes, fail when it takes off) is not built yet, so this plays as the scene
 * the document writes and timeLeft stays 0. The doc's 3,500 reward is kept.
 */
export const MISSION_11: CampaignMission = {
  id: 'haj-selim',
  title: { en: 'Haj Abdel Ghaffar El-Barai', ar: 'الحاج عبد الغفور البرعي' },
  place: { en: 'The Palm Tower · entrance, lift, top floor · before dawn', ar: 'برج النخيل · المدخل والمصعد وآخر دور · قبل الفجر' },
  objective: {
    en: 'Stand and listen: the entrance, the service lift, then the top floor.',
    ar: 'اقف اتفرج: المدخل، وبعده المصعد، وبعده آخر دور.',
  },
  rewardCash: 3500,
  timeLeft: 0,
  spot: {
    id: 'haj-selim',
    title: { en: 'Haj Abdel Ghaffar El-Barai', ar: 'الحاج عبد الغفور البرعي' },
    description: {
      en: 'Get up to the Palm Tower entrance before dawn.',
      ar: 'روح لمدخل برج النخيل قبل الفجر.',
    },
    // The apron in front of the tower door, from the landmark table.
    x: pointOf('palmTower', 'forecourt').x,
    z: pointOf('palmTower', 'forecourt').z,
    reward: 3500,
    color: 0xb45309,
  },
  cast: [
    // The Counsellor is at the same apron spot as mission 10, so the engine
    // places him once, not twice. Abdel Ghaffar waits on the other side of the door.
    {
      key: 'mostashar',
      x: pointOf('palmTower', 'entrance').x - 1.1,
      z: pointOf('palmTower', 'entrance').z - 2.8,
      yaw: -Math.PI / 2,
    },
    {
      key: 'selim',
      x: pointOf('palmTower', 'entrance').x - 1.1,
      z: pointOf('palmTower', 'entrance').z + 2.8,
      yaw: -Math.PI / 2,
    },
  ],
  lines: () => [MISSION_11_LOBBY, MISSION_11_ELEVATOR, MISSION_11_TOWER, MISSION_11_AFTER_HELI].flat(),
  // The design doc's five minute clock, and the helicopter taking off if the
  // player is late.
  //
  // The objective is the lift lobby on the top floor, not the rooftop pad. The
  // pad is a real surface at the tower's roof height, but the lobby is enclosed
  // at 30 m and the stairs above it have no geometry, so the pad cannot be
  // walked to from the lift - a player who took the lift would stand under the
  // objective with no way up. Both points come from the landmark table, so when
  // the stairs are built the objective can move back to the pad by changing one
  // line here.
  gameplay: {
    objective: {
      en: 'Reach the tower roof before the helicopter lifts off',
      ar: 'اوصل لسطح البرج قبل ما الهليكوبتر تقلع',
    },
    reach: {
      x: pointOf('palmTower', 'liftLanding').x,
      z: pointOf('palmTower', 'liftLanding').z,
      y: pointOf('palmTower', 'liftLanding').y,
      radius: 4,
    },
    timeLimit: 300,
    startBanner: { en: 'The helicopter is warming up. Move!', ar: 'الهليكوبتر بتسخن. اتحرك!' },
  },
};
