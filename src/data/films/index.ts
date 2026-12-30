import type { FilmDefinition } from '../../cinema/timeline';
import { MISSION_09_NAME_IN_FILE_FILM } from './mission09NameInFile';

/**
 * The film registry: which mission opens with which film.
 *
 * A film is written as a definition and registered here by mission id. The
 * engine asks this file one question — "is there a film before this mission?" —
 * and plays it if there is. Missions with no entry behave exactly as they did
 * before this existed, which is how the other eleven get added one at a time
 * without touching the engine again.
 *
 * Twelve films plus an intro is the plan. One is written (mission 9, the
 * pilot); the rest wait for the city, as the spec says they must.
 */

const FILMS: FilmDefinition[] = [MISSION_09_NAME_IN_FILE_FILM];

/**
 * Whether a player may cut a film short.
 *
 * OPEN, and Kareem's to answer: he was asked and has not said. `false` draws no
 * skip control anywhere and nothing in the game can call it. Turning it on is
 * this line plus nothing else — the overlay already draws the button, and the
 * runner already has `skip()`.
 */
export const FILM_CAN_BE_SKIPPED = false;

/**
 * Whether a film plays again when a mission is picked up from a save.
 *
 * OPEN, and Kareem's to answer: what a reload in the middle of a film does.
 * `false` means a reload puts the player back in the mission with no film —
 * the film belongs to the moment a mission starts, and a resume is not a start.
 * `true` would replay the film from the top on every reload. Either way the
 * ordering rule holds: the mission does not start until the film says it is
 * over.
 */
export const FILM_ON_RESUME = false;

/**
 * The film for a mission, if one is written.
 *
 * `storyChapter` matters for the story ring: the same ring starts chapter 1, 2
 * and 3, and a film that belongs to one of them says so. A film with no chapter
 * belongs to the mission whatever chapter it is in.
 */
export function filmDefinitionForMission(missionId: string, storyChapter?: number): FilmDefinition | null {
  return (
    FILMS.find(
      (film) =>
        film.missionId === missionId &&
        (film.storyChapter === undefined || film.storyChapter === storyChapter),
    ) ?? null
  );
}

export function registeredFilmMissions(): string[] {
  return FILMS.map((film) => film.missionId);
}
