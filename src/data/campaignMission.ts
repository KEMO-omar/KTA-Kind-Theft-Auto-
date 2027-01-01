import type { CharacterId, MissionInfo, VehicleKind } from '../types/game';
import type { ScriptLine } from './voiceLines';

/**
 * A campaign mission in the shape the engine needs to run it.
 *
 * These play as recorded scenes, the same way mission 9 does: the player stands
 * at the spot, the lines play in order, and the mission is complete when the
 * last line lands. Nothing here adds a new mission type to the engine.
 */
export interface CampaignMission {
  /** Mission id, the same string the city spot and engine.startMission use. */
  id: string;
  title: { en: string; ar: string };
  /**
   * Where the scene happens, shown above the title in the dialogue box.
   *
   * It lives here, on the mission, and not in the dialogue code, because the
   * mission document already says where every mission takes place and that is
   * the only place it can be kept true. A mission without one simply has no
   * place line: the box falls back to the title alone.
   */
  place?: { en: string; ar: string };
  objective: { en: string; ar: string };
  /** Cash paid by completeMission(). 0 is a real value, not a missing one. */
  rewardCash: number;
  /** Seconds on the clock; 0 means no timer, like mission 9. */
  timeLeft: number;
  /** The ring in the world, and the prompt shown before the mission starts. */
  spot: CampaignSpot;
  /** Story cast to stand in the scene, wearing their own clothes. */
  cast: CampaignCast[] | ((ctx: CampaignContext) => CampaignCast[]);
  /** The lines, in play order. */
  lines: (ctx: CampaignContext) => ScriptLine[];
  /**
   * What the player does once the scene has played. Without this a campaign
   * mission is only a scene, which is how 10-12 shipped at first.
   *
   * A mission whose two paths fight differently (mission 2: the fight on Kimo's
   * route, the timed hack on Abqarino's) returns the fight for the character the
   * run started as. The engine resolves it once, at mission start, and keeps it.
   */
  gameplay?: CampaignGameplay | ((ctx: CampaignContext) => CampaignGameplay);
}

/** The fight that follows a campaign scene, run with the engine's own machinery. */
export interface CampaignGameplay {
  /** Shown as the objective once the scene ends. */
  objective: { en: string; ar: string };
  /**
   * The noun the objective counter prints over the play area, when the stage
   * counts something the engine's own defaults do not name well: «ملف» for a
   * folder, «العصابة» for a crew, «المواقع» for a run of places.
   */
  counterLabel?: { en: string; ar: string };
  /**
   * Armed hostiles to take down, placed around a point in the world.
   *
   * `y` is the height they stand at: a roof fight has to spawn on the deck, not
   * on the pavement eight metres under it, and the walker settles a spawn on the
   * surface it is given. `stationed` keeps them where the mission put them, so a
   * crew on a roof does not wander off the edge. `fire` makes them shoot back;
   * campaign guards have never fired, so it is opt-in per mission rather than a
   * change to every fight already in the campaign.
   */
  hostiles?: {
    count: number;
    x: number;
    z: number;
    spread: number;
    y?: number;
    stationed?: boolean;
    fire?: boolean;
  };
  /** Or: a place the player has to get to before the clock runs out. */
  reach?: { x: number; z: number; y?: number; radius?: number };
  /**
  /**
   * Or: places to touch in this order, before `reach`. Each one is the next
   * objective and the ones after it stay dark until it is reached, so the
   * order cannot be taken out of turn.
   */
  checkpoints?: CampaignCheckpoint[];
  /**
   * Hold the clock until the first checkpoint instead of starting it with the
   * fight. The mission that says "ninety seconds from the first checkpoint"
   * needs the clock to start where the document says it starts.
   */
  clockFromFirstCheckpoint?: boolean;
  /**
   * The vehicle the run is made in. It is put in the world when the fight
   * starts, and losing it (blown up) fails the mission.
   */
  deliveryVehicle?: CampaignDeliveryVehicle;
  /**
   * Or: people to talk to. Each one changes state when the player reaches him;
   * the mission counts them down and ends when all of them are done.
   */
  witnesses?: CampaignWitness[];
  /**
   * Or: a place the player has to hold, on foot, for a stretch of time.
   *
   * Mission 2's Abqarino route is written as «متضربش. الهاك إن حد يفضل واقف»:
   * three minutes standing at the car while the line opens, with no fight at
   * all. The clock only runs while he is inside the radius; stepping out stops
   * it where it stands rather than starting it again, so a player who wanders
   * off loses the time he spent walking, not the whole attempt.
   */
  hold?: { x: number; z: number; radius: number; seconds: number };
  /** Seconds on the clock once the fight starts; 0 means no clock. */
  timeLimit?: number;
  /** Said on the banner when the fight starts. */
  startBanner?: { en: string; ar: string };
  /**
   * What happens when this stage is done, instead of the mission ending.
   *
   * A mission written as scene, fight, scene, run, scene is one mission, not
   * three: `then` is the next stage. Its `scene` plays first, then `play` starts,
   * and a stage with no `play` ends the mission after its scene. `wantedStars`
   * is put on the player at the moment the stage ends - mission 8's three stars
   * arrive when the bag is lifted, which is exactly where the escape begins.
   */
  then?: { scene?: ScriptLine[]; play?: CampaignGameplay; wantedStars?: number };
}

