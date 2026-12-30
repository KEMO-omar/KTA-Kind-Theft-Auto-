/**
 * Mission 12 — «النبضة التانية» — the City Hospital before dawn.
 *
 * The mission is written twice in the game, once on Kimo's route and once on
 * Abqarino's, and both share the hospital room. This script keeps that: the
 * reception is Kimo's route, the gate is Abqarino's, the room is one block that
 * both play, and the way out forks again. Which route plays is the character
 * the run started as, which the engine passes in as `player`.
 *
 * Aseela's twelve recorded takes are kept in order (aseela L01-L12). Her lines
 * are the ones the room is built around, so they are never moved.
 */

import type { DialogueScript } from '../types';

export const MISSION_12_DIALOGUE: DialogueScript = {
  id: 'mission-12-second-pulse',
  missionId: 'second-pulse',
  title: { ar: 'النبضة التانية', en: 'The Second Pulse' },
  place: { ar: 'مستشفى المدينة · أوضة 12 · قبل الفجر', en: 'City Hospital · room 12 · before dawn' },
  vars: { stay: 'none' },
  nodes: [
    { who: 'scene', ar: 'المستشفى هادي. الرسبشن فاضي، والدور اللي فوق نوره مخفّف.' },

    // --- Kimo's route: the reception. ---
    { who: 'abqarino', ar: 'الدور التالت. أوضة 12.', when: { flag: 'player', not: 'abqarino' }, voice: 173 },
    { who: 'kimo', ar: 'هي في العناية.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'نقلوها امبارح.', when: { flag: 'player', not: 'abqarino' }, voice: 174 },
    { who: 'kimo', ar: 'ومحدش قالي.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'إنت كنت مشغول.', when: { flag: 'player', not: 'abqarino' }, voice: 175 },
    { who: 'kimo', ar: 'أنا جاي أودعها.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'الوقت مش معانا. العربية تحت.', when: { flag: 'player', not: 'abqarino' }, voice: 176 },
    { who: 'kimo', ar: 'أنا داخل.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'أنا معاك لحد الباب.', when: { flag: 'player', not: 'abqarino' }, voice: 177 },
    { who: 'kimo', ar: 'لو الأوضة فاضية؟', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'الأوضة مش فاضية.', when: { flag: 'player', not: 'abqarino' }, voice: 178 },
    { who: 'kimo', ar: 'عرفت منين؟', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'اطلع. الوقت بيعدي.', when: { flag: 'player', not: 'abqarino' }, voice: 179 },

    // --- Abqarino's route: the gate, Kimo on the phone. ---
    {
      who: 'scene',
      ar: 'عبقرينو واقف عند بوابة المستشفى، والموبايل على ودنه. عربية كيمو لسه جاية في آخر الشارع.',
      when: { flag: 'player', is: 'abqarino' },
    },
    { who: 'kimo', ar: 'أنا عند البوابة.', via: 'phone', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'اتأخرت.', when: { flag: 'player', is: 'abqarino' }, voice: 180 },
    {
      who: 'kimo',
      ar: 'الطريق كان مقفول من ناحية الكوبري.',
      via: 'phone',
      when: { flag: 'player', is: 'abqarino' },
    },
    { who: 'abqarino', ar: 'وأنا قاعد هنا من ساعة.', when: { flag: 'player', is: 'abqarino' }, voice: 181 },
    { who: 'kimo', ar: 'أنا داخل أشوفها.', via: 'phone', when: { flag: 'player', is: 'abqarino' } },
    {
      who: 'abqarino',
      ar: 'مش هتقدر. الوقت اللي فاضل مش كفاية.',
      when: { flag: 'player', is: 'abqarino' },
      voice: 182,
    },
    { who: 'kimo', ar: 'يبقى أمشي دلوقتي.', via: 'phone', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'الدور التالت. أنا طالع معاك.', when: { flag: 'player', is: 'abqarino' }, voice: 183 },
    { who: 'kimo', ar: 'إنت مالك واقف هنا من ساعة؟', via: 'phone', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'مستني.', when: { flag: 'player', is: 'abqarino' }, voice: 184 },
    { who: 'kimo', ar: 'مستني إيه؟', via: 'phone', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'مستني أوصلك. اطلع.', when: { flag: 'player', is: 'abqarino' }, voice: 185 },

    // --- The room, shared by both routes. ---
    { who: 'scene', ar: 'أوضة 12، نور خفيف. أصيلة في السرير وعينها مفتوحة، والمونيتور بيعمل صوته على مهله.' },
    { who: 'kimo', ar: 'أصيلة.', voice: 115 },
    { who: 'aseela', ar: 'صوتك عالي.', voice: 1 },
    { who: 'kimo', ar: 'أنا كنت جاي أودعك.', voice: 116 },
    { who: 'aseela', ar: 'تودعني؟', voice: 2 },
    { who: 'kimo', ar: 'قالوا إنك...', voice: 117 },
    { who: 'aseela', ar: 'قالوا إيه؟', voice: 3 },
    { who: 'kimo', ar: 'مش مهم.', voice: 118 },
    { who: 'aseela', ar: 'وإنت بتبص على المونيتور كده ليه؟', voice: 4 },
    { who: 'abqarino', ar: 'أنا؟', voice: 186 },
    { who: 'aseela', ar: 'إنت. من أول ما دخلت.', voice: 5 },
    { who: 'abqarino', ar: 'أنا مبصيتش.', voice: 187 },
    { who: 'aseela', ar: 'بصيت، وأنا شفته.', voice: 6 },
    { who: 'kimo', ar: 'هو كان عارف.', voice: 119 },
    { who: 'aseela', ar: 'عارف إيه؟', voice: 7 },
    { who: 'kimo', ar: 'إنك عايشة.', voice: 120 },
    { who: 'aseela', ar: 'وعرفت من إمتى؟', voice: 8 },
    { who: 'abqarino', ar: 'من أول ليلة.', voice: 188 },
    { who: 'aseela', ar: 'وقلتله؟', voice: 9 },
    { who: 'abqarino', ar: 'لأ.', voice: 189 },
    { who: 'aseela', ar: 'ليه؟', voice: 10 },
    { who: 'abqarino', ar: 'لأنه كان هيتورّ.', voice: 190 },
    { who: 'kimo', ar: 'وأنا كنت هتورّ؟', voice: 121 },
    { who: 'aseela', ar: 'إنت كنت هتورّ.', voice: 11 },
    { who: 'aseela', ar: 'وأنا كنت هقوم لوحدي.', voice: 12 },
    { who: 'scene', ar: 'أصيلة بتقفل عينيها. المونيتور بيفضل بيعمل نفس الصوت.' },

    // The new choice: what Kimo does with the quiet.
    {
      who: 'abqarino',
      ar: 'الوقت اللي فاضل مش كفاية. قول اللي عندك دلوقتي أو امشي.',
      id: 'stay-choice',
      choices: [
        { id: 'sit', ar: 'أقعد جنبها لحد ما الدنيا تفتح.', set: { stay: 'sat' }, goTo: 'sit' },
        { id: 'ask', ar: 'أسأله ليه سكت.', set: { stay: 'asked' }, goTo: 'ask' },
        { id: 'go', ar: 'أطلع بره. مفيش حاجة هتتغير لو قعدت.', set: { stay: 'left' }, goTo: 'go' },
      ],
    },

    {
      id: 'sit',
      who: 'scene',
      ar: 'كيمو بيسحب الكرسي وبيقعد. بيحط إيده على الغطا، وبيسيبها هناك.',
    },
    { who: 'abqarino', ar: 'أنا هكون بره.' },
    { who: 'kimo', ar: 'عارف.', next: 'exit' },

    {
      id: 'ask',
      who: 'kimo',
      ar: 'إنت عارف من أول ليلة. وسبتني أودعها.',
    },
    { who: 'abqarino', ar: 'سبتك تودعها عشان توصل.' },
    { who: 'kimo', ar: 'وصلت.' },
    { who: 'abqarino', ar: 'وصلت.', next: 'exit', voice: 203 },

    {
      id: 'go',
      who: 'scene',
      ar: 'كيمو بيقف، وبيفتح الباب بالراحة، وبيخرج من غير ما يبص وراه.',
    },
    { who: 'abqarino', ar: 'هي مش هتصحى تاني النهاردة.' },
    { who: 'kimo', ar: 'أنا عارف.', next: 'exit' },

    // --- The way out: Kimo's route. ---
    { id: 'exit', who: 'scene', ar: 'السلم، والرسبشن، والباب اللي بره.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'kimo', ar: 'إنت عارف من أول ليلة.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'عارف.', when: { flag: 'player', not: 'abqarino' }, voice: 191 },
    { who: 'kimo', ar: 'وإنت ساكت.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'ساكت.', when: { flag: 'player', not: 'abqarino' }, voice: 192 },
    { who: 'kimo', ar: 'ليه؟', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'عشان متتهورش.', when: { flag: 'player', not: 'abqarino' }, voice: 193 },
    { who: 'kimo', ar: 'وأنا كنت هتهور.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'كنت هتودعها.', when: { flag: 'player', not: 'abqarino' }, voice: 194 },
    { who: 'kimo', ar: 'أنا كنت جاي أودعها.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'وأنا كنت جاي أوصلك قبل ما توصل.', when: { flag: 'player', not: 'abqarino' }, voice: 195 },
    { who: 'kimo', ar: 'هات المفتاح.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'إنت هتسوق؟', when: { flag: 'player', not: 'abqarino' }, voice: 196 },
    { who: 'kimo', ar: 'أنا هتسوق.', when: { flag: 'player', not: 'abqarino' } },
    { who: 'abqarino', ar: 'الوقت مش معانا.', when: { flag: 'player', not: 'abqarino' }, voice: 197 },
    { who: 'kimo', ar: 'أنا عارف.', when: { flag: 'player', not: 'abqarino' } },
    {
      who: 'scene',
      ar: 'كيمو بيفتح باب العربية وعبقرينو بيركب جنبه. الشارع فاضي لحد الكورنيش.',
      when: { flag: 'player', not: 'abqarino' },
    },
    { who: 'kimo', ar: 'أنا كنت هخسرها مرتين.', when: { flag: 'player', not: 'abqarino' }, voice: 122 },

    // --- The way out: Abqarino's route. ---
    { who: 'scene', ar: 'الشارع اللي قدام المستشفى، والعربية واقفة على الرصيف.', when: { flag: 'player', is: 'abqarino' } },
    { who: 'kimo', ar: 'بتدور؟', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'لأ.', when: { flag: 'player', is: 'abqarino' }, voice: 198 },
    { who: 'kimo', ar: 'والوقت؟', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'خلص.', when: { flag: 'player', is: 'abqarino' }, voice: 199 },
    { who: 'kimo', ar: 'إحداشر مهمة.', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'إحداشر.', when: { flag: 'player', is: 'abqarino' }, voice: 200 },
    { who: 'kimo', ar: 'وإنت ساكت.', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'ساكت.', when: { flag: 'player', is: 'abqarino' }, voice: 201 },
    { who: 'kimo', ar: 'عشاني؟', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'عشان توصل.', when: { flag: 'player', is: 'abqarino' }, voice: 202 },
    { who: 'kimo', ar: 'وأنا وصلت.', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'وصلت.', when: { flag: 'player', is: 'abqarino' }, voice: 203 },
    { who: 'kimo', ar: 'محتاج حاجة؟', when: { flag: 'player', is: 'abqarino' } },
    { who: 'abqarino', ar: 'محتاج نص دقيقة.', when: { flag: 'player', is: 'abqarino' }, voice: 204 },
    { who: 'kimo', ar: 'عندك نص دقيقة.', when: { flag: 'player', is: 'abqarino' } },
    {
      who: 'scene',
      ar: 'عبقرينو بيفتح الكبوت ويقعد يبص في الموتور. كيمو واقف جنبه مش بيتكلم.',
      when: { flag: 'player', is: 'abqarino' },
    },
    { who: 'abqarino', ar: 'اركب.', when: { flag: 'player', is: 'abqarino' }, voice: 205 },
    { who: 'abqarino', ar: 'وأنا كنت هخسرك إنت كمان.', when: { flag: 'player', is: 'abqarino' }, voice: 206 },
  ],
};
