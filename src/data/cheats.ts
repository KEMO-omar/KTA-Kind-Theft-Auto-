import { Language } from '../types/game';

export type CheatCategory = 'superpowers' | 'player' | 'weapons' | 'vehicles' | 'world';

export type CheatId =
  | 'giantheight'
  | 'minisize'
  | 'skyflight'
  | 'superjump'
  | 'flashrun'
  | 'godmode'
  | 'superpunch'
  | 'titanstomp'
  | 'explosiveammo'
  | 'regenmagnet'
  | 'lowgravity'
  | 'bigboom'
  | 'hesoyam'
  | 'cashboost'
  | 'respectmax'
  | 'clearwanted'
  | 'wantedmax'
  | 'givesmg'
  | 'giveshotgun'
  | 'giverifle'
  | 'giverpg'
  | 'spawnsports'
  | 'spawnbike'
  | 'spawntank'
  | 'spawnhatch'
  | 'spawnpickup'
  | 'spawnminibus'
  | 'spawntuktuk'
  | 'fixcar'
  | 'turbocar'
  | 'toggleweather'
  | 'spawnheli'
  | 'callsquad'
  | 'chaosmode';

export interface CheatDefinition {
  id: CheatId;
  code: string;
  dialNumber: string;
  category: CheatCategory;
  isToggle?: boolean;
  title: Record<Language, string>;
  desc: Record<Language, string>;
}

export const CHEAT_CATEGORY_LABELS: Record<'all' | CheatCategory, Record<Language, string>> = {
  all: { ar: 'الكل (30)', en: 'All (30)' },
  superpowers: { ar: 'القدرات الخارقة (12)', en: 'Superpowers (12)' },
  player: { ar: 'البطل والشرطة', en: 'Player & Police' },
  weapons: { ar: 'الأسلحة', en: 'Weapons' },
  vehicles: { ar: 'العربيات والتيربو', en: 'Vehicles & Turbo' },
  world: { ar: 'المدينة والفوضى', en: 'City & Chaos' },
};

