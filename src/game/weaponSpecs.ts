import type { WeaponId } from '../types/game';

/**
 * What each weapon is for, in one table.
 *
 * Kareem's report was that the pistol out-gunned the machine gun and the rifle,
 * and the numbers behind it agree: the pistol did 26 a shot and the SMG 16, so
 * the small weapon hit harder per bullet than the "big" ones and every weapon
 * reached as far as its projectile had life. The classes are now separated on
 * three axes at once - damage per shot, rate of fire, and reach:
 *
 * - pistol: weakest and slowest, but accurate and the only one that is cheap to
 *   spam; the starting weapon, not a better rifle.
 * - smg: fast and suppressive, lowest damage per bullet, short reach and a wide
 *   cone, so it wins by volume at close range.
 * - shotgun: one burst up close, useless past about 25 m.
 * - rifle: hardest hitting single shot and the longest reach, on a slower
 *   cadence than the SMG.
 * - rpg: unchanged, an explosive.
 *
 * `range` is real: a projectile's flight time is range / speed, so a pistol
 * bullet dies at 55 m and a rifle bullet carries to 95 m.
 */
export interface GunSpec {
  /** Seconds between shots. */
  cd: number;
  /** Damage per projectile. */
  dmg: number;
  /** Projectile speed, m/s. */
  speed: number;
  /** How far the projectile can travel before it drops, in metres. */
  range: number;
  /** Cone half-width, radians. */
  spread: number;
  pellets: number;
  color: number;
  explosive: boolean;
}

export const GUN_SPECS: Record<Exclude<WeaponId, 'melee'>, GunSpec> = {
  pistol: { cd: 0.34, dmg: 24, speed: 70, range: 55, spread: 0.012, pellets: 1, color: 0xfef08a, explosive: false },
  smg: { cd: 0.085, dmg: 13, speed: 65, range: 45, spread: 0.05, pellets: 1, color: 0xfbbf24, explosive: false },
  shotgun: { cd: 0.72, dmg: 18, speed: 55, range: 28, spread: 0.2, pellets: 7, color: 0xf97316, explosive: false },
  rifle: { cd: 0.2, dmg: 46, speed: 85, range: 95, spread: 0.01, pellets: 1, color: 0x38bdf8, explosive: false },
  rpg: { cd: 1.05, dmg: 120, speed: 36, range: 200, spread: 0, pellets: 1, color: 0xef4444, explosive: true },
};

/**
 * The melee weapon. It is a swing, not a shot: no projectile, a short reach and
 * a cone in front of the player. It has to actually drop someone - a civilian
 * goes down in one swing, a hostile in two - because "it does not hit anyone"
 * was the report, and 38 damage against 48-95 hp read as nothing happening.
 */
export const MELEE = {
  cd: 0.42,
  dmg: 55,
  /** Metres from the player's centre, before the character's scale factor. */
  reach: 2.9,
  /** Full cone width in front of the player, radians (~110 degrees). */
  arc: Math.PI * 0.61,
  /** A swing that lands on a car dents it; it does not blow it up. */
  vehicleDmg: 34,
  vehicleReach: 3.4,
};

/** Damage per second, for the balance check and for anyone reading the table. */
export function dps(spec: GunSpec): number {
  return (spec.dmg * spec.pellets) / spec.cd;
}
