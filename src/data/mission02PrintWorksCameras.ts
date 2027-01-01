import { abq, kimo, type CampaignMission } from './campaignMission';
import { PRINT_WORKS_SPOTS } from '../game/newCity/printWorks';
import type { ScriptLine } from './voiceLines';

/**
 * مهمة 02 · كاميرات المطبعة — زقاق ورا مطبعة وسط البلد، بالليل
 *
 * The opening is the Chapter 1 document's, line for line: ten lines, in the
 * document's order. The document also fixes the place (زقاق ضيق ورا مطبعة وسط
 * البلد), the staging (لابتوب على كراتين), the camera, and the trigger
 * (المهمة تبدأ لما عبقرينو يوصل اللابتوب بخط المطبعة، والعداد يبدأ تلات دقايق).
 *
 * There is a second, longer opening for this mission on Abqarino's path in the
 * full dialogue document (twelve lines, Kimo knocking on the front door, «تلات
 * دقايق من أول ما الشاشة تفتح»). It is not in this file: the Chapter 1 document
 * is the opening this build plays, and the two are not the same scene. Recorded
 * in the report rather than merged.
 *
 * Kimo's five lines here are kimo_011 to kimo_015: the sheet's mission-02 opening
 * is five Kimo lines, and it sits between mission 01 (kimo_006 to 010) and
 * mission 03 (kimo_016 to 020), so the run is forced at both ends.
 *
 * scene: ليل. زقاق ضيق ورا مطبعة وسط البلد. باب حديدي وشباك عالي فيه نور. كيمو
 *        وعبقرينو واقفين في الزقاق اللي قصاد الباب، واللابتوب على كراتين.
 * camera: الكاميرا من جوّه الزقاق على الباب الحديدي، وبعدين تلف على وش عبقرينو
 *        وهو بيربط اللابتوب.
 */
export const MISSION_02_ALLEY: ScriptLine[] = [
  abq('السيرفر على نفس خط النت بتاع المطبعة.', 6),
  kimo('يعني إحنا داخلين على نفس الباب.', 11),
  // The text follows the recording, take 7 (the shadda on بّرّه included).
  abq('أنا مش داخل. أنا واخد الخط من بّرّه.', 7),
  kimo('والكاميرات هتعرف تجيبها من برّه؟', 12),
  abq('الكاميرات بتكتب على السيرفر. أول ما أدخل، هشوف اللي شافوه.', 8),
  kimo('وبعدين نمحي اللي شافوه.', 13),
  abq('وبعدين نطلع. تلات دقايق وبس.', 9),
  kimo('ولو بلال طلع من الباب؟', 14),
  abq('متتكلمش معاه. اتكلم معايا في التليفون.', 10),
  kimo('تمام. تلات دقايق وتبقى جاهز.', 15),
];


/**
 * مهمة 02 · كاميرات المطبعة · مسار عبقرينو — الشارع اللي قدام المطبعة، بالليل
 *
 * The second opening for this mission, from the full dialogue document: the
 * player is Abqarino in the car with the tablet, and Kimo is the one standing
 * at the print works door. Twelve lines, the document's own order.
 *
 * scene: عبقرينو قاعد في العربية والتابلت على رجليه. كيمو واقف عند باب المطبعة،
 *        وإيده على الحديد.
 * camera: (الكاميرا من جوه العربية على الشاشة، وبعدين من الباب على كيمو وهو
 *        بيخبط.)
 *
 * The clock is the document's own in this branch: «تلات دقايق من أول ما الشاشة
 * تفتح. مش من أول ما تخبط» - it starts when the screen opens, not when Kimo
 * knocks. The fight below is shared with the other branch, so the clock still
 * runs from the fight; the branch changes the scene and who stands where.
 */
export const MISSION_02_DOOR: ScriptLine[] = [
  kimo('أخبط؟', 123),
  abq('استنى. لسه بفتح الخط.', 11),
  kimo('أنا واقف قدام باب مطبعة، والحرس شايفني.', 124),
  abq('عشان كده إنت اللي هتخبط، مش أنا.', 12),
  kimo('أخبط وأجري؟', 125),
  abq('تخبط وتستنى. عايزهم يطلعوا كلهم بره.', 13),
  kimo('وإنت بتعمل إيه؟', 126),
  abq('أنا داخل من نفس الخط اللي بيشوفوا بيه.', 14),
  kimo('ولو نزلوا عليّا؟', 127),
  // The text follows the recording, take 15: the shorter line that was here
  // said less than the audio does.
  abq('متضربش. الفرق بين الاقتحام والهاك إن حد يفضل واقف.', 15),
  kimo('تلات دقايق؟', 128),
  abq('تلات دقايق من أول ما الشاشة تفتح. مش من أول ما تخبط.', 16),
];