export const CHEAT_CODES: CheatDefinition[] = [
  // 1-12: Superpowers (Focused Hero Abilities + Height/Size)
  {
    id: 'giantheight',
    code: 'GIANT',
    dialNumber: '101',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'الطول العملاق (2.2x)', en: 'Giant Height (2.2x Tall)' },
    desc: { ar: 'يضاعف طولك وحجمك لعملاق يخطو فوق العربيات بقوة مضاعفة', en: 'Grows you 2.2x taller with massive reach and power' },
  },
  {
    id: 'minisize',
    code: 'ANTMAN',
    dialNumber: '102',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'الحجم القزم السريع (0.55x)', en: 'Mini Hero Size (0.55x)' },
    desc: { ar: 'يصغر طولك للنصف مع خفة حركة وسرعة لتفادي الرصاص', en: 'Shrinks your height with extra agility to dodge fire' },
  },
  {
    id: 'skyflight',
    code: 'FLYHERO',
    dialNumber: '103',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'قدرة الطيران الحر على الأسطح', en: 'Free Superhero Flight' },
    desc: { ar: 'استمر بالضغط على النط للطيران والوقوف على سطح أي برج أو كوبري', en: 'Hold Jump to fly high and land on any skyscraper rooftop' },
  },
  {
    id: 'superjump',
    code: 'KANGAROO',
    dialNumber: '104',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'نطة الأسطح الخارقة', en: 'Skyscraper Super Jump' },
    desc: { ar: 'قفزة صاروخية توصلك لأسطح المباني والكباري بضغطة واحدة', en: 'Mega leap tall enough to reach rooftops and bridges' },
  },
  {
    id: 'flashrun',
    code: 'SPEEDY',
    dialNumber: '105',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'سرعة البرق (Flash)', en: 'Flash Super Speed' },
    desc: { ar: 'تضاعف سرعة الجري على الأرض وعلى الأسطح أكثر من الضعف', en: 'Run across the expanded city at blinding speed' },
  },
  {
    id: 'godmode',
    code: 'BAGUVIX',
    dialNumber: '106',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'درع الخلود (لا تموت)', en: 'Invincible God Mode' },
    desc: { ar: 'مناعة تامة ضد الرصاص، السقوط من الأسطح، والانفجارات', en: 'Total immunity to gunfire, falls, and explosions' },
  },
  {
    id: 'superpunch',
    code: 'ONEPUNCH',
    dialNumber: '107',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'قبضة العملاق (ضرر 5x)', en: 'One-Punch Titan Power (5x)' },
    desc: { ar: 'ضربة واحدة تطيح بالأعداء وتفجر العربيات والطيارات بسرعة', en: '5x melee & weapon impact that wrecks enemies and choppers' },
  },
  {
    id: 'titanstomp',
    code: 'SHOCKWAVE',
    dialNumber: '108',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'صدمة الهبوط (زلزال)', en: 'Titan Stomp Shockwave' },
    desc: { ar: 'عند الهبوط من نطة أو طيران تفجر موجة صدمة تدمر كل ما حولك', en: 'Landing from air unleashes a shockwave blasting nearby foes' },
  },
  {
    id: 'explosiveammo',
    code: 'BOOMSHOT',
    dialNumber: '109',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'رصاص متفجر خارق', en: 'Explosive Super Bullets' },
    desc: { ar: 'أي طلقة من سلاحك تنفجر بقوة لإسقاط الطيارات والعربيات', en: 'Every shot explodes on impact—great for police helicopters' },
  },
  {
    id: 'regenmagnet',
    code: 'REGENX',
    dialNumber: '110',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'تجدد ذاتي + مغناطيس كاش', en: 'Auto-Heal + Cash Magnet' },
    desc: { ar: 'يرجع صحتك تدريجياً تلقائياً ويسحب الكاش والجوائز من بعيد', en: 'Continuously heals HP and pulls nearby cash pickups to you' },
  },
  {
    id: 'lowgravity',
    code: 'MOONZERO',
    dialNumber: '111',
    category: 'superpowers',
    isToggle: true,
    title: { ar: 'جاذبية القمر', en: 'Moon Low Gravity' },
    desc: { ar: 'جاذبية منخفضة للقفز والطيران البطيء فوق الكباري والأبراج', en: 'Float across bridges and skyscrapers in lunar gravity' },
  },
  {
    id: 'bigboom',
    code: 'KABOOM',
    dialNumber: '112',
    category: 'superpowers',
    title: { ar: 'انفجار الطاقة المحيطي', en: 'Telekinetic Shock Blast' },
    desc: { ar: 'يفجر كل العربيات وطيارات الشرطة القريبة منك بدون أذى', en: 'Blasts nearby cars and police helicopters safely' },
  },

  // 13-17: Player & Police
  {
    id: 'hesoyam',
    code: 'HESOYAM',
    dialNumber: '201',
    category: 'player',
    title: { ar: 'صحة + درع 100% + $5,000', en: 'Full HP, Armor & $5,000' },
    desc: { ar: 'يعالجك بالكامل ويديك درع 100% ومكافأة 5000 دولار', en: 'Restores 100% health & armor plus +$5,000 cash' },
  },
  {
    id: 'cashboost',
    code: 'MILLION',
    dialNumber: '202',
    category: 'player',
    title: { ar: 'منحة كاش +$25,000', en: 'Mega Cash +$25,000' },
    desc: { ar: 'يضيف 25,000 دولار فورية لرصيدك', en: 'Deposits +$25,000 cash right into your wallet' },
  },
  {
    id: 'respectmax',
    code: 'KINGKTA',
    dialNumber: '203',
    category: 'player',
    title: { ar: 'هيبة +1,000 وترقية', en: '+1,000 Respect & Level Up' },
    desc: { ar: 'يزود هيبتك 1000 نقطة ويرفع مستواك فوراً', en: 'Adds +1,000 respect and ranks up your level' },
  },
  {
    id: 'clearwanted',
    code: 'AEZAKMI',
    dialNumber: '204',
    category: 'player',
    title: { ar: 'مسح نجوم الشرطة والطيارات', en: 'Clear Wanted & Choppers' },
    desc: { ar: 'يمسح كل نجوم المطاردة ويسحب الدوريات والهليكوبتر فوراً', en: 'Removes all wanted stars, patrol cars, and helicopters' },
  },
  {
    id: 'wantedmax',
    code: 'BRINGIT',
    dialNumber: '205',
    category: 'player',
    title: { ar: 'مطاردة 5 نجوم + طيارات هليكوبتر', en: '5-Star Chase + Helicopters' },
    desc: { ar: 'يرفع المطاردة لأقصى درجة وينزل طيارات الشرطة في السما', en: 'Instant 5-star heat with airborne police helicopters' },
  },

  // 18-21: Weapons
  {
    id: 'givesmg',
    code: 'UZIGUN',
    dialNumber: '301',
    category: 'weapons',
    title: { ar: 'رشاش سريع SMG', en: 'Equip Micro SMG' },
    desc: { ar: 'يسلحك برشاش سريع الطلقات للمطاردات', en: 'Equips rapid-fire Micro SMG' },
  },
  {
    id: 'giveshotgun',
    code: 'SHOTGUN',
    dialNumber: '302',
    category: 'weapons',
    title: { ar: 'خرطوش شوتجن', en: 'Equip Pump Shotgun' },
    desc: { ar: 'يسلحك بشوتجن خماسي الطلقات للمدى القريب', en: 'Equips 5-pellet Pump Shotgun' },
  },
  {
    id: 'giverifle',
    code: 'AK47PRO',
    dialNumber: '303',
    category: 'weapons',
    title: { ar: 'بندقية آلية هجومية', en: 'Equip Carbine Rifle' },
    desc: { ar: 'يسلحك ببندقية دقيقة وبمدى طويل لإسقاط الطيارات', en: 'Equips high-velocity Carbine Rifle' },
  },
  {
    id: 'giverpg',
    code: 'ROCKETMAN',
    dialNumber: '304',
    category: 'weapons',
    title: { ar: 'قاذف صواريخ RPG', en: 'Equip RPG Launcher' },
    desc: { ar: 'يسلحك بقاذف صواريخ لتدمير العربيات والطيارات', en: 'Equips explosive RPG Rocket Launcher' },
  },

  // 22-26: Vehicles
  {
    id: 'spawnsports',
    code: 'VELOCE',
    dialNumber: '401',
    category: 'vehicles',
    title: { ar: 'تنزيل عربية سبورت GT', en: 'Spawn Veloce Sports Car' },
    desc: { ar: 'ينزل عربية سبورت سريعة قدامك (تشتغل على الكباري والأسطح)', en: 'Spawns a Veloce GT right where you stand' },
  },
  {
    id: 'spawnbike',
    code: 'HAYABUSA',
    dialNumber: '402',
    category: 'vehicles',
    title: { ar: 'تنزيل موتوسيكل سريع', en: 'Spawn Hayabusa Superbike' },
    desc: { ar: 'ينزل موتوسيكل رياضي سريع قدامك للانطلاق على الجسور', en: 'Spawns a high-speed Hayabusa R1 bike' },
  },
  {
    id: 'spawntank',
    code: 'TANKWAR',
    dialNumber: '403',
    category: 'vehicles',
    title: { ar: 'تنزيل دبابة قتالية (أركب واضرب)', en: 'Spawn Battle Tank' },
    desc: { ar: 'ينزل دبابة مدرعة بمدفع دوار تقدر تركبها وتفجر بيها الطيارات والعربيات', en: 'Spawns a heavy Battle Tank with rotatable cannon' },
  },
  {
    id: 'spawnhatch',
    code: 'HATCHBACK',
    dialNumber: '406',
    category: 'vehicles',
    title: { ar: 'تنزيل هاتشباك صغيرة', en: 'Spawn Small Hatchback' },
    desc: { ar: 'ينزل هاتشباك صغيرة زي اللي في الشوارع، سهلة في الزحمة', en: 'Spawns a small street hatchback' },
  },
  {
    id: 'spawnpickup',
    code: 'PICKUP',
    dialNumber: '407',
    category: 'vehicles',
    title: { ar: 'تنزيل بيك أب بحوض', en: 'Spawn Pickup Truck' },
    desc: { ar: 'ينزل بيك أب بحوض مفتوح ورا ينفع تحط فيه حاجة', en: 'Spawns a pickup truck with an open load bed' },
  },
  {
    id: 'spawnminibus',
    code: 'MICROBUS',
    dialNumber: '408',
    category: 'vehicles',
    title: { ar: 'تنزيل ميكروباص', en: 'Spawn Microbus' },
    desc: { ar: 'ينزل ميكروباص طويل بعرض الطريق، بياخد الحارة كلها', en: 'Spawns a long minibus that fills a lane' },
  },
  {
    id: 'spawntuktuk',
    code: 'TUKTUK',
    dialNumber: '409',
    category: 'vehicles',
    title: { ar: 'تنزيل توكتوك', en: 'Spawn Tuk-Tuk' },
    desc: { ar: 'ينزل توكتوك بثلاث عجلات، أسرع حاجة في الأزقة', en: 'Spawns a three-wheeled tuk-tuk' },
  },
  {
    id: 'fixcar',
    code: 'REPAIR',
    dialNumber: '404',
    category: 'vehicles',
    title: { ar: 'تصليح المركبة + دهان جديد', en: 'Instant Repair & Paint' },
    desc: { ar: 'يصلح عربيتك أو دباباتك أو طيارتك 100% ويغير لونها', en: 'Repairs current or nearest vehicle to 100% HP' },
  },
  {
    id: 'turbocar',
    code: 'NITROMAX',
    dialNumber: '405',
    category: 'vehicles',
    isToggle: true,
    title: { ar: 'سرعة تيربو خارقة للمركبات', en: 'Turbo Supervehicles Mode' },
    desc: { ar: 'يزود سرعة وتسارع كل العربيات والطيارات والدبابات 55%', en: 'Boosts vehicle top speed & acceleration by 55%' },
  },

  // 27-30: City & Chaos
  {
    id: 'toggleweather',
    code: 'SKYTIME',
    dialNumber: '501',
    category: 'world',
    title: { ar: 'تغيير وقت الجو (ضهر / ليل / غروب)', en: 'Cycle Day / Night / Sunset' },
    desc: { ar: 'يبدل إضاءة المدينة والبحر والكباري بين الضهر والليل والغروب', en: 'Cycles city sky and lighting between Noon, Night, and Sunset' },
  },
  {
    id: 'spawnheli',
    code: 'CHOPPER',
    dialNumber: '502',
    category: 'world',
    title: { ar: 'تنزيل طيارة هليكوبتر تطير بيها', en: 'Spawn Flyable Helicopter' },
    desc: { ar: 'ينزل هليكوبتر حربية قدامك تقدر تركبها وتطير فوق الأبراج وتضرب نار', en: 'Spawns an armed helicopter you can pilot & fire' },
  },
  {
    id: 'callsquad',
    code: 'ABQARINO',
    dialNumber: '503',
    category: 'world',
    title: { ar: 'استدعاء عبقرينو ودعم فوري', en: 'Call Abqarino + Squad Boost' },
    desc: { ar: 'يجيبلك صاحبك عبقرينو جنبك فوراً مع دعم صحة', en: 'Brings Abqarino right next to you + health boost' },
  },
  {
    id: 'chaosmode',
    code: 'RIOTMODE',
    dialNumber: '504',
    category: 'world',
    isToggle: true,
    title: { ar: 'وضع الفوضى والشغب', en: 'Street Riot Chaos Mode' },
    desc: { ar: 'الناس بتجري والشرطة بطياراتها بتتحرك في المدينة كلها', en: 'Civilians panic while police & helicopters swarm' },
  },
];

export function findCheatByInput(raw: string): CheatDefinition | undefined {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return undefined;
  return CHEAT_CODES.find((c) => c.code === cleaned || c.dialNumber === cleaned);
}
