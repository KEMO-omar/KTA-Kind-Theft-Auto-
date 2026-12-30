/**
 * Mission 11 — «الحاج عبد الغفور البرعي» — the tower lobby, the service lift, the top floor,
 * and the helicopter outside the window.
 *
 * Recorded takes kept as cut: the Counsellor is mostashar L11-L26, Abdel Ghaffar is
 * selim L01-L11. The two choices are how Kimo goes up (lift or stairs, which
 * sets the clock on the roof), and who he means to hand the file to.
 */

import type { DialogueScript } from '../types';

export const MISSION_11_DIALOGUE: DialogueScript = {
  id: 'mission-11-haj-selim',
  missionId: 'haj-selim',
  title: { ar: 'الحاج عبد الغفور البرعي', en: 'Haj Abdel Ghaffar El-Barai' },
  place: { ar: 'برج النخيل · المدخل والمصعد وآخر دور · قبل الفجر', en: 'Palm Tower · the lobby, the lift, the top floor · before dawn' },
  vars: { way: 'lift', file: 'court' },
  nodes: [
    {
      who: 'scene',
      ar: 'مدخل البرج من جوّه. تلات لمبات حمرا على السلم، وصوت الهليكوبتر جاي من فوق.',
    },
    { who: 'abqarino', ar: 'خمس دقايق.', voice: 157 },
    { who: 'kimo', ar: 'وآخر دور؟' },
    { who: 'abqarino', ar: 'سبعتاشر دور، والسلم مقفول من تحت.', voice: 158 },
    { who: 'kimo', ar: 'يعني مفيش سلم.' },
    { who: 'abqarino', ar: 'فيه مصعد خدمة بيفتح على الستاشر.', voice: 159 },
    { who: 'kimo', ar: 'والدور اللي بعده؟' },
    { who: 'abqarino', ar: 'سلم واحد، عليه راجل واحد.', voice: 160 },
    { who: 'kimo', ar: 'والمستشار؟' },
    { who: 'abqarino', ar: 'فوق معاه. بقاله ساعة.', voice: 161 },
    { who: 'kimo', ar: 'والهليكوبتر؟' },
    { who: 'abqarino', ar: 'بتلف. لسه مش نازلة.', voice: 162 },
    { who: 'kimo', ar: 'خمس دقايق.' },
    { who: 'abqarino', ar: 'أربع، من أول ما المصعد يفتح.', voice: 163 },

    // New: the way up is the player's call.
    {
      who: 'abqarino',
      ar: 'قدامك حاجتين. المصعد بيطلع على الستاشر وبياخد دقيقتين، والسلم بيتسلق سبعتاشر وبياخد عمرك.',
      id: 'way-choice',
      choices: [
        { id: 'lift', ar: 'المصعد. أنا مش طالع سلم.', set: { way: 'lift' }, goTo: 'lift' },
        { id: 'stairs', ar: 'السلم. المصعد بيسيب باب وراه.', set: { way: 'stairs' }, goTo: 'stairs' },
      ],
    },

    {
      id: 'lift',
      who: 'abqarino',
      ar: 'المصعد بيوقف على الستاشر ويقفل وراه. لو الراجل اللي فوق سمع الصوت، هيبقى مستنيك.',
    },
    { who: 'kimo', ar: 'هو مستنيني على أي حال.', next: 'elevator' },

    {
      id: 'stairs',
      who: 'abqarino',
      ar: 'سبعتاشر دور في الضلمة. هتوصل وانت مش قادر تشيل الورق.',
    },
    { who: 'kimo', ar: 'هوصل. وهدخل من غير صوت.', next: 'elevator' },

    // The lift, as recorded.
    { id: 'elevator', who: 'abqarino', ar: 'الستاشر. الباب اللي قصادك سلم، وبعده دور واحد.', voice: 164 },
    { who: 'kimo', ar: 'والراجل؟' },
    { who: 'abqarino', ar: 'على البسطة، والراديو بتاعه على الدرجة اللي تحته.', voice: 165 },
    { who: 'kimo', ar: 'يعني مش سامع.' },
    { who: 'abqarino', ar: 'بيسمع. بس بيسمع الراديو.', voice: 166 },
    { who: 'kimo', ar: 'بيستنى إيه؟' },
    { who: 'abqarino', ar: 'بيستنى المصعد. لو ناديته، هيجي.', voice: 167 },
    { who: 'kimo', ar: 'وأنا واقف في المصعد.' },
    { who: 'abqarino', ar: 'إنت واقف في نص المصعد، والنور مش بيوصلك.', voice: 168 },
    { who: 'kimo', ar: 'والوقت؟' },
    { who: 'abqarino', ar: 'تلات دقايق.', voice: 169 },
    { who: 'kimo', ar: 'طالع.' },
    { who: 'abqarino', ar: 'سيب باب المصعد مفتوح.', voice: 170 },
    { who: 'kimo', ar: 'ليه؟' },
    { who: 'abqarino', ar: 'عشان لو حد بص، يشوف مصعد فاضي ومش يشوف سلم.', voice: 171 },
    { who: 'kimo', ar: 'ولو اتقفل؟' },
    {
      who: 'abqarino',
      ar: 'الباب اللي فوق بيتقفل من جوّه. لو اتقفل، أنا مش هعرف أفتحه من هنا.',
      voice: 172,
    },

    // The top floor, as recorded.
    { who: 'scene', ar: 'آخر دور. الشباك الزجاجي مفتوح على بره، والهليكوبتر بترف في النور.' },
    { who: 'mostashar', ar: 'وصلت قبل الخمس دقايق.', voice: 11 },
    { who: 'kimo', ar: 'عندي الملف.', voice: 104 },
    { who: 'mostashar', ar: 'شوفته.', voice: 12 },
    { who: 'kimo', ar: 'وعندي التسجيل.', voice: 105 },
    { who: 'mostashar', ar: 'شوفته.', voice: 13 },
    { who: 'kimo', ar: 'يبقى إنت عارف.', voice: 106 },
    { who: 'mostashar', ar: 'الاسم مكتوب. إنت عايز حد يصدقه.', voice: 14 },
    { who: 'kimo', ar: 'أنا مش جاي أسمع كلام.', voice: 107 },
    { who: 'mostashar', ar: 'الحاج مش بيتكلم كتير.', voice: 15 },
    { who: 'kimo', ar: 'وأنا مش جاي أتكلم.', voice: 108 },
    { who: 'mostashar', ar: 'عشان كده إحنا بنتكلم.', voice: 16 },
    { who: 'mostashar', ar: 'أنا معايا سيديهات.', voice: 17 },
    { who: 'kimo', ar: 'إنت كل مرة.', voice: 109 },
    { who: 'mostashar', ar: 'كل مرة. لأن كل مرة بتفرق.', voice: 18 },
    { who: 'kimo', ar: 'الهليكوبتر مستنياك.', voice: 110 },
    { who: 'mostashar', ar: 'خد وقتك. إحنا معانا وقت. إنت اللي معندكش.', voice: 19 },
    { who: 'scene', ar: 'الحاج عبد الغفور البرعي بيقف من الكرسي. مش بيسلم، ومش بيبص على المستشار.' },
    { who: 'selim', ar: 'إنت كيمو.', voice: 1 },
    { who: 'kimo', ar: 'عارف اسمي؟', voice: 111 },
    { who: 'selim', ar: 'أنا عارف كل اللي في الملف.', voice: 2 },
    {
      who: 'selim',
      ar: 'البرج ده بني في تلات سنين. الأرض اللي تحته، أنا استنيت عليها عشرين.',
      voice: 3,
    },
    { who: 'kimo', ar: 'والكافيه كان واقف عليها.', voice: 112 },
    { who: 'selim', ar: 'وأنا استنيت. ده الفرق بينا.', voice: 4 },
    { who: 'kimo', ar: 'معايا اللي في الملف.', voice: 113 },
    { who: 'selim', ar: 'وريه لمين؟', voice: 5 },
    { who: 'kimo', ar: 'للمحكمة.', voice: 114 },
    { who: 'selim', ar: 'المحكمة بتفتح الصبح. أنا هكون هناك قبلها.', voice: 6 },
    { who: 'selim', ar: 'خد الورق معاك. أنا مش محتاج أشيله.', voice: 7 },

    // The new choice: who the file is for.
    {
      who: 'abqarino',
      ar: 'الراجل مش هياخد الورق. لو هيمشي، الورق لازم يبقى له عنوان.',
      id: 'file-choice',
      choices: [
        { id: 'court', ar: 'المحكمة الصبح. زي ما قلت.', set: { file: 'court' }, goTo: 'file-court' },
        { id: 'press', ar: 'الناس. المحكمة بتاخد سنين، والناس بتاخد يوم.', set: { file: 'press' }, goTo: 'file-press' },
        { id: 'keep', ar: 'مش هديه لحد. أنا هفضل شايله.', set: { file: 'kept' }, goTo: 'file-keep' },
      ],
    },

    {
      id: 'file-court',
      who: 'abqarino',
      ar: 'المحكمة. الصبح. وأنا هجيب محامي ميعرفش حد في الجزيرة.',
    },
    { who: 'kimo', ar: 'والمستشار؟' },
    { who: 'abqarino', ar: 'المستشار هيكون قاعد في الصف الأول.', next: 'after-heli' },

    {
      id: 'file-press',
      who: 'abqarino',
      ar: 'الناس معناها إن الاسم بيطلع قبل ما حد يلمه. الورق بيبقى في إيد كل واحد.',
    },
    { who: 'kimo', ar: 'والمستشار؟' },
    { who: 'abqarino', ar: 'المستشار مش بيمسك جريدة. بس هو بيقرا اللي مكتوب عنه.', next: 'after-heli' },

    {
      id: 'file-keep',
      who: 'abqarino',
      ar: 'شايله فين؟ في العربية؟ في البيت؟',
    },
    { who: 'kimo', ar: 'مش عارف.' },
    { who: 'abqarino', ar: 'الورق اللي مش عارف مكانه بيضيع.', next: 'after-heli' },

    // The helicopter, as recorded.
    { id: 'after-heli', who: 'mostashar', ar: 'الهليكوبتر بتنزل. وقتها مش وقتنا.', voice: 20 },
    { who: 'kimo', ar: 'ووقتي؟' },
    { who: 'mostashar', ar: 'إنت جبت ورق. الورق بيفضل، وإحنا بنمشي.', voice: 21 },
    { who: 'kimo', ar: 'إنت مش ماشي.' },
    { who: 'mostashar', ar: 'أنا محامي. المحامي مبيجريش.', voice: 22 },
    { who: 'selim', ar: 'أنا ماشي.', voice: 8 },
    { who: 'kimo', ar: 'ومعايا الورق.' },
    { who: 'selim', ar: 'عارف. الورق مش هو اللي بيمشي.', voice: 9 },
    { who: 'kimo', ar: 'الورق هو اللي بيفضل.' },
    { who: 'selim', ar: 'أيوه.', voice: 10 },
    {
      who: 'mostashar',
      ar: 'الاسم محتاج تلات ورقات. الاسم مش بيقف على ورقتين.',
      voice: 23,
    },
    { who: 'kimo', ar: 'اللي يكفي.' },
    { who: 'mostashar', ar: 'اللي يكفي مش رقم. الرقم تلاتة.', voice: 24 },
    { who: 'selim', ar: 'إنت جاي؟', voice: 11 },
    { who: 'mostashar', ar: 'لأ. أنا هقعد.', voice: 25 },
    { who: 'scene', ar: 'الحاج عبد الغفور البرعي بيمشي ناحية الهليكوبتر. المستشار واقف مكانه، وبيفتح الشنطة.' },
    { who: 'mostashar', ar: 'تصبح على خير.', voice: 26 },
    { who: 'scene', ar: 'الهليكوبتر بترتفع، ونورها بيلف على الأوضة مرة واحدة. المستشار واقف عند الشباك.' },
  ],
};
