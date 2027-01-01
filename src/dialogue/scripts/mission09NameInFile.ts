/**
 * Mission 9 — «اسم في ملف» — the officer's office at night, then the room
 * behind the paper shop after midnight.
 *
 * Every recorded line is kept exactly as Kimo cut it: the officer is tamer
 * L01-L07, Refa'i is rafai L01-L09, Bilal is bilal L01-L07. The new text is
 * Kimo and Abqarino talking around those takes, and the two choices: what Kimo
 * says to the officer, and what he does when he hears Refa'i and Bilal.
 */

import type { DialogueScript } from '../types';

export const MISSION_9_DIALOGUE: DialogueScript = {
  id: 'mission-9-name-in-file',
  missionId: 'name-in-file',
  title: { ar: 'اسم في ملف', en: 'A Name in a File' },
  place: { ar: 'قسم الشرطة · مكتب المأمور · بعد نص الليل', en: "Police HQ · the officer's office · after midnight" },
  vars: { officer: 'none', backroom: 'none' },
  nodes: [
    {
      who: 'scene',
      ar: 'مكتب المأمور نوره نصه مطفّي. الدرج مفتوح، والملف في إيد كيمو. لمبة الإنذار في السقف بتعد بالسنت.',
    },
    { who: 'abqarino', ar: 'الدورية رجعت تلف. عندك دقيقتين.', via: 'radio', voice: 129 },
    { who: 'kimo', ar: 'الملف في إيدي.', voice: 88 },
    { who: 'abqarino', ar: 'والإنذار اللي في السقف؟', via: 'radio', voice: 130 },
    { who: 'kimo', ar: 'بيعد. مش بيرن.', voice: 89 },
    { who: 'abqarino', ar: 'لسه. الفرق ثانية.', via: 'radio', voice: 131 },

    { who: 'scene', ar: 'الباب بيتفتح من غير ما يخبط. المأمور واقف في النور، ومش باصص على الدرج.' },
    { who: 'tamer', ar: 'إنت اللي فتحت الدرج؟', voice: 1 },
    { who: 'kimo', ar: 'أنا.', voice: 90 },
    { who: 'tamer', ar: 'الدرج ده مش بتاعي.', voice: 2 },
    { who: 'kimo', ar: 'طب بتاع مين؟', voice: 91 },
    { who: 'tamer', ar: 'بتاع اللي دفع تمنه.', voice: 3 },
    {
      who: 'kimo',
      ar: 'فيه اسمك؟',
      id: 'ask-name',
      choices: [
        { id: 'push', ar: 'مين اللي دفع؟ عايز اسم.', set: { officer: 'pushed' }, goTo: 'push' },
        { id: 'quiet', ar: 'أسكت وأقفل الدرج وأنا باصصله.', set: { officer: 'quiet' }, goTo: 'quiet' },
        { id: 'cover', ar: 'أنا اللي دخلت. متسألنيش أنا ليه.', set: { officer: 'covered' }, goTo: 'cover' },
      ],
      voice: 92,
    },

    {
      id: 'push',
      who: 'abqarino',
      ar: 'متضغطش عليه. الراجل ده مش خايف منك، خايف من اللي دفع.',
      via: 'radio',
    },
    { who: 'kimo', ar: 'أنا مش طالب منك حاجة. أنا طالب اسم.', voice: 164, next: 'officer-four' },

    {
      id: 'quiet',
      who: 'scene',
      ar: 'كيمو بيقفل الدرج بالراحة، من غير ما يشيل عينه من المأمور. المأمور بيسيب إيده على المكتب.',
    },
    { who: 'abqarino', ar: 'كويس. سكوته أطول من كلامه.', via: 'radio', next: 'officer-four' },

    {
      id: 'cover',
      who: 'abqarino',
      ar: 'إنت بتدافع عنه؟',
      via: 'radio',
    },
    { who: 'kimo', ar: 'أنا بدافع عن الوقت اللي فاضل.', voice: 165, next: 'officer-four' },

    { id: 'officer-four', who: 'tamer', ar: 'قعد تلات سنين في الدرج. أنا مش زعلان إنه مشي.', voice: 4 },
    { who: 'kimo', ar: 'ولو حد سألك؟', voice: 93 },
    { who: 'tamer', ar: 'هقول مفيش حاجة حصلت. ده اللي بقوله كل ليلة.', voice: 5 },
    { who: 'kimo', ar: 'وأنا؟', voice: 94 },
    { who: 'tamer', ar: 'إنت مش هنا.', voice: 6 },
    { who: 'tamer', ar: 'أنا مش سايبك. أنا مش شايفك. اقفل الدرج وراك.', voice: 7 },
    { who: 'kimo', ar: 'ليه سايبني أطلع؟', voice: 95 },

    // New: the drive, and the number in the file.
    {
      who: 'scene',
      ar: 'بره القسم، العربية واقفة والنور مطفّي. كيمو فاتح الملف على رجليه، وعبقرينو بيفتح الباب وبيقعد.',
    },
    { who: 'abqarino', ar: 'وريني.' },
    { who: 'kimo', ar: 'مفيش اسم.', voice: 166 },
    { who: 'abqarino', ar: 'إزاي مفيش اسم؟' },
    { who: 'kimo', ar: 'فيه رقم. رقم قعد تلات سنين في درج.' },
    { who: 'abqarino', ar: 'الرقم ده بيوصل لحاجة. كل رقم بيوصل.' },
    { who: 'kimo', ar: 'واللي دفع؟', voice: 167 },
    { who: 'abqarino', ar: 'اللي دفع مش في الورق. اللي دفع في المكان اللي الورق جاي منه.' },
    { who: 'kimo', ar: 'المطبعة.', voice: 168 },
    { who: 'abqarino', ar: 'المطبعة اللي ورا محل الورق. ورفاعي قاعد فيها دلوقتي.' },

    // The back room, as recorded.
    { who: 'scene', ar: 'أوضة ورا محل الورق، نورها أصفر. كيمو واقف ورا الباب المفتوح نص فتحة.' },
    { who: 'rafai', ar: 'الملف مشي من القسم؟', voice: 1 },
    { who: 'bilal', ar: 'قبل نص ساعة.', voice: 1 },
    { who: 'rafai', ar: 'ونص ساعة قعدت فين؟', voice: 2 },
    { who: 'bilal', ar: 'جيت على طول.', voice: 2 },
    { who: 'rafai', ar: 'أنا دفعت في الملف ده تمن مطبعتين.', voice: 3 },
    { who: 'bilal', ar: 'أنا هجيبه.', voice: 3 },
    { who: 'rafai', ar: 'إنت هتجيب ورق من قسم شرطة؟', voice: 4 },
    { who: 'bilal', ar: 'عندي ناس هناك.', voice: 4 },
    { who: 'rafai', ar: 'عندك ناس بتاخد. مفيش حد فيهم بيدي.', voice: 5 },
    { who: 'bilal', ar: 'أقول للحاج؟', voice: 5 },
    { who: 'rafai', ar: 'الحاج بيسأل عن الأرض. أنا اللي هسأل عن الملف.', voice: 6 },
    { who: 'bilal', ar: 'واللي في الملف؟', voice: 6 },
    { who: 'rafai', ar: 'اللي في الملف دفع. إنت شوفت حد دفع وزعل؟', voice: 7 },
    { who: 'rafai', ar: 'اقفله بالفلوس. الدم بيغلي الورق.', voice: 8 },
    { who: 'bilal', ar: 'والكاميرات اللي في المطبعة؟', voice: 7 },
    { who: 'rafai', ar: 'شوف مين شاف الكاميرات. وأنا عايز أعرف قبل القسم يعرف.', voice: 9 },

    // The new choice: what Kimo does with what he just heard.
    {
      who: 'abqarino',
      ar: 'سمعت؟ الكاميرات. رفاعي عايز يعرف مين شافها قبل القسم.',
      via: 'radio',
      id: 'backroom-choice',
      choices: [
        { id: 'walk-in', ar: 'أنا داخل عليهم دلوقتي.', set: { backroom: 'walked' }, goTo: 'walk-in' },
        { id: 'wait-out', ar: 'أستنى لحد ما يمشوا وأنا واقف هنا.', set: { backroom: 'waited' }, goTo: 'wait-out' },
        { id: 'leave', ar: 'أمشي. الورق معايا وده اللي يهم.', set: { backroom: 'left' }, goTo: 'leave' },
      ],
    },

    {
      id: 'walk-in',
      who: 'scene',
      ar: 'كيمو بيدفع الباب بإيده. رفاعي بيبص، وبلال بيسيب الكوباية على الترابيزة.',
    },
    { who: 'abqarino', ar: 'إنت عملت إيه؟', via: 'radio' },
    { who: 'kimo', ar: 'أنا اللي كان في الدرج. وأنا اللي معايا الورق.' },
    { who: 'scene', ar: 'رفاعي مش بيرد. بيسحب الورقة اللي قدامه ويقفلها، وبلال بيقعد.' , next: 'end' },

    {
      id: 'wait-out',
      who: 'scene',
      ar: 'كيمو بيفضل واقف في الضلمة. رفاعي بيقوم، وبيطفي النور، وبيخرج هو وبلال من الباب التاني.',
    },
    { who: 'abqarino', ar: 'مشيوا من ورا. مش عايزين حد يشوفهم خارجين.', via: 'radio' },
    { who: 'kimo', ar: 'عشان كده سايبين الأوضة مفتوحة.' },
    { who: 'abqarino', ar: 'عشان كده سايبين الأوضة مفتوحة.', via: 'radio', next: 'end' },

    {
      id: 'leave',
      who: 'scene',
      ar: 'كيمو بيرجع لورا، خطوة ورا خطوة، لحد ما الأوضة تبقى بعيدة والصوت يبقى صوت حيطة.',
    },
    { who: 'kimo', ar: 'الورق معايا.' },
    { who: 'abqarino', ar: 'الورق معاك. والكاميرات؟', via: 'radio' },
    { who: 'kimo', ar: 'الكاميرات مش هتمشي لوحدها.', next: 'end' },

    { id: 'end', who: 'scene', ar: 'الفجر لسه بعيد، والورق في إيد كيمو بقى تقيل.' },
  ],
};
