import { face, hold, orbit, pullBack, pushIn } from '../../cinema/camera';
import type { FilmDefinition, FilmLine } from '../../cinema/timeline';
import { MISSION_9_DIALOGUE } from '../../dialogue/scripts/mission09NameInFile';

/**
 * Mission 9's film — «اسم في ملف» — the pilot.
 *
 * Shot inside the officer's office the mission is played in, with the mission's
 * own cast: the officer behind the desk, Refa'i and Bilal on either side of him.
 * The lines are read out of `MISSION_9_DIALOGUE` rather than written again, so
 * the film says what the mission says. The officer's lines carry the takes the
 * script already points at (tamer L01-L07); Kimo's are text, which is the same
 * path as the 42 unrecorded lines and must not stall.
 *
 * Five shots: push in on the officer, hold on his face, pull back to the room,
 * orbit the desk, and settle wide on it.
 */

/** The office, from `office.ts` — the room the mission is played in. */
const ROOM = { floorY: 0.22 };
const DESK = { x: -37.2, z: 95.8 };

/** Where the three men stand, in metres, on that floor. */
const CAST = {
  tamer: { x: DESK.x, z: DESK.z + 1.8, yaw: Math.PI },
  rafai: { x: DESK.x + 1.4, z: DESK.z + 0.9, yaw: Math.PI },
  bilal: { x: DESK.x - 1.4, z: DESK.z + 0.9, yaw: Math.PI },
};

/** The mission's own lines, from the officer's first one onward. */
function openingLines(): FilmLine[] {
  const speakers = MISSION_9_DIALOGUE.nodes.filter((node) => node.who !== 'scene');
  const firstOfficer = speakers.findIndex((node) => node.who === 'tamer');
  const picked = speakers.slice(firstOfficer < 0 ? 0 : firstOfficer, (firstOfficer < 0 ? 0 : firstOfficer) + 6);
  return picked.map((node, index) => ({
    at: 0.9 + index * 3.6,
    speaker: node.who,
    text: node.ar,
    voice:
      typeof node.voice === 'number'
        ? { character: node.who as FilmLine['speaker'] as never, line: node.voice }
        : undefined,
  }));
}

export const MISSION_09_NAME_IN_FILE_FILM: FilmDefinition = {
  id: 'name-in-file-open',
  missionId: 'name-in-file',
  title: { en: 'A Name in a File', ar: 'اسم في ملف' },
  cast: [
    { key: 'tamer', x: CAST.tamer.x, z: CAST.tamer.z, yaw: CAST.tamer.yaw },
    // The cast key is the character's: `refai`. `rafai` is the speaker and
    // subtitle key and the voice-take id, and spawnStoryActor returns early on
    // a key CHARACTER_LOOKS does not have - so this entry spawned nobody and
    // the film framed an empty patch of street beside the officer.
    { key: 'refai', x: CAST.rafai.x, z: CAST.rafai.z, yaw: CAST.rafai.yaw },
    { key: 'bilal', x: CAST.bilal.x, z: CAST.bilal.z, yaw: CAST.bilal.yaw },
  ],
  write: (stage) => {
    const officer = stage.tamer?.pos ?? { x: CAST.tamer.x, y: ROOM.floorY, z: CAST.tamer.z };
    const desk = { x: DESK.x, y: ROOM.floorY, z: DESK.z };
    return {
      shots: [
        // 1. On the officer, from the door side, closing.
        pushIn('officer-in', 0, 4.2, { pos: officer }, {
          angle: Math.PI,
          fromDist: 5.6,
          toDist: 2.5,
          fromHeight: 2.1,
          toHeight: 1.62,
          fov: 44,
        }),
        // 2. His face, held.
        face('officer-face', 4.2, 2.4, { pos: officer }, {
          angle: Math.PI + 0.16,
          dist: 2.1,
          drift: 0.16,
          height: 1.72,
          fov: 36,
        }),
        // 3. Back off to the room: the desk, and the two men either side.
        pullBack('office', 6.6, 4.0, { pos: officer }, {
          angle: Math.PI + 0.1,
          fromDist: 2.3,
          toDist: 7.4,
          fromHeight: 1.6,
          toHeight: 3.4,
          fov: 54,
        }),
        // 4. Around the desk while they talk.
        orbit('around-the-desk', 10.6, 6.0, desk, {
          radius: 3.2,
          height: 2.5,
          fromAngle: Math.PI * 0.92,
          toAngle: Math.PI * 0.18,
          lookHeight: 1.5,
          fov: 50,
          steps: 6,
        }),
        // 5. Settle wide on the room and hold it until the film is over.
        hold('office-wide', 16.6, 4.4, { x: DESK.x + 0.4, y: 3.1, z: DESK.z - 3.6 }, desk, {
          fov: 48,
          shake: 0.02,
        }),
      ],
      lines: openingLines(),
      music: [{ at: 0, kind: 'swell' }],
      events: [
        { at: 4.2, name: 'on-the-officer' },
        { at: 10.6, name: 'around-the-desk' },
      ],
      tail: 1.0,
    };
  },
};
