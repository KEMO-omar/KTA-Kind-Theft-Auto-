import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Globe, ChevronRight, Shield, Zap, Sparkles, PlayCircle, RefreshCw } from 'lucide-react';
import { CHARACTERS, SELECTABLE_CHARACTERS, INTRO_KEY_ART_URL } from '../data/characters';
import { STRINGS } from '../data/i18n';
import { CharacterProfile, Language, SavedGameState } from '../types/game';
import { soundEngine } from '../game/audio';

interface IntroScreenProps {
  language: Language;
  savedGame: SavedGameState | null;
  onLanguageChange: (lang: Language) => void;
  onStartGame: (character: CharacterProfile) => void;
  onContinueSave: () => void;
  /**
   * Which stage the screen opens on.
   *
   * 'slideshow' is the original behaviour and stays the default. 'select' is for
   * a boot where the opening film has already played: the film is the intro, so
   * opening on the poster slideshow after it would be two intros in a row.
   */
  initialStage?: 'slideshow' | 'select';
}

/**
 * The build this page is running.
 *
 * It comes from the bundle itself, so it cannot be stale: the whole point is to
 * compare it with version.json, which is always fetched fresh and names the
 * build the site is serving now.
 */
const BUILD_ID = (import.meta.env.VITE_BUILD_ID as string | undefined) ?? 'dev';

