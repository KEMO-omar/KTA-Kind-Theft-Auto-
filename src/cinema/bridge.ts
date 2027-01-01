/**
 * The wire between a running film and the screen.
 *
 * Same shape as `dialogue/bridge.ts`, for the same reason: the engine plays the
 * film in 3D and must not import React, and the overlay draws it and must not
 * import the engine. One store, one subscription, one view object.
 *
 * The overlay reads three things and nothing else: the film's title, the line
 * being said, and whether control is locked. Everything else a film needs
 * (camera, cast, music) stays inside the engine.
 */

export interface CinemaLineView {
  speaker: string;
  text: string;
  color: string;
}

export interface CinemaView {
  filmId: string;
  missionId: string;
  title: { en: string; ar: string };
  /** True while the player's controls are taken away. */
  locked: boolean;
  line: CinemaLineView | null;
  /** 0..1 through the film, for the hairline under the picture. */
  progress: number;
  /**
   * Whether a skip control may be drawn. Kareem has not decided whether a film
   * can be skipped, so this stays false; flipping it in the film registry is the
   * whole change.
   */
  canSkip: boolean;
  /** Film seconds played, and how long the film runs. Shown in the debug frame. */
  elapsed: number;
  duration: number;
  /**
   * Whether the film wants its title card drawn now.
   *
   * The card at the top of a film is the overlay's own; this is the film asking
   * for one on a named beat (`events: [{ at, name: 'title' }]` in a scene file),
   * which is how the opening film ends. Once asked for, it stays up.
   */
  titleCard: boolean;
  /**
   * True for the opening film: the one that plays before the game, not in front
   * of a mission. It is drawn differently - no "before the mission" card at the
   * top - and it is the only film whose title is its last beat.
   */
  opening: boolean;
  /**
   * True when the film is a recording rather than a scene played live.
   *
   * The overlay needs this for one reason: a recording has its lines and its
   * title already in the picture, so drawing the line box over it would print
   * every word twice. Decided from the manifest, never passed in by hand.
   */
  video: boolean;
  /**
   * The film is being fetched, and has not arrived yet.
   *
   * A film that streams on demand has a beat the scene runner never had: the
   * wait. It is drawn as what it is, and the mission does not start behind it.
   */
  loading: { filmId: string; title: { en: string; ar: string }; progress: number } | null;
}

let current: CinemaView | null = null;
let skipHandler: (() => void) | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

/** Called by the engine when a film starts. */
export function openCinema(view: CinemaView, onSkip?: () => void) {
  current = view;
  skipHandler = onSkip ?? null;
  notify();
}

/** Called by the engine every frame with the clock, and whenever the line changes. */
export function patchCinema(patch: Partial<CinemaView>) {
  if (!current) return;
  current = { ...current, ...patch };
  notify();
}

/** Called by the engine when the film is over, before the mission starts. */
export function closeCinema() {
  if (!current) return;
  current = null;
  skipHandler = null;
  notify();
}

export function currentCinema(): CinemaView | null {
  return current;
}

export function subscribeCinema(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The overlay's skip button, when one is drawn. No-op unless a film is running. */
export function requestSkipCinema() {
  skipHandler?.();
}
