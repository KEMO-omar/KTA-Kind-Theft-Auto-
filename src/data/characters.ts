import { CharacterProfile } from '../types/game';
import introCityPhoneImg from '../assets/images/kta_intro_city_phone.jpg';
import introCityDeskImg from '../assets/images/kta_intro_city_desk.jpg';
import kimoPortraitImg from '../assets/images/kta_char_kimo_1795031533338.jpg';
import aseelaPortraitImg from '../assets/images/kta_char_nour_1795031534468.jpg';
import abqarinoPortraitImg from '../assets/images/kta_char_abqarino_1795035899450.jpg';
import tarekPortraitImg from '../assets/images/kta_char_tarek_1795031534961.jpg';

/**
 * Interim start-screen art.
 *
 * The screen used to be backed by painted poster art. Until the art pass replaces it, it is
 * backed by a real render of the game city, captured from the opening film's own camera: play
 * the film, seek past the bridge shot, hide the single cinematic overlay node (the canvas keeps
 * rendering underneath it) and grab the frame at the aspect this screen is laid out at. Two
 * captures, one per breakpoint, so neither has to crop or upscale the other's frame.
 */
export const INTRO_BACKDROP_URL = introCityPhoneImg;        // 844x390  (2.16:1, phone)
export const INTRO_BACKDROP_DESKTOP_URL = introCityDeskImg; // 1280x800 (1.60:1, desktop)

