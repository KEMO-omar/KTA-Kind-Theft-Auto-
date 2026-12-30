import React, { useSyncExternalStore } from 'react';
import type { Language } from '../types/game';
import {
  currentCinema,
  requestSkipCinema,
  subscribeCinema,
  type CinemaView,
} from '../cinema/bridge';

/**
 * The film frame.
 *
 * Bars top and bottom, the line being said at the bottom, the film's name for a
 * moment at the start, and a badge that says the controls are locked. It sits
 * over the paused game and takes every pointer event, so nothing underneath is
 * reachable with a thumb either.
 *
 * It draws no skip control unless the film says one may be drawn: whether a film
 * can be skipped is Kareem's decision and is still open.
 */

const UI_TEXT = {
  ar: { locked: 'التحكم مقفول', skip: 'تخطي الفيلم' },
  en: { locked: 'Control locked', skip: 'Skip film' },
} as const;

const DEBUG = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('debug');

interface CinematicOverlayProps {
  language: Language;
}

export function CinematicOverlay({ language }: CinematicOverlayProps) {
  const view = useSyncExternalStore(subscribeCinema, currentCinema, currentCinema);
  if (!view) return null;
  return <FilmFrame view={view} language={language} />;
}

function FilmFrame({ view, language }: { view: CinemaView; language: Language }) {
  const text = UI_TEXT[language];
  const title = language === 'ar' ? view.title.ar : view.title.en;
  // The title card belongs to the opening of the film and gets out of the way.
  const showTitle = view.elapsed < 3.2;
  const bar = 'absolute inset-x-0 bg-black';

  return (
    <div className="absolute inset-0 z-40 select-none" data-cinematic data-film={view.filmId}>
      {/* Bars. The picture is the city, so the frame is made of what is missing. */}
      <div className={`${bar} top-0 h-[9vh] min-h-[42px] transition-[height] duration-700 ease-out`} />
      <div className={`${bar} bottom-0 h-[14vh] min-h-[68px] transition-[height] duration-700 ease-out`} />

      {/* Nothing underneath is reachable while the film runs. */}
      <div className="absolute inset-0" data-cinematic-blocker />

      {showTitle && (
        <div className="absolute inset-x-0 top-[12vh] flex justify-center pointer-events-none">
          <div className="px-4 py-2 text-center">
            <div className="text-[11px] tracking-[0.35em] text-amber-300/80 font-hud uppercase">
              {language === 'ar' ? 'قبل المهمة' : 'Before the mission'}
            </div>
            <div className="mt-1 text-xl sm:text-2xl font-bold text-white/95 drop-shadow">{title}</div>
          </div>
        </div>
      )}

      {/* The line being said. Same shape as the HUD's subtitle box, bigger. */}
      <div className="absolute inset-x-0 bottom-[15vh] flex justify-center px-4 pointer-events-none">
        {view.line && (
          <div className="max-w-[min(34rem,88vw)] px-4 py-2 rounded-lg bg-neutral-950/90 border border-white/15 text-center shadow-2xl">
            <span className="text-xs sm:text-sm font-bold" style={{ color: view.line.color }}>
              {view.line.speaker}:{' '}
            </span>
            <span className="text-sm sm:text-base text-white font-medium leading-relaxed">{view.line.text}</span>
          </div>
        )}
      </div>

      {/* Locked, and said out loud. This is the control lock, on screen. */}
      <div className="absolute top-[10vh] start-3 pointer-events-none">
        <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-black/55 border border-amber-300/30">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse" />
          <span className="text-[10px] sm:text-[11px] font-semibold text-amber-200/90">{text.locked}</span>
        </div>
      </div>

      {view.canSkip && (
        <button
          type="button"
          onClick={requestSkipCinema}
          className="absolute bottom-[4vh] end-3 px-3 py-1.5 rounded bg-neutral-900/90 hover:bg-neutral-800 border border-white/20 text-[11px] font-semibold text-amber-300 cursor-pointer"
        >
          {text.skip}
        </button>
      )}

      {/* The film's own clock, for the debug frame and for whoever writes film 2. */}
      {DEBUG && (
        <div className="absolute top-[10vh] end-3 pointer-events-none font-mono text-[10px] leading-tight text-white/70 bg-black/50 px-2 py-1 rounded">
          <div>film {view.filmId}</div>
          <div>
            t {view.elapsed.toFixed(2)} / {view.duration.toFixed(2)}
          </div>
          <div>lock {view.locked ? 'on' : 'off'}</div>
        </div>
      )}

      {/* How far through the film we are. */}
      <div className="absolute inset-x-0 bottom-[14vh] h-[2px] bg-white/10">
        <div
          className="h-full bg-amber-300/80"
          style={{ width: `${Math.round(Math.min(1, Math.max(0, view.progress)) * 1000) / 10}%` }}
        />
      </div>
    </div>
  );
}