/** One place in a run's checkpoint sequence. */
export interface CampaignCheckpoint {
  x: number;
  z: number;
  /** How close counts as reached. The engine's own default is 4.5 m. */
  radius?: number;
}

/** The vehicle a delivery run is watched on. */
export interface CampaignDeliveryVehicle {
  kind: VehicleKind;
  x: number;
  z: number;
  yaw?: number;
  color?: number;
}

/**
 * Someone the player has to get to, and what he does about it.
 *
 * A witness who is reached is `heard`. A witness with `runs` bolts the moment
 * the player comes inside his sight radius, and is `fled` from then on: the
 * mission's own line says to leave him and carry on, so a runner is finished,
 * not failed. A witness who is killed counts as finished too - there is nobody
 * left to ask, and the run must not become unwinnable.
 */
export interface CampaignWitness {
  /** Stable key for the state record and for tests. */
  key: string;
  x: number;
  z: number;
  /** How close the player has to get for him to answer. Default 2.6 m. */
  radius?: number;
  /** He runs instead of waiting to be asked. */
  runs?: boolean;
  /** How close the player has to be for him to bolt. Only read with `runs`. */
  sightRadius?: number;
}

/** What a witness has done so far. */
export type CampaignWitnessState = 'waiting' | 'heard' | 'fled';

export interface CampaignContext {
  characterId: CharacterId;
}

export interface CampaignSpot {
  id: string;
  title: { en: string; ar: string };
  description: { en: string; ar: string };
  x: number;
  z: number;
  /**
   * Height of the ring, for a mission that starts on a roof. The ring is drawn
   * here, and the mission only starts when the player is at this height too:
   * without that, a ring on a roof starts from the room eight metres under it.
   */
  y?: number;
  reward: number;
  color: number;
}

export interface CampaignCast {
  /** A key from CHARACTER_LOOKS. */
  key: string;
  x: number;
  z: number;
  /** Height he stands at, for a scene that plays on a roof. Ground by default. */
  y?: number;
  yaw: number;
}

/** The MissionInfo the HUD shows, with the scene length as the total. */
export function campaignMissionInfo(mission: CampaignMission, lines: ScriptLine[]): MissionInfo {
  // The counter is objectives, never dialogue: a player reading "1 / 53" thinks
  // there are 53 things to do. One objective per mission unless the mission
  // itself counts something (guards, checkpoints) and overrides it.
  void lines;
  return {
    id: mission.id,
    title: mission.title,
    objective: mission.objective,
    progress: 0,
    total: 1,
    // A scene is one thing to get through, and the counter at the top of the
    // screen says so until the mission's own gameplay replaces it with what it
    // actually counts.
    counterLabel: { en: 'Goal', ar: 'الهدف' },
    timeLeft: mission.timeLeft,
    rewardCash: mission.rewardCash,
  };
}

/**
 * Line helpers. A line with no recorded take is text only, and the scene holds
 * it for a readable moment, exactly like a Kimo or Abqarino line.
 */
// Kimo's 122 takes are in the build at /audio/voices/takes/kimo_###.mp3, and
// the line number is the script line number. Passing it is what makes him
// audible: without a take the line is text only, which is why the café opening
// played with Abqarino alone while the same words had both voices in the film.
export const kimo = (text: string, line?: number): ScriptLine => ({
  speaker: 'kimo',
  text,
  ...(line === undefined ? {} : { voice: { character: 'kimo' as const, line } }),
});
// Abqarino's 206 takes are in the repo as abqarino_L001..L206 and mapped to
// their scripted lines in public/audio/voices/abqarino-take-map.csv, so each
// line carries the take it was recorded as. No counter: the archive numbers
// the whole campaign, not one scene.
export const abq = (text: string, line?: number): ScriptLine => ({
  speaker: 'abqarino',
  text,
  ...(line === undefined ? {} : { voice: { character: 'abqarino' as const, line } }),
});
// The neighbourhood grocer, mission 5: no recorded takes, text only.
export const grocer = (text: string): ScriptLine => ({ speaker: 'grocer', text });
// The Counsellor's L01 to L19 are recorded takes written with explicit numbers
// elsewhere; the lines in these scenes carry on from 20, numbered in the order
// the scene is written, so each one plays the take it was recorded as.
let mostasharLine = 19;
export const mostashar = (text: string, line?: number): ScriptLine => {
  mostasharLine = line ?? mostasharLine + 1;
  return { speaker: 'mostashar', text, voice: { character: 'mostashar', line: mostasharLine } };
};
// Asila's mission-12 takes arrived as aseela_001 to aseela_012, in script order,
// so the helper numbers them as the scene is written rather than at each call.
let aseelaLine = 0;
export const aseela = (text: string, line?: number): ScriptLine => {
  aseelaLine = line ?? aseelaLine + 1;
  return { speaker: 'aseela', text, voice: { character: 'aseela', line: aseelaLine } };
};
// Abdel Ghaffar's L01 to L07 are already recorded, so these carry on from 8.
let selimLine = 7;
export const selim = (text: string, line?: number): ScriptLine => {
  selimLine = line ?? selimLine + 1;
  return { speaker: 'selim', text, voice: { character: 'selim', line: selimLine } };
};
