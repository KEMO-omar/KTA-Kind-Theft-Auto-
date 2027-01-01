/**
 * How much police heat a crime is worth, and how fast it cools.
 *
 * Kareem's report: "اللعبة بتوصل خمس نجوم في ثانية". The old table was the
 * reason. A single bullet into a police car added 75 heat, the five-star line
 * was 650, and nothing ever took heat away - so nine SMG bullets (under a
 * second of fire) reached a full five-star lockdown, and so did five dead cops.
 *
 * Three things changed:
 *
 * 1. Every event is worth less, and the ones that repeat per frame or per
 *    bullet are worth a fraction of what they were.
 * 2. A repeated kind of crime is gated (see HEAT_SOURCE_COOLDOWN): a burst of
 *    bullets into the same car cannot add heat on every single bullet.
 * 3. Heat cools when the player stops committing crimes (COOL_PER_SECOND after
 *    QUIET_BEFORE_COOLING seconds), so a full lockdown needs a run of mayhem
 *    rather than one button press.
 *
 * With these numbers a five-star chase is roughly ten dead officers, or about
 * forty-five seconds of continuous fire into police cars, or a couple of dozen
 * civilians - and it falls apart again if he stops.
 */
export const HEAT = {
  /** Taking a civilian's car out of traffic. */
  stealCar: 40,
  /** A tank shell. */
  tankShell: 30,
  /** A helicopter's gun run. */
  heliGun: 8,
  /** Firing the RPG itself (the blast adds its own damage heat). */
  rpgShot: 30,
  /** Killing an officer. */
  killPolice: 70,
  /** Killing a civilian. */
  killCivilian: 45,
  /** Wounding an officer without dropping him. */
  hitPolice: 12,
  /** Shoving a civilian. */
  hitCivilian: 8,
  /** Wrecking a police cruiser. */
  destroyPoliceVehicle: 90,
  /** Wrecking an army tank. */
  destroyTank: 150,
  /** Wrecking a civilian car. */
  destroyCivilianVehicle: 45,
  /** Shooting down a police helicopter. */
  chopperDown: 150,
  /** A bullet into a helicopter. */
  hitChopper: 10,
  /** A bullet into a police car (gated, see HEAT_SOURCE_COOLDOWN). */
  bulletOnPoliceVehicle: 6,
  /** Ramming a police car. */
  ramPolice: 25,
  /** Ramming a civilian car. */
  ramCivilian: 18,
} as const;

/** Heat at which each star count starts. Index is the star count. */
export const STAR_HEAT = [0, 40, 120, 260, 440, 700] as const;

export function starsForHeat(heat: number): number {
  let stars = 0;
  for (let i = 1; i < STAR_HEAT.length; i++) if (heat >= STAR_HEAT[i]) stars = i;
  return stars;
}

/** The least heat that can be standing behind a given star count. */
export function heatFloorForStars(stars: number): number {
  return STAR_HEAT[Math.max(0, Math.min(5, stars))];
}

/**
 * Seconds before the same kind of crime can add heat again. A source with no
 * entry here is uncapped: a kill is a kill, there is no way to farm it faster
 * than the officers arrive.
 */
export const HEAT_SOURCE_COOLDOWN: Record<string, number> = {
  bulletOnPoliceVehicle: 0.4,
  hitChopper: 0.35,
  heliGun: 0.5,
  ram: 0.6,
  hitPolice: 0.35,
  hitCivilian: 0.5,
};

/** Seconds of quiet before heat starts coming off. */
export const QUIET_BEFORE_COOLING = 3.5;
/** Heat lost per second once quiet. */
export const COOL_PER_SECOND = 12;
