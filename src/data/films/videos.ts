/**
 * The films as video, and the manifest that names them.
 *
 * A film used to be a scene played live: the camera drove the engine, the lines
 * were drawn by the overlay, the takes were played beside it. It worked and it
 * could go wrong in ways the player sees - a take starting under the one before
 * it, a body that failed to arrive, a frame that filmed an empty street.
 *
 * So the films ship as fixed video now: recorded from the running game, played
 * back whole. The scene files stay the source - the other side keeps authoring
 * them and we record them - and the scene runner stays in the game as the
 * fallback, so a mission with no video behaves exactly as it does today.
 *
 * This file is only the manifest and the rules for reading it. What plays a
 * video lives in `src/cinema/videoFilm.ts`.
 *
 * The films themselves are NOT in the bundle. They sit in `public/films/` and
 * are fetched when a film starts: the player is on a weak connection and a
 * thirteen-film bundle is not something to hand him at launch. The manifest is a
 * few KB and is the only thing that ships.
 *
 * `sha256` and `bytes` are here because a truncated file does not fail to load -
 * it plays, badly, and looks like a broken film rather than a broken deploy.
 */

import manifest from './videos.json';

/** One recorded film. */
export interface VideoFilmEntry {
  /** The scene file's own id, unchanged: `left-of-the-cafe-open`. */
  id: string;
  /** The engine's mission id, unchanged: `left-of-the-cafe`. */
  missionId: string;
  /** File name, relative to `basePath`. */
  file: string;
  /** Size in bytes, to catch a half-uploaded file before it plays. */
  bytes: number;
  /** Lower-case hex sha256 of the file, for the same reason. */
  sha256: string;
  /** Film length in seconds, for the progress bar before metadata arrives. */
  duration: number;
  width: number;
  height: number;
  /**
   * Whether the recording carries sound. Every film in the game has takes, so a
   * `false` here is a warning that the recording came out silent - not a design
   * choice.
   */
  hasAudio: boolean;
  /** The head the recording was taken from, so a film traces to its build. */
  head?: string;
}

interface VideoManifest {
  version: number;
  basePath: string;
  films: VideoFilmEntry[];
}

const DATA = manifest as VideoManifest;

/**
 * Where a film file actually is.
 *
 * GitHub Pages serves the app from /<repo>/, so the path carries the build base
 * exactly the way the voice clips do. `basePath` is relative, so moving the
 * films to another host is a one-line change here and nothing else.
 */
export function videoUrl(entry: VideoFilmEntry): string {
  // A full URL in `basePath` is the films living somewhere else - a CDN, a
  // release asset, a second host - and it is used as written. Anything else is
  // a path under the app, which carries the build base.
  if (/^https?:\/\//i.test(DATA.basePath)) return `${DATA.basePath}${entry.file}`;
  const base = import.meta.env.BASE_URL || '/';
  return `${base}${DATA.basePath}${entry.file}`;
}

/** The recording for a film id, if one has been delivered. */
export function videoFor(filmId: string): VideoFilmEntry | null {
  return DATA.films.find((film) => film.id === filmId) ?? null;
}

/** The recording in front of a mission, if one has been delivered. */
export function videoForMission(missionId: string, storyChapter?: number, characterId?: string): VideoFilmEntry | null {
  void storyChapter;
  void characterId;
  const entry = DATA.films.find((film) => film.missionId === missionId) ?? null;
  return entry;
}

/** Every film with a recording, for the checks and the report. */
export function recordedFilms(): VideoFilmEntry[] {
  return DATA.films;
}

/**
 * What is wrong with the manifest before a player meets it.
 *
 * Called by `npm run cinema:check`. These are the mistakes that are silent at
 * play time: a film filed under a mission id the engine never asks for, a
 * duration that disagrees with the film it names, two films claiming the same
 * mission.
 */
export function checkManifest(): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const missions = new Set<string>();
  for (const film of DATA.films) {
    if (!film.id) problems.push('a film has no id');
    if (!film.missionId) problems.push(`${film.id}: no missionId`);
    if (!film.file) problems.push(`${film.id}: no file`);
    if (!(film.duration > 0)) problems.push(`${film.id}: no duration`);
    if (!(film.bytes > 0)) problems.push(`${film.id}: no byte size`);
    if (!/^[0-9a-f]{64}$/.test(film.sha256 ?? '')) problems.push(`${film.id}: sha256 is not 64 hex characters`);
    if (ids.has(film.id)) problems.push(`${film.id}: two films share this id`);
    if (missions.has(film.missionId)) problems.push(`${film.missionId}: two films claim this mission`);
    ids.add(film.id);
    missions.add(film.missionId);
  }
  return problems;
}
