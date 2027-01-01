// Checks the weapon table and the police-heat policy against the report that
// started the change: the pistol out-gunned the SMG and the rifle, and the game
// reached five stars in a second.
//
// Run with: npm run balance:check
import { GUN_SPECS, MELEE, dps } from '../weaponSpecs';
import {
  COOL_PER_SECOND,
  HEAT,
  HEAT_SOURCE_COOLDOWN,
  QUIET_BEFORE_COOLING,
  STAR_HEAT,
  starsForHeat,
} from '../wanted';

let failures = 0;
const check = (label: string, ok: boolean, detail: string) => {
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? '  -  ' + detail : ''}`);
};

// ---------------------------------------------------------------- weapons
console.log('Weapon table');
console.log('weapon    dmg/shot  pellets  shots/s   dps   reach  spread');
for (const [id, s] of Object.entries(GUN_SPECS)) {
  console.log(
    `${id.padEnd(9)} ${String(s.dmg).padStart(6)} ${String(s.pellets).padStart(9)} ` +
      `${(1 / s.cd).toFixed(2).padStart(8)} ${dps(s).toFixed(0).padStart(6)} ${String(s.range).padStart(6)} m ` +
      `${s.spread.toFixed(3).padStart(6)} rad`,
  );
}
console.log(
  `melee     ${String(MELEE.dmg).padStart(6)}         - ${(1 / MELEE.cd).toFixed(2).padStart(8)} ` +
    `${(MELEE.dmg / MELEE.cd).toFixed(0).padStart(6)} ${String(MELEE.reach).padStart(6)} m   cone ${MELEE.arc.toFixed(2)} rad`,
);

check(
  'pistol is the weakest weapon by damage per second',
  dps(GUN_SPECS.pistol) < dps(GUN_SPECS.smg) && dps(GUN_SPECS.pistol) < dps(GUN_SPECS.rifle),
  `pistol ${dps(GUN_SPECS.pistol).toFixed(0)} vs smg ${dps(GUN_SPECS.smg).toFixed(0)}, rifle ${dps(GUN_SPECS.rifle).toFixed(0)}`,
);
check(
  'pistol is the slowest of the three',
  GUN_SPECS.pistol.cd > GUN_SPECS.rifle.cd && GUN_SPECS.pistol.cd > GUN_SPECS.smg.cd,
  `${GUN_SPECS.pistol.cd}s between shots`,
);
check(
  'rifle hits hardest per bullet',
  GUN_SPECS.rifle.dmg > GUN_SPECS.smg.dmg && GUN_SPECS.rifle.dmg > GUN_SPECS.pistol.dmg,
  `rifle ${GUN_SPECS.rifle.dmg}, pistol ${GUN_SPECS.pistol.dmg}, smg ${GUN_SPECS.smg.dmg}`,
);
check(
  'machine gun is the fastest firing gun',
  GUN_SPECS.smg.cd < GUN_SPECS.rifle.cd && GUN_SPECS.smg.cd < GUN_SPECS.pistol.cd,
  `${(1 / GUN_SPECS.smg.cd).toFixed(1)} rounds/s`,
);
check(
  'rifle out-ranges the pistol',
  GUN_SPECS.rifle.range > GUN_SPECS.pistol.range,
  `rifle ${GUN_SPECS.rifle.range} m vs pistol ${GUN_SPECS.pistol.range} m`,
);
check(
  'the machine gun is shorter ranged than the rifle',
  GUN_SPECS.smg.range < GUN_SPECS.rifle.range,
  `smg ${GUN_SPECS.smg.range} m vs rifle ${GUN_SPECS.rifle.range} m`,
);

// ------------------------------------------------------------------ heat
/** A small model of the engine's heat rules: gates, then cooling. */
class HeatModel {
  heat = 0;
  stars = 0;
  idle = 0;
  private gates: Record<string, number> = {};
  add(delta: number, source?: string) {
    if (source) {
      const gate = HEAT_SOURCE_COOLDOWN[source] ?? 0;
      if (gate > 0) {
        if ((this.gates[source] ?? 0) > 0) return;
        this.gates[source] = gate;
      }
    }
    this.heat = Math.min(1000, this.heat + delta);
    this.idle = 0;
    this.stars = Math.max(this.stars, starsForHeat(this.heat));
  }
  tick(dt: number) {
    for (const key of Object.keys(this.gates)) {
      if (this.gates[key] > 0) this.gates[key] = Math.max(0, this.gates[key] - dt);
    }
    this.idle += dt;
    if (this.idle > QUIET_BEFORE_COOLING && this.heat > 0) {
      this.heat = Math.max(0, this.heat - COOL_PER_SECOND * dt);
      this.stars = starsForHeat(this.heat);
    }
  }
}

console.log('\nHeat policy');
console.log('stars at heat:', STAR_HEAT.map((h, i) => `${i}=${h}`).join('  '));

// One second of SMG fire into a police car: 12 bullets at the old 75 each.
const burst = new HeatModel();
for (let i = 0; i < 12; i++) {
  burst.add(HEAT.bulletOnPoliceVehicle, 'bulletOnPoliceVehicle');
  for (let f = 0; f < 5; f++) burst.tick(1 / 60);
}
check(
  'a second of machine-gun fire at a police car is not five stars',
  burst.stars <= 2,
  `12 bullets in 1 s -> ${burst.stars} stars (${burst.heat.toFixed(0)} heat)`,
);

// One dead officer.
const oneKill = new HeatModel();
oneKill.add(HEAT.killPolice);
check('one dead officer is not a lockdown', oneKill.stars <= 1, `${oneKill.stars} stars`);

// Relentless: a kill every 1.5 s. How long to five stars?
const chase = new HeatModel();
let t = 0;
let kills = 0;
while (chase.stars < 5 && t < 600) {
  chase.add(HEAT.killPolice);
  kills += 1;
  for (let f = 0; f < 90; f++) {
    chase.tick(1 / 60);
    t += 1 / 60;
  }
}
check(
  'a sustained chase reaches five stars',
  chase.stars === 5 && t > 15,
  `${kills} kills over ${t.toFixed(0)} s`,
);

// Sustained fire into police cars.
const spray = new HeatModel();
t = 0;
while (spray.stars < 5 && t < 600) {
  spray.add(HEAT.bulletOnPoliceVehicle, 'bulletOnPoliceVehicle');
  for (let f = 0; f < 5; f++) {
    spray.tick(1 / 60);
    t += 1 / 60;
  }
}
check('continuous fire into cruisers eventually locks the city down', spray.stars === 5, `${t.toFixed(0)} s of fire`);

// Cooling: five stars, then nothing for a minute.
const cool = new HeatModel();
cool.heat = 900;
cool.stars = 5;
for (let f = 0; f < 90 * 60; f++) cool.tick(1 / 60);
check('heat cools back to nothing when the street goes quiet', cool.stars === 0 && cool.heat === 0, `${cool.stars} stars after 90 s`);

console.log(failures === 0 ? '\nall checks passed' : `\n${failures} check(s) failed`);
if (failures > 0) throw new Error(`${failures} balance check(s) failed`);
