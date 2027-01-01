import React from 'react';
import type { HudSnapshot, Language } from '../types/game';
import { CAMPAIGN_MISSION_TOTAL } from '../data/campaign';

/**
 * The end of the campaign.
 *
 * The last mission used to end like any other: a banner, then the street. This
 * is the moment the game says the story is over - once, after the final line of
 * mission 12, with the numbers the run actually earned and the credits the game
 * owes the people who made its art.
 *
 * It is not a menu. There is one thing to do: go back to the city. Everything
 * behind it is held still by the engine, and the HUD is gone while it is up, so
 * no ring, no arrow and no "Start mission" card is competing with it.
 */

const TEXT = {
  ar: {
    kicker: 'نهاية الحملة',
    title: 'خلصت الحملة',
    subtitle: 'من الكورنيش لفيلا الساحل · ١٢ مهمة',
    level: 'المستوى',
    cash: 'الفلوس',
    missions: 'المهام',
    credits: 'اللعبة دي',
    story: 'قصة وحوار',
    storyName: 'كريم عمر',
    characterArt: 'الشخصيات',
    characterArtName: 'Quaternius · Poly Pizza (CC0 · CC BY 3.0)',
    cityArt: 'المدينة والتكسچرات',
    cityArtName: 'Poly Haven · Kenney (CC0)',
    voices: 'أصوات الشخصيات',
    voicesName: 'fish.audio',
    engine: 'المحرك',
    engineName: 'three.js',
    back: 'ارجع للشارع',
    replay: 'الحملة خلصت. أي مهمة تقدر تعيدها من حلقتها في الشارع، من غير مكافأة.',
  },
  en: {
    kicker: 'End of the campaign',
    title: 'The campaign is over',
    subtitle: 'From the Corniche to the Coastal Villa · 12 missions',
    level: 'Level',
    cash: 'Cash',
    missions: 'Missions',
    credits: 'This game',
    story: 'Story and dialogue',
    storyName: 'Kareem Omar',
    characterArt: 'Characters',
    characterArtName: 'Quaternius · Poly Pizza (CC0 · CC BY 3.0)',
    cityArt: 'City and textures',
    cityArtName: 'Poly Haven · Kenney (CC0)',
    voices: 'Character voices',
    voicesName: 'fish.audio',
    engine: 'Engine',
    engineName: 'three.js',
    back: 'Back to the street',
    replay: 'The campaign is done. Any mission can be replayed from its ring, with no reward.',
  },
} as const;

interface CampaignEndCardProps {
  hud: HudSnapshot;
  language: Language;
  onFinish: () => void;
}

export function CampaignEndCard({ hud, language, onFinish }: CampaignEndCardProps) {
  const t = TEXT[language];
  const ending = hud.campaignEnding;
  if (!ending) return null;
  const done = Math.max(ending.missionsDone, 0);
  const total = ending.missionsTotal || CAMPAIGN_MISSION_TOTAL;
  // The HUD writes money in Latin digits; the card says the same number the
  // same way, so the two cannot disagree about what he earned.
  const money = hud.cash.toLocaleString('en-US');

  const credit = (label: string, value: string) => (
    <div className="flex items-baseline justify-between gap-3 border-b border-white/10 py-[3px] last:border-b-0">
      <span className="text-[10px] text-neutral-400 shrink-0">{label}</span>
      <span className="text-[11px] text-neutral-100 text-end leading-tight">{value}</span>
    </div>
  );

  return (
    <div
      className="campaign-card-in absolute inset-0 z-50 select-none overflow-hidden"
      data-campaign-end
      role="dialog"
      aria-modal="true"
      aria-label={t.title}
    >
      {/* The city is still there, just out of the story's way. */}
      <div className="absolute inset-0 bg-neutral-950/88 backdrop-blur-[2px]" />
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_-10%,rgba(236,72,153,0.28),rgba(15,23,42,0)_55%),radial-gradient(90%_80%_at_50%_115%,rgba(245,158,11,0.22),rgba(15,23,42,0)_60%)]" />

      <div className="relative h-full w-full flex items-center justify-center px-4 py-3">
        <div className="w-full max-w-3xl rounded-2xl border border-amber-300/35 bg-neutral-950/92 shadow-[0_20px_60px_rgba(0,0,0,0.75)] px-4 py-3 sm:px-6 sm:py-4 flex flex-col gap-2 sm:gap-3 max-h-full overflow-y-auto">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[10px] sm:text-[11px] tracking-[0.25em] text-amber-300/90 font-hud uppercase">
                {t.kicker}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white leading-tight">{t.title}</h1>
              <div className="text-[11px] sm:text-xs text-neutral-300 mt-0.5">{t.subtitle}</div>
            </div>
            <div className="shrink-0 text-end">
              <div className="text-3xl sm:text-4xl font-black text-amber-300 font-hud tabular-nums leading-none" dir="ltr">
                {done}/{total}
              </div>
              <div className="text-[10px] text-neutral-400 mt-1">{t.missions}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5">
              <div className="text-[10px] text-neutral-400">{t.level}</div>
              <div className="text-lg font-bold text-white font-hud tabular-nums leading-tight" dir="ltr">
                {hud.level}
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5">
              <div className="text-[10px] text-neutral-400">{t.cash}</div>
              <div className="text-lg font-bold text-amber-300 font-hud tabular-nums leading-tight" dir="ltr">
                ${money}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5">
            <div className="text-[10px] tracking-[0.2em] text-pink-300/90 font-hud uppercase mb-1">{t.credits}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-6">
              {credit(t.story, t.storyName)}
              {credit(t.characterArt, t.characterArtName)}
              {credit(t.cityArt, t.cityArtName)}
              {credit(t.voices, t.voicesName)}
              {credit(t.engine, t.engineName)}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <p className="flex-1 text-[10px] leading-snug text-neutral-400">{t.replay}</p>
            <button
              type="button"
              onClick={onFinish}
              autoFocus
              className="shrink-0 rounded-xl bg-amber-400 px-5 py-2 text-sm font-bold text-neutral-950 hover:bg-amber-300 active:bg-amber-200 cursor-pointer shadow-lg"
            >
              {t.back}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