export const CHARACTERS: CharacterProfile[] = [
  {
    id: 'kimo',
    name: { en: 'Kimo', ar: 'كيمو' },
    title: { en: 'Street Driver', ar: 'وحش الدريكسيون' },
    bio: {
      en: 'Born behind the wheel on the coastal boulevard. Turns every tight corner into a highlight reel.',
      ar: 'متربي ورا الدريكسيون على الكورنيش. بيحول كل ملف ضيق لعرض عالمي وجدعنته سابقة في كل حتة.',
    },
    perk: {
      en: '+18% Sprint & Vehicle Top Speed',
      ar: '+18% سرعة جري وأقصى سرعة للعربيات',
    },
    portraitUrl: kimoPortraitImg,
    accentHex: '#F59E0B',
    outfitColors: {
      jacket: 0xd95f18,
      shirt: 0x18181b,
      pants: 0x334155,
      skin: 0xd49a6a,
      hair: 0x1a1512,
      sunglasses: true,
    },
    stats: {
      speedMultiplier: 1.18,
      handlingMultiplier: 1.05,
      maxHealth: 100,
      cashBonus: 1.0,
      damageMultiplier: 1.0,
    },
    displayStats: {
      speed: 94,
      style: 88,
      toughness: 78,
    },
  },
  {
    id: 'aseela',
    selectable: false,
    name: { en: 'Aseela', ar: 'أصيلة' },
    title: { en: 'Queen of the Corniche', ar: 'برنسيسة الكورنيش' },
    bio: {
      en: 'Fearless driver and owner of the Corniche Café. Knows every alley, ramp, and rival move in the city.',
      ar: 'بنت بلد جدعة وصاحبة كافيه الكورنيش. حافظة كل شارع وزقاق ورامب في المدينة وقلبها ميت.',
    },
    perk: {
      en: '+25% Drift Grip & +15% Mission Cash',
      ar: '+25% ثبات في الدرفت و +15% فلوس مهام',
    },
    portraitUrl: aseelaPortraitImg,
    accentHex: '#EC4899',
    outfitColors: {
      jacket: 0x0d9488,
      shirt: 0x111827,
      pants: 0x1e293b,
      skin: 0xc68652,
      hair: 0x111827,
      sunglasses: false,
    },
    stats: {
      speedMultiplier: 1.08,
      handlingMultiplier: 1.25,
      maxHealth: 105,
      cashBonus: 1.15,
      damageMultiplier: 1.05,
    },
    displayStats: {
      speed: 88,
      style: 97,
      toughness: 80,
    },
  },
  {
    id: 'abqarino',
    name: { en: 'Abqarino', ar: 'عبقرينو' },
    title: { en: 'Tech Genius & Co-op Partner', ar: 'عبقرينو الهاكر وصاحبك' },
    bio: {
      en: 'Your loyal best friend and tech mastermind. Hacks traffic, drops custom firepower, and always watches your back.',
      ar: 'صاحبك الأنتيم وعبقري التكنولوجيا في الشارع. بيهكر الإشارات، يزود قوة سلاحك، وعمره ما يسيبك في زنقة.',
    },
    perk: {
      en: '+30% Weapon Power & +20% Cash Bonus',
      ar: '+30% قوة الأسلحة و +20% مكافأة فلوس',
    },
    portraitUrl: abqarinoPortraitImg,
    accentHex: '#14B8A6',
    outfitColors: {
      jacket: 0x0f766e,
      shirt: 0xf59e0b,
      pants: 0x1e293b,
      skin: 0xd49a6a,
      hair: 0x111827,
      sunglasses: true,
    },
    stats: {
      speedMultiplier: 1.1,
      handlingMultiplier: 1.15,
      maxHealth: 115,
      cashBonus: 1.2,
      damageMultiplier: 1.3,
    },
    displayStats: {
      speed: 87,
      style: 95,
      toughness: 86,
    },
  },
  {
    id: 'tarek',
    selectable: false,
    name: { en: 'Tarek', ar: 'طارق العمدة' },
    title: { en: 'City Fixer', ar: 'المعلم والعمده' },
    bio: {
      en: 'Calm under pressure with pockets full of favors. When things get loud, Tarek handles business.',
      ar: 'كبير الحارة ورايق وقت الأزمات وكله واجب وجدعنة. لما الدنيا تسخن، العمدة بيخلصها في ثانية.',
    },
    perk: {
      en: '+40 Max Health & +25% Mission Cash',
      ar: '+40 صحة زيادة و +25% أرباح المهمات',
    },
    portraitUrl: tarekPortraitImg,
    accentHex: '#3B82F6',
    outfitColors: {
      jacket: 0x1e3a5f,
      shirt: 0xf8fafc,
      pants: 0x0f172a,
      skin: 0xd9a273,
      hair: 0x1c1917,
      sunglasses: false,
    },
    stats: {
      speedMultiplier: 1.0,
      handlingMultiplier: 1.0,
      maxHealth: 140,
      cashBonus: 1.25,
      damageMultiplier: 1.15,
    },
    displayStats: {
      speed: 78,
      style: 90,
      toughness: 98,
    },
  },
  {
    id: 'tamer',
    selectable: false,
    name: { en: 'Tamer El-Gayyar', ar: 'تامر الجيار' },
    title: { en: 'The Quiet Weight', ar: 'اللي بيحل بهدوء' },
    bio: {
      en: 'Broad, bald and slow to speak. He does not need to raise his voice; people work out what he wants and get it done.',
      ar: 'عريض وأصلع وقليل الكلام. عمره ما رفع صوته؛ الناس بتفهم هو عايز إيه وبتخلصه.',
    },
    perk: { en: 'Holds the line under pressure', ar: 'بيثبت في الزنقة' },
    accentHex: '#94A3B8',
    outfitColors: {
      jacket: 0x232833,
      shirt: 0xcfccc2,
      pants: 0x2b3138,
      skin: 0xbe8757,
      hair: 0xbe8757,
      sunglasses: false,
    },
    stats: { speedMultiplier: 0.96, handlingMultiplier: 1.0, maxHealth: 135, cashBonus: 1.1, damageMultiplier: 1.15 },
    displayStats: { speed: 72, style: 84, toughness: 95 },
  },
  {
    id: 'refai',
    selectable: false,
    name: { en: "Master Refa'i El-Desouki", ar: 'المعلم رفاعي الدسوقي' },
    title: { en: 'The Old Master', ar: 'المعلم الكبير' },
    bio: {
      en: 'An old-school master of the quarter. Heavy, deliberate and not impressed by anybody.',
      ar: 'معلم من معالم الحتة القديمة. تقيل في مشيته وكلامه وعمره ما اتبهرج من حد.',
    },
    perk: { en: 'Knows where everything is', ar: 'عنده خبر بكل حتة' },
    accentHex: '#A16207',
    outfitColors: {
      jacket: 0x34373c,
      shirt: 0xe4e1d8,
      pants: 0x141414,
      skin: 0xb88153,
      hair: 0x8f8d88,
      sunglasses: false,
    },
    stats: { speedMultiplier: 0.92, handlingMultiplier: 1.0, maxHealth: 140, cashBonus: 1.15, damageMultiplier: 1.1 },
    displayStats: { speed: 66, style: 88, toughness: 97 },
  },
  {
    id: 'mostashar',
    selectable: false,
    name: { en: 'His Excellency the Counsellor', ar: 'سيادة المستشار' },
    title: { en: 'Man of the Paperwork', ar: 'راجل الورق' },
    bio: {
      en: 'White hair, clean suit, a briefcase of compact discs. Whatever the question is, he has a disc for it.',
      ar: 'شعر أبيض وبدلة مكوية وشنطة فيها سيديهات. أي سؤال، عنده سيدي ليه.',
    },
    perk: { en: '“I have the discs.”', ar: '«أنا معايا سيديهات»' },
    accentHex: '#B45309',
    outfitColors: {
      jacket: 0x2b2e34,
      shirt: 0xe8e6df,
      pants: 0x15171b,
      skin: 0xc08f66,
      hair: 0xdedcd4,
      sunglasses: false,
    },
    stats: { speedMultiplier: 0.9, handlingMultiplier: 1.0, maxHealth: 110, cashBonus: 1.3, damageMultiplier: 1.0 },
    displayStats: { speed: 62, style: 92, toughness: 78 },
  },
  {
    id: 'selim',
    selectable: false,
    name: { en: 'Abdel Ghaffar El-Barai', ar: 'عبد الغفور البرعي' },
    title: { en: 'Haj Abdel Ghaffar El-Barai', ar: 'الحاج عبد الغفور البرعي' },
    bio: {
      en: 'Forties, tidy, and always dressed for a meeting. The kind of man who owns the building you are standing in.',
      ar: 'في الأربعينات، متأنق على طول ومجهز نفسه لجلسة. من النوع اللي البناية اللي انت واقف فيها بتاعته.',
    },
    perk: { en: 'Everything is on paper, and the paper is his', ar: 'كل حاجة على ورق، والورق بتاعه' },
    accentHex: '#334155',
    outfitColors: {
      jacket: 0x1d2026,
      shirt: 0x202329,
      pants: 0x101216,
      skin: 0xbe8757,
      hair: 0x2b2724,
      sunglasses: true,
    },
    stats: { speedMultiplier: 0.98, handlingMultiplier: 1.05, maxHealth: 120, cashBonus: 1.35, damageMultiplier: 1.05 },
    displayStats: { speed: 70, style: 96, toughness: 82 },
  },
  {
    id: 'bilal',
    selectable: false,
    name: { en: 'Bilal', ar: 'بلال' },
    title: { en: 'Bilal the Big', ar: 'بلال الكبير' },
    bio: {
      en: 'Gang boss with a print works in downtown. Took the money and left a name in a file.',
      ar: 'زعيم العصابة، وله مطبعة في وسط البلد. خد الفلوس وساب اسمه في ملف.',
    },
    perk: { en: 'Runs the print works', ar: 'صاحب المطبعة' },
    accentHex: '#7F1D1D',
    outfitColors: {
      jacket: 0x4a4640,
      shirt: 0x9c978a,
      pants: 0x2f3236,
      skin: 0xb98255,
      hair: 0x8d8a84,
      sunglasses: false,
    },
    stats: { speedMultiplier: 0.95, handlingMultiplier: 1.0, maxHealth: 130, cashBonus: 1.2, damageMultiplier: 1.1 },
    displayStats: { speed: 68, style: 76, toughness: 92 },
  },
];

/** Leads the player can start as. Asila and Tarek stay in the world, not in the picker. */
export const SELECTABLE_CHARACTERS = CHARACTERS.filter((c) => c.selectable !== false);
