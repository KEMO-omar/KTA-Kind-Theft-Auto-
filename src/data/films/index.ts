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
 * Decided by Kareem, 30 December 2026: yes. A player who has seen a film twice
 * should not be held through it a third time. The overlay draws the skip control
 * and the runner ends the film on it, which fires the same finished event a full
 * play does — so a skipped film still starts its mission, in the same order.
 */
export const FILM_CAN_BE_SKIPPED = true;

/**
 * Whether a film plays again when a mission is picked up from a save.
 *
 * Decided by Kareem, 30 December 2026: no. A reload puts the player back in the
 * mission with no film — replaying twenty-two seconds on every reload is worse
 * than skipping it, and the film belongs to the moment a mission starts, not to
 * a resume. `true` would replay from the top instead. Either way the ordering
 * rule holds: the mission does not start until the film says it is over.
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
