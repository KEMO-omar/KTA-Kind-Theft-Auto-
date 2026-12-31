/**
 * The opening film: the one that plays once, after the character is picked and
 * before the player is let into the world.
 *
 * It is a film like any other — same scene format, same runner, same overlay —
 * and it is a scene file like any other: `src/data/films/scenes/`. What is
 * different is how it is found. A mission film is found by the mission that
 * starts it; the opening has no mission, so it is named here, by id.
 *
 * Naming it rather than picking up "whatever is filed under the opening's
 * mission id" is deliberate. The reference document ships a worked example that
 * shares that mission id, and a scene dropped in by mistake would otherwise play
 * as the opening of the game with nothing anywhere saying so. One id, one file,
 * and a new opening scene is one line here.
 */

import type { FilmDefinition } from '../../cinema/timeline';
import { sceneFiles } from './index';
import { filmFromScene } from './sceneFormat';

/** The scene file's own id: `id` in `src/data/films/scenes/00-opening-boot.json`. */
export const OPENING_FILM_ID = 'opening-boot';

/**
 * The opening film, if this run has one for this character.
 *
 * A scene that names a character only plays for that character; a scene that
 * names none plays for whoever was picked.
 */
export function openingFilmFor(characterId?: string): FilmDefinition | null {
  const scene = sceneFiles().find((file) => file.id === OPENING_FILM_ID);
  if (!scene) return null;
  if (scene.character !== undefined && scene.character !== characterId) return null;
  return filmFromScene(scene);
}
