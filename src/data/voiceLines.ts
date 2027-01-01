import type { VoiceCharacterId } from '../game/voices';

/**
 * The recorded scenes, line by line.
 *
 * Text comes from Kimo's own script. A line with `voice` is one of his takes and
 * its length drives the scene; a line without one is text only and is held for a
 * readable moment. Both Kimo and Abqarino have recorded takes, so a line that
 * carries words the archive recorded must ask for its take.
 */

export type ScriptSpeaker = 'kimo' | 'abqarino' | 'aseela' | 'grocer' | VoiceCharacterId;

export interface ScriptLine {
  speaker: ScriptSpeaker;
  text: string;
  voice?: { character: VoiceCharacterId; line: number };
}

const kimo = (text: string, line?: number): ScriptLine => ({
  speaker: 'kimo',
  text,
  ...(line === undefined ? {} : { voice: { character: 'kimo' as const, line } }),
});
const abq = (text: string, line?: number): ScriptLine => ({
  speaker: 'abqarino',
  text,
  ...(line === undefined ? {} : { voice: { character: 'abqarino' as const, line } }),
});
const said = (character: VoiceCharacterId, line: number, text: string): ScriptLine => ({
  speaker: character,
  text,
  voice: { character, line },
});

/**
 * Kimo, with one of his 122 recorded takes.
 *
 * His takes have been in the build at /audio/voices/takes/kimo_###.mp3 all
 * along; the plain `kimo()` helper simply never asked for one, so every scene
 * he was in played silent under his subtitles. The take number is the script
 * line number, the same convention the archive uses.
 */
export const kimoSaid = (line: number, text: string): ScriptLine => ({
  speaker: 'kimo',
  text,
  voice: { character: 'kimo', line },
});

/**
 * Aseela, with the re-recorded takes that match the current script.
 *
 * The subtitle text in the campaign is the recording script's, and its takes
 * are asila_001..021 at /audio/voices/takes/. The older aseela_L* files say
 * different words, so a scene written against the current script must ask for
 * the asila id, not the aseela one.
 */
export const asilaSaid = (line: number, text: string): ScriptLine => ({
  speaker: 'aseela',
  text,
  voice: { character: 'asila', line },
});

/** Mission 9, first half: the officer's office at the police HQ, at night. */
export const MISSION_9_OFFICE: ScriptLine[] = [
  abq('الدورية رجعت تلف. عندك دقيقتين.', 129),
  kimo('الملف في إيدي.', 88),
  abq('والإنذار اللي في السقف؟', 130),
  kimo('بيعد. مش بيرن.', 89),
  abq('لسه. الفرق ثانية.', 131),
  said('tamer', 1, 'إنت اللي فتحت الدرج؟'),
  kimo('أنا.', 90),
  said('tamer', 2, 'الدرج ده مش بتاعي.'),
  kimo('طب بتاع مين؟', 91),
  said('tamer', 3, 'بتاع اللي دفع تمنه.'),
  kimo('فيه اسمك؟', 92),
  said('tamer', 4, 'قعد تلات سنين في الدرج. أنا مش زعلان إنه مشي.'),
  kimo('ولو حد سألك؟', 93),
  said('tamer', 5, 'هقول مفيش حاجة حصلت. ده اللي بقوله كل ليلة.'),
  kimo('وأنا؟', 94),
  said('tamer', 6, 'إنت مش هنا.'),
  said('tamer', 7, 'أنا مش سايبك. أنا مش شايفك. اقفل الدرج وراك.'),
  kimo('ليه سايبني أطلع؟', 95),
];

/** Mission 9, second half: the room behind the paper shop, after midnight. */
export const MISSION_9_BACKROOM: ScriptLine[] = [
  said('rafai', 1, 'الملف مشي من القسم؟'),
  said('bilal', 1, 'قبل نص ساعة.'),
  said('rafai', 2, 'ونص ساعة قعدت فين؟'),
  said('bilal', 2, 'جيت على طول.'),
  said('rafai', 3, 'أنا دفعت في الملف ده تمن مطبعتين.'),
  said('bilal', 3, 'أنا هجيبه.'),
  said('rafai', 4, 'إنت هتجيب ورق من قسم شرطة؟'),
  said('bilal', 4, 'عندي ناس هناك.'),
  said('rafai', 5, 'عندك ناس بتاخد. مفيش حد فيهم بيدي.'),
  said('bilal', 5, 'أقول للحاج؟'),
  said('rafai', 6, 'الحاج بيسأل عن الأرض. أنا اللي هسأل عن الملف.'),
  said('bilal', 6, 'واللي في الملف؟'),
  said('rafai', 7, 'اللي في الملف دفع. إنت شوفت حد دفع وزعل؟'),
  said('rafai', 8, 'اقفله بالفلوس. الدم بيغلي الورق.'),
  said('bilal', 7, 'والكاميرات اللي في المطبعة؟'),
  said('rafai', 9, 'شوف مين شاف الكاميرات. وأنا عايز أعرف قبل القسم يعرف.'),
];

