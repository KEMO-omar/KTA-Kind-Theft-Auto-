import { DEFAULT_VISION, type VisionConfig } from '../game/stealth';

/**
 * Mission 9 — «اسم في ملف» — the stealth half.
 *
 * The scene is written and recorded and lives in `src/dialogue/scripts`; it is
 * not repeated here. This file is the shape of the attempt around it: where the
 * officers walk, where the alarm lives, where the file is, where the player is
 * put back when it goes wrong, and how long the way out is.
 *
 * The order is the writing's, not the design's: the file is in Kimo's hand
 * before the officer walks in («الملف في إيدي» comes before Tamer's first
 * line), and the ceiling alarm counts through the whole conversation without
 * ringing («بيعد. مش بيرن»). So the theft happens, then the scene, then the way
 * out. Nothing here moves a line.
 */

export interface PatrolSpec {
  /** Waypoints in world space, walked in order and then again. */
  points: Array<{ x: number; z: number }>;
  speed: number;
  waitAt: number;
}

export interface StealthGuardSpec {
  key: string;
  x: number;
  z: number;
  yaw: number;
  patrol?: PatrolSpec;
  vision?: Partial<VisionConfig>;
}

export interface Mission09Spec {
  /** Where the player is put back when the alarm rings on the way in. */
  checkpointIn: { x: number; z: number; yaw: number };
  /** And on the way out: the office door, so the scene is never replayed. */
  checkpointOut: { x: number; z: number; yaw: number };
  /** The car, once the file is out of the building. */
  exit: { x: number; z: number; radius: number };
  /** The drawer the file is in, from `office.ts`. */
  file: { x: number; y: number; z: number };
  /** How close the player has to be to take it. */
  fileRadius: number;
  /** The way out, in seconds. Abqarino's own number: «عندك دقيقتين». */
  escapeSeconds: number;
  /** A closer camera than the city's, for a room this size. */
  camera: { trail: number; height: number };
  guards: StealthGuardSpec[];
  objective: {
    steal: { en: string; ar: string };
    escape: { en: string; ar: string };
  };
  banners: {
    spotted: { en: string; ar: string };
    alarm: { en: string; ar: string };
    taken: { en: string; ar: string };
    outOfTime: { en: string; ar: string };
  };
}

/** The hall, the door, and the office: the three places that matter. */
export const MISSION_09: Mission09Spec = {
  // Outside the HQ's front door, on the pavement, facing it.
  checkpointIn: { x: -28, z: 74.5, yaw: Math.PI },
  // Just inside the office door, facing the desk.
  checkpointOut: { x: -34.4, z: 90.6, yaw: -Math.PI / 2 },
  // Abqarino's car, parked on the corner the scene talks about.
  exit: { x: -24.5, z: 71.5, radius: 3.2 },
  // The drawer in `office.ts`: desk at (-37.2, 95.8), file on the desk.
  file: { x: -37.1, y: 1.24, z: 95.85 },
  fileRadius: 2.2,
  escapeSeconds: 120,
  camera: { trail: 3.2, height: 1.85 },
  guards: [
    // The duty officer in the hall: walks the length of the counter and back,
    // pausing at the office end, which is what makes the door a decision.
    {
      key: 'hall',
      x: -28,
      z: 88,
      yaw: 0,
      patrol: {
        points: [
          { x: -28, z: 86 },
          { x: -28, z: 96.5 },
        ],
        speed: 1.15,
        waitAt: 2.4,
      },
      vision: { range: 12, halfAngle: Math.PI / 7 },
    },
    // The one outside, on the pavement, walking past the door and looking at it.
    {
      key: 'street',
      x: -33,
      z: 74.5,
      yaw: Math.PI / 2,
      patrol: {
        points: [
          { x: -34, z: 74.5 },
          { x: -22, z: 74.5 },
        ],
        speed: 1.0,
        waitAt: 3.0,
      },
      vision: { range: 13, halfAngle: Math.PI / 6.5 },
    },
    // Inside the office, in the far corner by the shelf, facing the door. He
    // used to stand behind the desk, which put him inside the follow camera
    // whenever the player faced the drawer - a head in the near plane.
    {
      key: 'office',
      x: -39.4,
      z: 98.2,
      yaw: Math.PI / 2.2,
      vision: { range: 7, halfAngle: Math.PI / 6 },
    },
  ],
  objective: {
    steal: {
      en: "Get into the officer's office and take the file",
      ar: 'ادخل مكتب المأمور وخد الملف',
    },
    escape: {
      en: 'Get out and reach the marker by Abqarino’s car',
      ar: 'اطلع بره ووصل للعلامة جنب عربية عبقرينو',
    },
  },
  banners: {
    spotted: { en: 'He saw you. Back to the door.', ar: 'شافك. ارجع للباب.' },
    alarm: { en: 'The alarm rang. Back to the door.', ar: 'الإنذار رن. ارجع للباب.' },
    taken: { en: 'The file is yours. Get out.', ar: 'الملف في إيدك. اطلع بره.' },
    outOfTime: { en: 'Two minutes gone. Back to the office door.', ar: 'الدقيقتين خلصوا. ارجع لباب المكتب.' },
  },
};

/** A guard's vision, with the mission's overrides on top of the default. */
export function guardVision(spec: StealthGuardSpec): VisionConfig {
  return { ...DEFAULT_VISION, ...(spec.vision ?? {}) };
}
