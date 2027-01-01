import type { FilmDefinition } from '../../cinema/timeline';
import { CAMPAIGN_END_FILM_ID } from '../campaign';
import { MISSION_09_NAME_IN_FILE_FILM } from './mission09NameInFile';
import { filmFromScene, type SceneFile } from './sceneFormat';

/**
 * The film registry: which mission opens with which film.
 *
 * Two ways in, and both end at the same runner:
 *
 * 1. A scene file. Every `.json` in `src/data/films/scenes/` is picked up here
 *    automatically — the campaign scenes come from the other side in that shape,
 *    and wiring one is dropping the file in. No code, no import, nothing in the
 *    engine.
 * 2. A definition written in TypeScript, for a film that needs something the
 *    scene format does not describe yet. `mission09NameInFile.ts` is the example.
 *
 * A mission with no entry behaves exactly as it did before this existed.
 */

const SCENE_FILES = import.meta.glob<SceneFile>('./scenes/*.json', { eager: true, import: 'default' });

const FILMS: FilmDefinition[] = [
  ...Object.entries(SCENE_FILES)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, scene]) => filmFromScene(scene)),
  // Written in code rather than delivered as data: the pilot, and the worked
  // example the film writers copy.
  MISSION_09_NAME_IN_FILE_FILM,
];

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
 * than skipping it. `true` would replay from the top instead. Either way the
 * ordering rule holds: the mission does not start until the film says it is over.
 */
export const FILM_ON_RESUME = false;

/**
 * The film for a mission, if one is wired.
 *
 * `storyChapter` matters for the story ring: the same ring starts chapter 1, 2
 * and 3, and a film that belongs to one of them says so. A film with no chapter
 * belongs to the mission whatever chapter it is in.
 */
export function filmDefinitionForMission(
  missionId: string,
  storyChapter?: number,
  characterId?: string,
): FilmDefinition | null {
  return (
    FILMS.find(
      (film) =>
        film.missionId === missionId &&
        (film.storyChapter === undefined || film.storyChapter === storyChapter) &&
        // A scene that names a character belongs to that route only. There is no
        // fallback to another character's film: a route with no film gets no
        // film, and the mission's own opening runs instead.
        (film.character === undefined || film.character === characterId),
    ) ?? null
  );
}

/**
 * The film that closes the campaign, if one has been delivered.
 *
 * Not a mission: nothing in the mission table carries this id, and nothing may
 * start it from a ring. It plays from exactly one place - the end of the
 * campaign, after the last line of mission 12 and before the campaign-complete
 * card - and it is found by id like the opening, so dropping
 * `campaign-end.json` into `scenes/` wires it and nothing else has to change.
 *
 * It takes the same chapter and character filters as a mission film: a cut that
 * names a chapter or a route plays for that one, and one that names neither
 * plays for whoever finished the story.
 */
export function campaignEndFilm(storyChapter?: number, characterId?: string): FilmDefinition | null {
  // The contract for the scene file that fills this slot - the missionId that is
  // the key, the filters, what may be cast, and what the runner refuses - is
  // written out in `src/cinema/README.md`, section 8.
  return filmDefinitionForMission(CAMPAIGN_END_FILM_ID, storyChapter, characterId);
}

/** Every mission that has a film wired, for the report and for the checks. */
export function wiredMissions(): string[] {
  return FILMS.map((film) => film.missionId);
}

/** The scene files as they were read, for `npm run cinema:check`. */
export function sceneFiles(): SceneFile[] {
  return Object.values(SCENE_FILES);
}