/**
 * Mission 02 as the engine runs it.
 *
 * The map has no print-works building: the only print works in the build is a
 * mission spot and a set of spawned guards, so the mission stands on the street
 * where those already are (-28, -56, between the co-op ring and the story ring,
 * a line the map already walks). When a building arrives, the spot moves to it
 * and nothing else in this file changes.
 *
 * The body: the guards come out for the man standing at the door. The document
 * gives this mission one number and one only - three minutes - so the clock is
 * the document's 180 seconds, running on the fight. The count is mine.
 */
export const MISSION_02: CampaignMission = {
  id: 'print-works-cameras',
  title: { en: 'The Print Works Cameras', ar: 'كاميرات المطبعة' },
  place: { en: 'The alley behind the print works · downtown · night', ar: 'ورا مطبعة وسط البلد · بالليل' },
  objective: {
    en: 'Get onto the print works line and pull the camera feed',
    ar: 'ادخل على خط المطبعة واسحب الكاميرات',
  },
  // Chosen here: between the chapter 1 marker's 900 and the sweep's 1100.
  rewardCash: 950,
  // No clock on the scene: the document's three minutes belong to the job,
  // and the job is the fight that follows.
  timeLeft: 0,
  spot: {
    id: 'print-works-cameras',
    title: { en: 'The Print Works Cameras', ar: 'كاميرات المطبعة' },
    description: {
      en: 'The alley behind the downtown print works, at night. The line is live.',
      ar: 'الزقاق اللي ورا مطبعة وسط البلد، بالليل. الخط شغال.',
    },
    // The street in front of the print works, from the building's own walk
    // points. Mission 6 already holds the back door, and two rings on the same
    // spot fight over the same interact press; the document gives mission 2 two
    // places (the alley behind, the street in front) and this is the one a
    // player can reach on either path.
    x: PRINT_WORKS_SPOTS.street.x,
    z: PRINT_WORKS_SPOTS.street.z,
    reward: 950,
    color: 0x06b6d4,
  },
  // Two paths, two openings: the document writes this mission twice.
  cast: (ctx) =>
    ctx.characterId === 'abqarino'
      ? [
          // Playing as Abqarino: he is in the car, so Kimo stands at the door.
          { key: 'kimo', x: PRINT_WORKS_SPOTS.mainDoor.x, z: PRINT_WORKS_SPOTS.mainDoor.z + 2.2, yaw: 0 },
        ]
      : [
          // Playing as Kimo: Abqarino is in the alley with the laptop.
          { key: 'abqarino', x: PRINT_WORKS_SPOTS.street.x + 2.2, z: PRINT_WORKS_SPOTS.street.z, yaw: Math.PI },
        ],
  lines: (ctx) => (ctx.characterId === 'abqarino' ? MISSION_02_DOOR : MISSION_02_ALLEY),
  // Two paths, two fights. On Abqarino's path the document says «متضربش. الهاك
  // إن حد يفضل واقف»: three minutes standing at the car while the line opens,
  // and no firefight at all. On Kimo's path the guards come out for the man at
  // the door, which is the fight the mission was built around.
  gameplay: (ctx) =>
    ctx.characterId === 'abqarino'
      ? {
          objective: {
            en: 'Stay at the car and let the hack run. Do not shoot.',
            ar: 'اقف عند العربية وسيب الهاك يمشي. متضربش.',
          },
          // The document's three minutes, from when the screen opens. Six
          // metres of slack so standing by the car is enough.
          hold: { x: PRINT_WORKS_SPOTS.street.x, z: PRINT_WORKS_SPOTS.street.z, radius: 6, seconds: 180 },
          startBanner: {
            en: 'Three minutes from the screen opening. Stand still.',
            ar: 'تلات دقايق من أول ما الشاشة تفتح. اقف مكانك.',
          },
        }
      : {
          objective: {
            en: 'Take down the print works guards before the three minutes run out',
            ar: 'خلّص على حرس المطبعة قبل ما التلات دقايق تخلص',
          },
          // Chosen here: five guards, scattered 14m along the alley and the street.
          hostiles: { count: 5, x: PRINT_WORKS_SPOTS.warehouse.x, z: PRINT_WORKS_SPOTS.warehouse.z, spread: 12 },
          // The document's own number: «تلات دقايق وبس».
          timeLimit: 180,
          startBanner: {
            en: 'Three minutes. They are coming out.',
            ar: 'تلات دقايق. هما طالعين.',
          },
        },

};
