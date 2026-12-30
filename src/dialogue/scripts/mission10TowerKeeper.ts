/**
 * Mission 10 — «اللي بيحمي البرج» — the island bridge, the tower gate, the
 * courtyard, the breach.
 *
 * The recorded lines are Kimo's own takes and are kept word for word, in their
 * recorded order: the Counsellor is mostashar L01-L10. Everything else is new
 * text written around them, and the two choices are the new part: what Kimo
 * does with the CDs, and which way he gets to the tower door. What the player
 * picks changes the fight that follows — see `resolveMissionGameplay` in
 * `../missions.ts`.
 */

import type { DialogueScript } from '../types';

export const MISSION_10_DIALOGUE: DialogueScript = {
  id: 'mission-10-tower-keeper',
  missionId: 'tower-keeper',
  title: { ar: 'اللي بيحمي البرج', en: 'The Tower Keeper' },
  place: { ar: 'جزيرة النخيل · الكوبري وبوابة البرج · قبل الفجر', en: 'Palm Island · the bridge and the tower gate · before dawn' },
  vars: { cds: 'none', entry: 'gate' },
  nodes: [
    {
      who: 'scene',
      ar: 'العربية واقفة في نص الكوبري والنور مقطوع. أربع درونات بتلف فوق البوابة، ونور البرج أبيض زي السكينة.',
    },
    { who: 'abqarino', ar: 'أربع درونات. واحدة منهم بتبص على الكوبري.', voice: 132 },
    { who: 'kimo', ar: 'والبوابة؟' },
    { who: 'abqarino', ar: 'ستة حرس، وواحد في الكشك بيشرب شاي.', voice: 133 },
    { who: 'kimo', ar: 'الدرونات دي بتضرب؟' },
    { who: 'abqarino', ar: 'بتبص. الضرب في الكشك.', voice: 134 },
    { who: 'kimo', ar: 'يعني أول ما أدخل، هي شافتني.' },
    { who: 'abqarino', ar: 'أول ما تتحرك على الكوبري، هي شافتك.', voice: 135 },
    { who: 'kimo', ar: 'طب أدخل منين؟' },
    { who: 'abqarino', ar: 'من المية. في سلم ورا البوابة.', voice: 136 },
    { who: 'kimo', ar: 'والحرس؟', voice: 102 },
    { who: 'abqarino', ar: 'الحرس بيتأجر بالوردية، والوردية بتتغير قبل الفجر.', voice: 137 },
    { who: 'kimo', ar: 'يعني إحنا مستنيين؟' },
    { who: 'abqarino', ar: 'مستنيين عشر دقايق. مش أكتر.', voice: 138 },

    // New: who the man at the gate is, before he speaks.
    { who: 'kimo', ar: 'وفيه واحد واقف على البوابة. مش لابس زي الحرس.' },
    { who: 'abqarino', ar: 'ده المستشار. بيقف هنا كل ليلة، ومعاه شنطة ورق.' },
    { who: 'kimo', ar: 'مستشار إيه؟' },
    { who: 'abqarino', ar: 'مستشار بياخد الأسماء. اسمك هيبقى رقم في ورقته.' },
    { who: 'kimo', ar: 'خليه يكتب.' },
    { who: 'scene', ar: 'كيمو بيمشي على الكوبري، والدرونة اللي فوق بتبص عليه وهو بيعدي. المستشار بيقلب في ورقته ومش رافع عينه.' },

    { who: 'mostashar', ar: 'مساء الخير. حضرتك مين؟', voice: 1 },
    { who: 'kimo', ar: 'مش مهم.', voice: 96 },
    { who: 'mostashar', ar: 'بالعكس. أنا بكتب الأسماء.', voice: 2 },
    { who: 'kimo', ar: 'افتح البوابة.', voice: 97 },
    { who: 'mostashar', ar: 'البوابة مش بتاعتي. أنا مستشار.', voice: 3 },
    { who: 'kimo', ar: 'طب إنت واقف هنا ليه؟', voice: 98 },
    { who: 'mostashar', ar: 'عشان أقولك إنها مقفولة.', voice: 4 },
    { who: 'kimo', ar: 'وأنا هفتحها.', voice: 99 },
    {
      who: 'mostashar',
      ar: 'إفتح. بس اللي هيفتح البوابة دي هيتحاسب على كل حاجة وراها. من الحديد لحد آخر دور.',
      voice: 5,
    },
    { who: 'kimo', ar: 'أنا مش جاي أتحاسب.', voice: 100 },
    { who: 'mostashar', ar: 'كله جاي يخبّط. مفيش حد جاي يقرا.', voice: 6 },
    { who: 'mostashar', ar: 'أنا معايا سيديهات.', voice: 7 },
    { who: 'kimo', ar: 'سيديهات إيه؟', voice: 101 },
    {
      who: 'mostashar',
      ar: 'الجزيرة دي كلها. كل عقد، وكل تصريح، وكل حاجة ممكن تتحبس عليها.',
      voice: 8,
    },
    { who: 'kimo', ar: 'والحرس؟', voice: 102 },
    { who: 'mostashar', ar: 'الحرس بيتأجر. الورق هو اللي بيفضل.', voice: 9 },
    { who: 'kimo', ar: 'هبعتلك حد يقراهم.', voice: 103 },
    {
      who: 'mostashar',
      ar: 'ابعت. أنا مش مستعجل.',
      voice: 10,
      id: 'gate-offer',
      choices: [
        {
          id: 'take-cds',
          ar: 'هات السيديهات. أنا هقراهم بنفسي.',
          set: { cds: 'taken' },
          goTo: 'take-cds',
        },
        {
          id: 'leave-cds',
          ar: 'سيبها معاك. أنا جاي آخد اللي في البرج.',
          set: { cds: 'left' },
          goTo: 'leave-cds',
        },
        {
          id: 'ask-who-paid',
          ar: 'مين اللي دفع في الورق ده؟',
          set: { cds: 'asked' },
          goTo: 'ask-who-paid',
        },
      ],
    },

    // Branch: he takes the CDs.
    {
      id: 'take-cds',
      who: 'scene',
      ar: 'المستشار بيفتح الشنطة، وبيطلع علبة سيديهات، وبيمدها بكيس ورقي. إيده مش بترتعش.',
    },
    { who: 'abqarino', ar: 'إنت أخدت إيه؟', via: 'radio' },
    { who: 'kimo', ar: 'ورق.' },
    { who: 'abqarino', ar: 'الورق ده تقيل. سيبه في العربية قبل ما تدخل.', via: 'radio' },
    { who: 'mostashar', ar: 'اللي في العلبة ده مش هيتقري في ليلة.', next: 'gate-pass' },

    // Branch: he leaves them.
    {
      id: 'leave-cds',
      who: 'mostashar',
      ar: 'زي ما تحب. أنا هكون هنا الصبح.',
    },
    { who: 'abqarino', ar: 'سيبتها؟', via: 'radio' },
    { who: 'kimo', ar: 'سيبتها.' },
    { who: 'abqarino', ar: 'الراجل ده مش هيقعد يستنى. لو الورق مشي، الاسم يمشي معاه.', via: 'radio', next: 'gate-pass' },

    // Branch: he asks who paid.
    {
      id: 'ask-who-paid',
      who: 'scene',
      ar: 'المستشار بيبطّل يكتب. بيبص لكيمو من فوق النضارة، وبعدين بيقفل الورقة.',
    },
    { who: 'mostashar', ar: 'مفيش اسم. فيه رقم.', next: 'no-name' },
    { id: 'no-name', who: 'kimo', ar: 'رقم إيه؟' },
    { who: 'abqarino', ar: 'متسألوش تاني. الراجل ده بياخد الأسماء ومبيديش أسماء.', via: 'radio' },
    { who: 'kimo', ar: 'فيه رقم. الرقم ده هيرجعني لحد.' },
    { who: 'abqarino', ar: 'هيرجعك لحد. بس مش النهاردة. اتحرك.', via: 'radio', next: 'gate-pass' },

    // Everybody back on the same road.
    { id: 'gate-pass', who: 'scene', ar: 'البوابة بتفتح لجوّه. الحوش فاضي، والدرونات بترتفع على نفس الخط.' },
    { who: 'abqarino', ar: 'البوابة فتحت. إنت جوّه.', voice: 139 },
    { who: 'kimo', ar: 'والدرونات شافت؟' },
    { who: 'abqarino', ar: 'واحدة لفت عليك. اقف مكانك.', voice: 140 },
    { who: 'kimo', ar: 'واقف.' },
    { who: 'abqarino', ar: 'عدّت. التانية جاية على نفس الخط.', voice: 141 },
    { who: 'kimo', ar: 'يعني لو مشيت معاها؟' },
    { who: 'abqarino', ar: 'بتمشي وراها. أربع درونات على دايرة، وفي نص الدايرة مش شايفين.', voice: 142 },
    { who: 'kimo', ar: 'والحرس؟', voice: 102 },
    { who: 'abqarino', ar: 'ستة. واحد في الكشك، وخمسة على الحيطة.', voice: 143 },
    { who: 'kimo', ar: 'شافوني؟' },
    { who: 'abqarino', ar: 'اللي في الكشك بيشرب. الخمسة باصصين على الباب.', voice: 144 },
    { who: 'kimo', ar: 'يعني أنا في ضهرهم.' },
    { who: 'abqarino', ar: 'إنت في ضهرهم. امشي على الحيطة ومتطلعش على الباب.', voice: 145 },

    // The new choice: how he gets to the door.
    {
      who: 'abqarino',
      ar: 'الباب على بعد تلاتين متر. إحنا مش هنعدي التلاتين متر دول بنفس الطريقة.',
      id: 'entry-choice',
      choices: [
        {
          id: 'entry-water',
          ar: 'أنا داخل من المية. السلم ورا البوابة.',
          set: { entry: 'water' },
          goTo: 'entry-water',
        },
        {
          id: 'entry-gate',
          ar: 'أنا داخل من البوابة على طول. مش مستني.',
          set: { entry: 'gate' },
          goTo: 'entry-gate',
        },
        {
          id: 'entry-wait',
          ar: 'أستنى الوردية تتغير وأدخل معاهم.',
          set: { entry: 'wait' },
          goTo: 'entry-wait',
        },
      ],
    },

    {
      id: 'entry-water',
      who: 'abqarino',
      ar: 'المية هتوصل لصدرك. السلم بيطلع على الحيطة من ورا. تلاتة بس هيبقوا شايفينك.',
    },
    { who: 'kimo', ar: 'هتبل. مش مشكلة.' },
    { who: 'abqarino', ar: 'الورق اللي معاك هيتبل. ده المشكلة.', next: 'breach' },

    {
      id: 'entry-gate',
      who: 'abqarino',
      ar: 'الستة كلهم هيشوفوك. مش عايز أقولك إيه اللي هيحصل بعدها.',
    },
    { who: 'kimo', ar: 'عايز أخلص.' },
    { who: 'abqarino', ar: 'تبقى داخل على ستة. أربع دقايق وبعدها الدرونات بتلف عليك.', next: 'breach' },

    {
      id: 'entry-wait',
      who: 'abqarino',
      ar: 'الوردية بتتغير بعد عشر دقايق. واحد بيمشي وواحد بييجي، والباقي بيسيبوا الحيطة.',
    },
    { who: 'kimo', ar: 'يبقى أربعة.' },
    { who: 'abqarino', ar: 'أربعة. ومفيش وقت. اللي جاي مش هيستنى حد.', next: 'breach' },

    // The breach, as recorded.
    { id: 'breach', who: 'abqarino', ar: 'الكشك ده مش هيضرب. هو بس اللي بيقول إنه شافك.', voice: 146 },
    { who: 'kimo', ar: 'يعني أسيبه.' },
    { who: 'abqarino', ar: 'سيبه، بس متعديش قصاده. عدّي من وراه.', voice: 147 },
    { who: 'kimo', ar: 'والتلاتة؟' },
    { who: 'abqarino', ar: 'دول اللي بيمنعوك. واحد فيهم بيفتح باب البرج من جوّه.', voice: 148 },
    { who: 'kimo', ar: 'هو الأول.' },
    {
      who: 'abqarino',
      ar: 'هو الأول. والتاني بيتكلم في الراديو. أول ما يتكلم، الخمسة كلهم بيسمعوا.',
      voice: 149,
    },
    { who: 'kimo', ar: 'واللي بيفتح الباب؟' },
    { who: 'abqarino', ar: 'بيفتحه من جوّه. لو ضربت، الباب هيفضل مقفول.', voice: 150 },
    { who: 'kimo', ar: 'يبقى أدخل معاه.' },
    { who: 'abqarino', ar: 'تدخل معاه، وأنا هقفل الدرونات.', voice: 151 },
    { who: 'kimo', ar: 'بتقفلها إزاي؟' },
    { who: 'abqarino', ar: 'كلهم على نفس الشبكة. الكشك هو اللي بيوجّهها.', voice: 152 },
    { who: 'kimo', ar: 'أروح للكشك.' },
    { who: 'abqarino', ar: 'الكشك بيشوف كل حاجة. لو دخلته، هيشوفك.', voice: 153 },
    { who: 'kimo', ar: 'طب؟' },
    { who: 'abqarino', ar: 'أنا هدخل على الجهاز من بره. إنت خليك على الباب.', voice: 154 },
    { who: 'kimo', ar: 'والوقت؟' },
    { who: 'abqarino', ar: 'أربع دقايق.', voice: 155 },
    { who: 'kimo', ar: 'الباب فتح.' },
    { who: 'abqarino', ar: 'الدرونات وقفت. اطلع قبل ما حد يلاحظ.', voice: 156 },
    { who: 'scene', ar: 'باب البرج مفتوح، والنور جاي من جوّه. كيمو بيدخل، والباب بيقفل وراه.' },
  ],
};