/** Mission 10: the tower gate on Palm Island, at night. */
export const MISSION_10_GATE: ScriptLine[] = [
  said('mostashar', 1, 'مساء الخير. حضرتك مين؟'),
  kimo('مش مهم.', 96),
  said('mostashar', 2, 'بالعكس. أنا بكتب الأسماء.'),
  kimo('افتح البوابة.', 97),
  said('mostashar', 3, 'البوابة مش بتاعتي. أنا مستشار.'),
  kimo('طب إنت واقف هنا ليه؟', 98),
  said('mostashar', 4, 'عشان أقولك إنها مقفولة.'),
  kimo('وأنا هفتحها.', 99),
  said(
    'mostashar',
    5,
    'افتح. بس اللي هيفتح البوابة دي هيتحاسب على كل حاجة وراها. من الحديد لحد آخر دور.',
  ),
  kimo('أنا مش جاي أتحاسب.', 100),
  said('mostashar', 6, 'كله جاي يخبّط. مفيش حد جاي يقرا.'),
  said('mostashar', 7, 'أنا معايا سيديهات.'),
  kimo('سيديهات إيه؟', 101),
  said('mostashar', 8, 'الجزيرة دي كلها. كل عقد، وكل تصريح، وكل حاجة ممكن تتحبس عليها.'),
  kimo('والحرس؟', 102),
  said('mostashar', 9, 'الحرس بيتأجر. الورق هو اللي بيفضل.'),
  kimo('هبعتلك حد يقراهم.', 103),
  said('mostashar', 10, 'ابعت. أنا مش مستعجل.'),
];

/** Mission 11: the top floor of the Palm Tower, before dawn. */
export const MISSION_11_TOWER: ScriptLine[] = [
  said('mostashar', 11, 'وصلت قبل الخمس دقايق.'),
  kimo('عندي الملف.', 104),
  said('mostashar', 12, 'شوفته.'),
  kimo('وعندي التسجيل.', 105),
  said('mostashar', 13, 'شوفته.'),
  kimo('يبقى إنت عارف.', 106),
  said('mostashar', 14, 'الاسم مكتوب. إنت عايز حد يصدقه.'),
  kimo('أنا مش جاي أسمع كلام.', 107),
  said('mostashar', 15, 'الحاج مش بيتكلم كتير.'),
  kimo('وأنا مش جاي أتكلم.', 108),
  said('mostashar', 16, 'عشان كده إحنا بنتكلم.'),
  said('mostashar', 17, 'أنا معايا سيديهات.'),
  kimo('إنت كل مرة.', 109),
  said('mostashar', 18, 'كل مرة. لأن كل مرة بتفرق.'),
  kimo('الهليكوبتر مستنياك.', 110),
  said('mostashar', 19, 'خد وقتك. إحنا معانا وقت. إنت اللي معندكش.'),
  said('selim', 1, 'إنت كيمو.'),
  kimo('عارف اسمي؟', 111),
  said('selim', 2, 'أنا عارف كل اللي في الملف.'),
  said('selim', 3, 'البرج ده بني في تلات سنين. الأرض اللي تحته، أنا استنيت عليها عشرين.'),
  kimo('والكافيه كان واقف عليها.', 112),
  said('selim', 4, 'وأنا استنيت. ده الفرق بينا.'),
  kimo('معايا اللي في الملف.', 113),
  said('selim', 5, 'وريه لمين؟'),
  kimo('للمحكمة.', 114),
  said('selim', 6, 'المحكمة بتفتح الصبح. أنا هكون هناك قبلها.'),
  said('selim', 7, 'خد الورق معاك. أنا مش محتاج أشيله.'),
];

/** Speaker names as the subtitle shows them. */
export const SPEAKER_NAME: Record<ScriptSpeaker, { en: string; ar: string }> = {
  kimo: { en: 'Kimo', ar: 'كيمو' },
  abqarino: { en: 'Abqarino', ar: 'عبقرينو' },
  aseela: { en: 'Aseela', ar: 'أصيلة' },
  // The same woman, under the take set her current lines were recorded as.
  // The subtitle must not tell the player the voice changed.
  asila: { en: 'Aseela', ar: 'أصيلة' },
  tamer: { en: 'Tamer El-Gayyar', ar: 'تامر الجيار' },
  rafai: { en: "Master Refa'i", ar: 'رفاعي الدسوقي' },
  mostashar: { en: 'The Counsellor', ar: 'سيادة المستشار' },
  selim: { en: 'Haj Abdel Ghaffar El-Barai', ar: 'الحاج عبد الغفور البرعي' },
  bilal: { en: 'Bilal', ar: 'بلال' },
  grocer: { en: 'The Grocer', ar: 'البقال' },
};

/** Subtitle colour per speaker, matching how each one is drawn in the city. */
export const SPEAKER_COLOR: Record<ScriptSpeaker, string> = {
  kimo: '#f59e0b',
  abqarino: '#14b8a6',
  aseela: '#ec4899',
  asila: '#ec4899',
  tamer: '#94a3b8',
  rafai: '#a16207',
  mostashar: '#b45309',
  selim: '#334155',
  bilal: '#7f1d1d',
  grocer: '#0f766e',
};