export const IntroScreen: React.FC<IntroScreenProps> = ({
  language,
  savedGame,
  onLanguageChange,
  onStartGame,
  onContinueSave,
  initialStage = 'slideshow',
}) => {
  const [stage, setStage] = useState<'cinematic' | 'select'>(initialStage === 'select' ? 'select' : 'cinematic');
  const [slideIndex, setSlideIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<CharacterProfile['id']>(savedGame?.characterId ?? 'kimo');
  const [muted, setMuted] = useState(soundEngine.isMuted());

  const t = STRINGS[language];
  const isRtl = language === 'ar';

  // The painted poster art is off this screen. Its three uses were the slideshow, the
  // select-screen backdrop and the card portraits; the portraits stay, because the cards are
  // the characters and the portrait renders replace them when they land. The other two uses
  // are backed by a real render of the city until the art pass arrives.
  const slides = [{ image: INTRO_KEY_ART_URL, caption: t.presents }];

  // A newer build is being served than the one this page is running. Nothing
  // reloads on its own: a reload under a player mid-mission throws the mission
  // away and he never finds out why. The start screen offers it instead, and he
  // taps it when he is ready.
  const [newBuild, setNewBuild] = useState<string | null>(null);
  useEffect(() => {
    // Inside the Android wrapper there is no version.json to compare against: the
    // page is served from appassets and the interceptor refuses the network, so a
    // fetch here would 404 on every load. The app's way forward is the gated
    // updater and a new APK, not a web build, so the comparison can never come
    // out right - and a pill that can never be satisfied is worse than none. The
    // wrapper sets KTA_APP at load; a web tab is unaffected.
    if (typeof window !== 'undefined' && (window as unknown as { KTA_APP?: unknown }).KTA_APP) return;
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        const build = (data as { build?: unknown } | null)?.build;
        if (!cancelled && typeof build === 'string' && build && build !== BUILD_ID) setNewBuild(build);
      })
      // A failed fetch is "cannot tell", not "behind". Silence is the right
      // answer when we do not know: an offline player must not be told to update.
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const applyUpdate = () => {
    // The HTML itself is cached for ten minutes, so a plain reload can land on
    // the same bundle again. A changed query string is a different URL to the
    // cache, which is what makes the tap actually fetch the new build.
    const next = new URL(window.location.href);
    next.searchParams.set('v', newBuild ?? String(Date.now()));
    window.location.replace(next.toString());
  };

  const savedHero = savedGame
    ? CHARACTERS.find((c) => c.id === savedGame.characterId) ?? CHARACTERS[0]
    : null;

  useEffect(() => {
    if (stage !== 'cinematic') return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [stage, slides.length]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
    if (!next) {
      soundEngine.unlock();
      soundEngine.playIntroTheme();
    }
  };

  const handleEnterSelect = () => {
    soundEngine.unlock();
    if (!muted) soundEngine.playIntroTheme();
    setStage('select');
  };

  const selectedChar = CHARACTERS.find((c) => c.id === selectedId) ?? CHARACTERS[0];

  const updatePill = newBuild ? (
    <button
      type="button"
      onClick={applyUpdate}
      className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-amber-400/60 bg-neutral-950/92 px-3 py-1 text-[11px] font-semibold text-amber-200 shadow-lg cursor-pointer"
    >
      <RefreshCw className="h-3.5 w-3.5" />
      <span>{t.updateAvailable}</span>
      <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-neutral-950">{t.updateNow}</span>
    </button>
  ) : null;

  if (stage === 'cinematic') {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="relative w-full h-full bg-neutral-950 text-white overflow-hidden"
      >
        {/* The key art is the screen. Its wordmark is painted into the left third of
            the picture, so everything this screen adds sits on the right and along the
            bottom edge and the left third is left alone. In portrait the picture is
            fitted rather than cropped, because a cover crop of a 1.78:1 picture in a
            0.46:1 frame throws the title away entirely. */}
        <img
          src={INTRO_KEY_ART_URL}
          alt={slides[slideIndex].caption}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center portrait:object-contain portrait:object-top"
        />

        {/* Scrims, both held to the right side so the title keeps its contrast. */}
        <div className="absolute inset-y-0 right-0 w-[62%] bg-gradient-to-l from-neutral-950/90 via-neutral-950/35 to-transparent" />
        <div className="absolute right-0 bottom-0 w-[62%] h-[52%] bg-gradient-to-t from-neutral-950/85 to-transparent" />

        {updatePill}

        {/* Top Right: Language & Audio */}
        <header dir="ltr" className="absolute top-0 right-0 z-10 flex items-center gap-3 px-4 py-2.5 sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={() => onLanguageChange(language === 'en' ? 'ar' : 'en')}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-neutral-900/90 hover:bg-neutral-800 border border-white/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-amber-400" />
            <span>{language === 'en' ? 'عربي' : 'English'}</span>
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-neutral-900/90 hover:bg-neutral-800 border border-white/15 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-neutral-400" /> : <Volume2 className="w-3.5 h-3.5 text-amber-400" />}
            <span>{muted ? t.soundOff : t.soundOn}</span>
          </button>
        </header>

        {/* Bottom Edge: credit on the picture's left, the CTA stack on its right */}
        <div dir="ltr" className="absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 px-4 pb-3 sm:px-6 sm:pb-5">
          <div dir={isRtl ? 'rtl' : 'ltr'} className="shrink-0 text-[10px] sm:text-xs text-neutral-400">
            {slides[slideIndex].caption}
          </div>
          <div className="flex min-w-0 flex-col items-end gap-1.5 sm:gap-2.5">
            <p
              dir={isRtl ? 'rtl' : 'ltr'}
              className="text-end text-[11px] leading-snug [@media(min-height:560px)]:text-[13px] text-neutral-200 font-medium max-w-[30rem] text-balance drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
            >
              {t.tagline}
            </p>
            <div dir={isRtl ? 'rtl' : 'ltr'} className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
              {savedGame && savedHero && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.unlock();
                    onContinueSave();
                  }}
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className="flex items-center gap-2 px-3 py-2 [@media(min-height:560px)]:gap-2.5 [@media(min-height:560px)]:px-6 [@media(min-height:560px)]:py-3.5 bg-teal-500 hover:bg-teal-400 text-neutral-950 font-display text-[13px] [@media(min-height:560px)]:text-lg tracking-wide font-bold rounded-lg transition-colors shadow-lg cursor-pointer whitespace-nowrap"
                >
                  <PlayCircle className="w-5 h-5" />
                  <span>
                    {t.continueSaved} ({savedHero.name[language]} · {t.savedInfoPrefix} {savedGame.level})
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={handleEnterSelect}
                dir={isRtl ? 'rtl' : 'ltr'}
                className="flex items-center gap-2 px-4 py-2 [@media(min-height:560px)]:gap-2.5 [@media(min-height:560px)]:px-7 [@media(min-height:560px)]:py-3.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-display text-[13px] [@media(min-height:560px)]:text-lg tracking-wide font-bold rounded-lg transition-colors shadow-lg cursor-pointer whitespace-nowrap"
              >
                <span>{t.enterCity}</span>
                <ChevronRight className={`w-5 h-5 ${isRtl ? 'rotate-180' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  onStartGame(selectedChar);
                }}
                dir={isRtl ? 'rtl' : 'ltr'}
                className="px-3 py-2 [@media(min-height:560px)]:px-6 [@media(min-height:560px)]:py-3.5 bg-neutral-900/90 hover:bg-neutral-800 text-white border border-white/20 text-[12px] [@media(min-height:560px)]:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {t.skipIntro}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="relative w-full h-full bg-neutral-950 text-white overflow-y-auto flex flex-col short:overflow-hidden"
    >
      {/* Subtle atmospheric backdrop */}
      <div className="fixed inset-0 pointer-events-none">
        <img
          src={INTRO_KEY_ART_URL}
          alt="Kind Theft Auto"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-neutral-950/75 via-neutral-950/60 to-neutral-950/95" />
      </div>

      {updatePill}

      {/* Header */}
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-2 px-6 py-4 md:px-10 border-b border-white/10 short:px-2.5 short:py-1">
        <div className="flex min-w-0 items-center gap-4 short:gap-2">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="KTA" className="h-10 w-auto short:h-5 tiny:h-4" />
          <h1 className="truncate font-display text-xl sm:text-2xl font-bold tracking-wide text-white short:text-[13px] tiny:text-[12px]">
            {t.chooseProtagonist}
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-3 short:gap-1.5">
          <button
            type="button"
            onClick={() => onLanguageChange(language === 'en' ? 'ar' : 'en')}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 border border-white/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap short:gap-1 short:px-2 short:py-1 short:text-[10px] tiny:px-1.5 tiny:text-[9px]"
          >
            <Globe className="w-3.5 h-3.5 text-amber-400 short:h-3 short:w-3" />
            <span>{language === 'en' ? 'عربي' : 'English'}</span>
          </button>
          <button
            type="button"
            onClick={toggleMute}
            className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 border border-white/15 rounded-lg transition-colors cursor-pointer whitespace-nowrap short:gap-1 short:px-2 short:py-1 short:text-[10px] tiny:px-1.5 tiny:text-[9px]"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-neutral-400 short:h-3 short:w-3" /> : <Volume2 className="w-3.5 h-3.5 text-amber-400 short:h-3 short:w-3" />}
            <span>{muted ? t.soundOff : t.soundOn}</span>
          </button>
        </div>
      </header>

      {/* Character Roster Grid */}
      <main className="relative z-10 flex-1 min-h-0 max-w-6xl w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch short:max-w-none short:grid-cols-12 short:gap-2 short:px-2 short:py-1.5">
        {/* 4 Character Cards */}
        <div className="lg:col-span-7 grid grid-flow-col auto-cols-fr gap-3 min-h-0 short:col-span-7 short:gap-1.5">
          {SELECTABLE_CHARACTERS.map((char) => {
            const active = char.id === selectedId;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => setSelectedId(char.id)}
                className={`group relative rounded-xl overflow-hidden border text-start transition-transform duration-200 cursor-pointer flex flex-col justify-end min-h-[220px] sm:min-h-[360px] short:min-h-0 ${
                  active
                    ? 'border-amber-400 ring-2 ring-amber-400/50 scale-[1.01]'
                    : 'border-white/15 hover:border-white/35'
                }`}
              >
                <img
                  src={char.cardUrl ?? char.portraitUrl ?? ''}
                  alt={char.name[language]}
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/40 to-transparent" />
                <div className="relative z-10 p-3 short:px-1.5 short:pb-2 short:pt-1 tiny:px-1 tiny:pb-1">
                  <div className="text-[11px] font-semibold text-amber-400 mb-0.5 leading-tight short:mb-0 short:text-[10px] tiny:text-[9px]">
                    {char.title[language]}
                  </div>
                  <div className="font-display text-lg sm:text-xl font-bold text-white short:text-[15px] short:leading-tight tiny:text-[13px]">
                    {char.name[language]}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Character Inspector */}
        <div className="lg:col-span-5 bg-neutral-900/90 border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-5 short:col-span-5 short:min-h-0 short:gap-1.5 short:p-2.5">
          <div className="min-h-0">
            <div className="text-xs font-semibold text-amber-400 mb-1 short:mb-0 short:text-[10px] tiny:text-[9px]">
              {selectedChar.title[language]}
            </div>
            <h2 className="font-display text-3xl font-bold text-white mb-3 short:mb-1 short:text-lg tiny:mb-0.5 tiny:text-[15px]">
              {selectedChar.name[language]}
            </h2>
            <p className="text-sm text-neutral-300 leading-relaxed mb-6 short:mb-2 short:line-clamp-3 short:text-[11px] short:leading-snug tiny:mb-1 tiny:line-clamp-2 tiny:text-[10px]">
              {selectedChar.bio[language]}
            </p>

            {/* Perk Box */}
            <div className="p-3.5 rounded-lg bg-neutral-950 border border-white/10 mb-6 short:mb-2 short:p-1.5 tiny:mb-1 tiny:p-1">
              <div className="text-xs text-neutral-400 mb-1 short:mb-0.5 short:text-[9px] tiny:mb-0 tiny:text-[8px]">{t.perkLabel}</div>
              <div className="text-sm font-semibold text-amber-300 short:text-[11px] short:leading-tight tiny:text-[10px]">
                {selectedChar.perk[language]}
              </div>
            </div>

            {/* Stat Bars */}
            <div className="space-y-3.5 short:space-y-1.5 tiny:space-y-1">
              {[
                { label: t.statSpeed, val: selectedChar.displayStats.speed, icon: Zap, color: 'bg-amber-400' },
                { label: t.statStyle, val: selectedChar.displayStats.style, icon: Sparkles, color: 'bg-teal-400' },
                { label: t.statToughness, val: selectedChar.displayStats.toughness, icon: Shield, color: 'bg-sky-400' },
              ].map((stat) => (
                <div key={stat.label}>
                  <div className="flex items-center justify-between text-xs mb-1.5 short:mb-1 short:text-[10px] tiny:mb-0.5 tiny:text-[9px]">
                    <span className="flex items-center gap-1.5 text-neutral-300 font-medium">
                      <stat.icon className="w-3.5 h-3.5 text-neutral-400 short:h-3 short:w-3" />
                      {stat.label}
                    </span>
                    <span className="font-hud tabular-nums text-white font-semibold">{stat.val}/100</span>
                  </div>
                  <div className="h-2 w-full bg-neutral-800 rounded-full overflow-hidden short:h-1.5 tiny:h-1">
                    <div
                      className={`h-full ${stat.color} transition-all duration-300`}
                      style={{ width: `${stat.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 flex-col gap-2.5 short:gap-1">
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                onStartGame(selectedChar);
              }}
              className="w-full py-3.5 px-6 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-display text-lg font-bold tracking-wide rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer short:gap-1.5 short:px-3 short:py-2 short:text-[13px] tiny:gap-1 tiny:py-1.5 tiny:text-[12px]"
            >
              <span>{t.selectAndPlay}</span>
              <ChevronRight className={`w-5 h-5 short:h-4 short:w-4 tiny:h-3.5 tiny:w-3.5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
            {savedGame && savedHero && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  onContinueSave();
                }}
                className="w-full py-2.5 px-4 bg-neutral-800 hover:bg-neutral-700 text-teal-300 border border-teal-500/40 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer short:py-1 short:px-2 short:text-[10px] short:gap-1"
              >
                <PlayCircle className="w-4 h-4 short:h-3 short:w-3" />
                <span>
                  {t.continueSaved} · {savedHero.name[language]} ({t.savedInfoPrefix} {savedGame.level} · ${savedGame.cash.toLocaleString()})
                </span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
