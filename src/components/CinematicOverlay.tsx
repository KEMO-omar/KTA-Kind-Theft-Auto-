import React, { useSyncExternalStore } from 'react';
import type { Language } from '../types/game';
import { CAMPAIGN_END_FILM_ID } from '../data/campaign';
import {
  currentCinema,
  requestSkipCinema,
  subscribeCinema,
  type CinemaView,
} from '../cinema/bridge';
import { SPEAKER_NAME, type ScriptSpeaker } from '../data/voiceLines';

/**
 * A speaker as the player knows him.
 *
 * The film's line carries the cast key the scene file used - `abqarino` - and
 * that key printed straight into the box reads as a bug to anyone watching. The
 * name the rest of the game shows for the same speaker comes from the one table
 * the dialogue uses; an unknown key still shows as itself rather than nothing.
 */
function speakerName(key: string, language: Language): string {
  const known = SPEAKER_NAME[key as ScriptSpeaker];
  if (!known) return key;
  return language === 'ar' ? known.ar : known.en;
}

/**
 * The film frame.
 *
 * Bars top and bottom, the line being said at the bottom, the film's name for a
 * moment at the start, and a badge that says the controls are locked. It sits
 * over the paused game and takes every pointer event, so nothing underneath is
 * reachable with a thumb either.
 *
 * It draws no skip control unless the film says one may be drawn.
 *
 * Two kinds of film come through here. A mission film opens with its own name
 * over the first shot. The opening film is not "before the mission" and has no
 * mission to announce, so it gets no card at the top: its title is the last beat
 * of the film, drawn when the film asks for it, over the game's own logo.
 */

const UI_TEXT = {
  ar: { locked: 'التحكم مقفول', skip: 'تخطي الفيلم', loading: 'بيتم تحميل الفيلم…' },
  en: { locked: 'Control locked', skip: 'Skip film', loading: 'Loading the film…' },
} as const;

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
  const isOpening = view.opening;
  // The end of the campaign is not "before the mission": there is no mission
  // after it, and a banner saying one is about to start is the opposite of what
  // is happening. It keeps the film's own title and loses the label above it;
  // the skip control and the progress hairline stay, because they are about the
  // film, not about a mission.
  const isCampaignEnd = view.missionId === CAMPAIGN_END_FILM_ID;
  // The title card belongs to the opening of the film and gets out of the way.
  // The opening film has its own card at the end instead.
  // A recording carries its own title in the picture, so the overlay's card
  // would print it a second time on top.
  const showTitle = !view.video && !isOpening && view.elapsed < 3.2;
  const bar = 'absolute inset-x-0 bg-black';

  return (
    <div className="absolute inset-0 z-40 select-none" data-cinematic data-film={view.filmId}>
      {/* Bars. The picture is the city, so the frame is made of what is missing. */}
      <div className={`${bar} top-0 h-[9vh] min-h-[42px] transition-[height] duration-700 ease-out`} />
      <div className={`${bar} bottom-0 h-[14vh] min-h-[68px] transition-[height] duration-700 ease-out`} />

      {/* Nothing underneath is reachable while the film runs. */}
      <div className="absolute inset-0" data-cinematic-blocker />

      {/* The opening film's title, on the beat the film names. The logo is the
          game's own file, the same one the intro screen draws. It sits on its own
          ground: the last shot holds a lit shopfront, and a mark laid straight
          over a bright sign reads as neither. */}
      {isOpening && view.titleCard && (
        <>
          <div
            className="absolute inset-x-0 bottom-0 h-[88%] bg-gradient-to-t from-black/92 via-black/70 to-transparent pointer-events-none"
            data-opening-scrim
          />
          <div
            className="absolute inset-x-0 bottom-[13vh] flex flex-col items-center gap-3 px-6 text-center pointer-events-none"
            data-opening-title
          >
            <img
              src={`${import.meta.env.BASE_URL}logo.png`}
              alt=""
              className="h-24 sm:h-28 md:h-32 w-auto drop-shadow-[0_8px_28px_rgba(0,0,0,0.9)]"
            />
            <div className="text-2xl sm:text-3xl md:text-4xl font-bold text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
              {title}
            </div>
          </div>
        </>
      )}

      {showTitle && (
        <div className="absolute inset-x-0 top-[12vh] flex justify-center pointer-events-none">
          <div className="px-4 py-2 text-center">
            {!isCampaignEnd && (
              <div className="text-[11px] tracking-[0.35em] text-amber-300/80 font-hud uppercase">
                {language === 'ar' ? 'قبل المهمة' : 'Before the mission'}
              </div>
            )}
            <div
              className={`${isCampaignEnd ? '' : 'mt-1 '}text-xl sm:text-2xl font-bold text-white/95 drop-shadow`}
            >
              {title}
            </div>
          </div>
        </div>
      )}

      {/* The line being said. Same shape as the HUD's subtitle box, bigger. */}
      <div className="absolute inset-x-0 bottom-[15vh] flex justify-center px-4 pointer-events-none">
        {view.line && !view.video && (
          <div className="max-w-[min(34rem,88vw)] px-4 py-2 rounded-lg bg-neutral-950/90 border border-white/15 text-center shadow-2xl">
            <span className="text-xs sm:text-sm font-bold" style={{ color: view.line.color }}>
              {speakerName(view.line.speaker, language)}:{' '}
            </span>
            <span className="text-sm sm:text-base text-white font-medium leading-relaxed">{view.line.text}</span>
          </div>
        )}
      </div>

      {/* The wait, said honestly.
          A film fetched on demand has a beat the scene runner never had. It is
          drawn as what it is, and the mission does not start behind it: the
          finished event is only fired when the film plays, is skipped, or fails
          to load. A determinate bar would sit at zero while the server answers,
          so until there is real progress the dot is what moves. */}
      {view.loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-black px-6 text-center pointer-events-none">
          <div className="text-sm sm:text-lg font-bold text-white/95">{title}</div>
          <div className="text-[11px] sm:text-xs text-neutral-300">{text.loading}</div>
          {view.loading.progress > 0.01 ? (
            <div className="h-1 w-40 overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full bg-amber-300 transition-[width] duration-300"
                style={{ width: `${Math.round(view.loading.progress * 100)}%` }}
              />
            </div>
          ) : (
            <div className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-pulse" />
          )}
        </div>
      )}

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
