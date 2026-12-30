/**
 * The officer's office, inside the police HQ's north-west room.
 *
 * The HQ interior is five rooms around a hall, and the room this furnishes is
 * the one at the back with a desk already in it. This file adds what makes it
 * read as a working back office - a drawer in the desk, a chair, a filing
 * cabinet, a door frame and a name plate - plus the one thing the mission needs
 * from it: the drawer the file sits in.
 *
 * Everything here is new geometry in a new file. Nothing in `city.ts` or
 * `models.ts` is touched; the engine adds the colliders this returns to the
 * city's own list.
 */

import * as THREE from 'three';
import type { BuildingCollider } from './city';

export interface OfficerOffice {
  group: THREE.Group;
  /** Where the file is: on the desk, at drawer height. */
  fileSpot: { x: number; y: number; z: number };
  /** Where the player stands to take it. */
  standSpot: { x: number; z: number };
  /** Where the officer stands when the scene plays. */
  officerSpot: { x: number; z: number };
  /** The door the player has to come through, for the patrol and the alarm. */
  doorSpot: { x: number; z: number };
  /** The folder on the desk: hidden once the player has it in his hand. */
  fileProp: THREE.Group;
  /** Solid parts, in world space, for the city's collision list. */
  colliders: BuildingCollider[];
}

/** The HQ's north-west room, as built in `models.ts`. */
export const OFFICE_ROOM = {
  minX: -40.6,
  maxX: -33.6,
  minZ: 90.0,
  maxZ: 100.5,
  floorY: 0.22,
  ceilingY: 6.2,
};

export function buildOfficerOffice(scene: THREE.Scene): OfficerOffice {
  const g = new THREE.Group();
  const colliders: BuildingCollider[] = [];

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.62, metalness: 0.06 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x33220f, roughness: 0.58, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5b6470, roughness: 0.42, metalness: 0.55 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb08d3c, roughness: 0.34, metalness: 0.7 });
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.9 });
  const folderMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 });

  const add = (mesh: THREE.Mesh, shadow = true) => {
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  const box = (
    w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, shadow = true,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    return add(m, shadow);
  };

  const floor = OFFICE_ROOM.floorY;
  const deskX = -37.2;
  const deskZ = 95.8;

  // The drawer: the front of the desk the officer sits behind. The existing
  // desk is a plain block, so this is the working half of it - two drawer
  // fronts, a brass pull on the top one, and a shadow gap so it reads as
  // something that opens.
  box(0.94, 0.3, 0.1, deskX, floor + 0.78, deskZ - 0.72, darkWood);
  box(0.94, 0.3, 0.1, deskX, floor + 0.42, deskZ - 0.72, darkWood);
  box(0.94, 0.04, 0.11, deskX, floor + 0.6, deskZ - 0.73, steelMat, false);
  [0.42, 0.78].forEach((y) => {
    const pull = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 8), brassMat);
    pull.rotation.z = Math.PI / 2;
    pull.position.set(deskX, floor + y, deskZ - 0.79);
    add(pull, false);
  });

  // The file, on the desk in plain sight: a buff folder with a few sheets
  // standing out of it. It is the thing the player is here for, so it is the
  // one warm-coloured object on the desk.
  const fileProp = new THREE.Group();
  g.add(fileProp);
  const folder = box(0.42, 0.03, 0.3, deskX + 0.1, floor + 1.02, deskZ + 0.05, folderMat, false);
  folder.rotation.y = 0.12;
  const sheets = box(0.38, 0.02, 0.27, deskX + 0.1, floor + 1.04, deskZ + 0.05, paperMat, false);
  sheets.rotation.y = 0.12;
  // Re-parented into one group: the two pieces leave the desk together.
  fileProp.add(folder);
  fileProp.add(sheets);

  // The officer's chair, behind the desk, turned out a little.
  const chairSeat = box(0.5, 0.08, 0.5, deskX, floor + 0.46, deskZ + 0.95, darkWood);
  chairSeat.rotation.y = 0.2;
  const chairBack = box(0.5, 0.52, 0.08, deskX - 0.02, floor + 0.78, deskZ + 1.2, darkWood);
  chairBack.rotation.y = 0.2;
  box(0.06, 0.44, 0.06, deskX - 0.2, floor + 0.23, deskZ + 0.78, steelMat, false);
  box(0.06, 0.44, 0.06, deskX + 0.2, floor + 0.23, deskZ + 1.12, steelMat, false);

  // A filing cabinet against the west wall, with the top drawer pulled open.
  box(0.62, 1.5, 0.9, OFFICE_ROOM.minX + 0.35, floor + 0.75, 92.6, steelMat);
  box(0.56, 0.02, 0.84, OFFICE_ROOM.minX + 0.35, floor + 1.42, 92.6, steelMat, false);
  [0.35, 0.75, 1.15].forEach((y) => {
    box(0.5, 0.03, 0.02, OFFICE_ROOM.minX + 0.66, floor + y, 92.6, brassMat, false);
  });
  box(0.58, 0.34, 0.72, OFFICE_ROOM.minX + 0.72, floor + 1.62, 92.3, darkWood, false);
  colliders.push({ x: OFFICE_ROOM.minX + 0.35, z: 92.6, w: 0.7, d: 0.95, h: 1.5 });

  // A low shelf under the window wall, holding the case files.
  box(1.5, 0.9, 0.42, OFFICE_ROOM.minX + 1.5, floor + 0.45, OFFICE_ROOM.minZ + 0.3, darkWood);
  [0, 0.16, 0.32].forEach((dy, i) => {
    const file = box(0.3, 0.3, 0.06, OFFICE_ROOM.minX + 1.05 + i * 0.34, floor + 0.95, OFFICE_ROOM.minZ + 0.3, i % 2 ? folderMat : paperMat, false);
    file.rotation.z = 0.06 * (i - 1);
  });
  colliders.push({ x: OFFICE_ROOM.minX + 1.5, z: OFFICE_ROOM.minZ + 0.3, w: 1.55, d: 0.5, h: 0.9 });

  // The station's counter runs through this room. The hall counter is a single
  // slab 15.2 m wide across a 10.8 m hall, so its west end comes through the
  // partition and stops dead in here. Rather than hide it, the room continues
  // it: a matching run along the east wall, same top, same height, so the
  // records counter turns the corner into the office instead of ending in a
  // wall.
  const counterMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.42, metalness: 0.15 });
  box(0.92, 0.96, 3.3, -34.05, floor + 0.48, 93.95, darkWood);
  box(0.98, 0.08, 3.5, -34.05, floor + 0.98, 93.95, counterMat);
  box(0.98, 0.06, 0.1, -34.05, floor + 0.9, 95.66, steelMat, false);
  colliders.push({ x: -34.05, z: 93.95, w: 1.0, d: 3.5, h: 1.0 });
  // The bridge: the station counter was clamped to its clear lobby width, so it
  // now stops at x -32.23 and this run's south end is at -33.56. This piece
  // joins the two, on the counter's own line, so the run still turns a corner
  // out of the hall instead of stopping short of the door.
  box(2.3, 0.96, 1.15, -33.35, floor + 0.48, 91.7, darkWood);
  box(2.36, 0.08, 1.21, -33.35, floor + 0.98, 91.7, counterMat);
  box(2.36, 0.06, 0.1, -33.35, floor + 0.9, 92.28, steelMat, false);
  colliders.push({ x: -33.35, z: 91.7, w: 2.4, d: 1.2, h: 1.0 });

  // The doorway from the hall: a real frame, jambs and a header, in dark wood
  // against the grey partition so the opening reads as a door and not a gap.
  const doorZ = 90.6;
  const doorHalf = 0.75;
  box(0.16, 2.3, 0.16, OFFICE_ROOM.maxX, floor + 1.15, doorZ - doorHalf, darkWood);
  box(0.16, 2.3, 0.16, OFFICE_ROOM.maxX, floor + 1.15, doorZ + doorHalf, darkWood);
  box(0.18, 0.16, doorHalf * 2 + 0.32, OFFICE_ROOM.maxX, floor + 2.38, doorZ, darkWood);
  // The door itself, standing open into the room against the partition.
  const leaf = box(0.06, 2.2, 1.44, OFFICE_ROOM.maxX - 0.1, floor + 1.12, doorZ - doorHalf - 0.66, woodMat);
  leaf.rotation.y = Math.PI / 2;
  leaf.position.set(OFFICE_ROOM.maxX - 0.62, floor + 1.12, doorZ - doorHalf - 0.02);
  box(0.05, 0.05, 0.22, OFFICE_ROOM.maxX - 0.08, floor + 1.05, doorZ + 0.55, brassMat, false);

  // Name plate on the partition, hall side of the door.
  const plate = box(0.05, 0.34, 0.7, OFFICE_ROOM.maxX - 0.02, floor + 1.75, doorZ - 1.15, brassMat, false);
  plate.rotation.y = 0;

  // Ceiling light: a panel and the light it actually casts, so the room is
  // readable at night, which is when this mission happens.
  const panel = box(1.1, 0.06, 1.1, deskX, OFFICE_ROOM.ceilingY - 0.5, deskZ, new THREE.MeshStandardMaterial({
    color: 0xfff6e0, emissive: 0xffe9b8, emissiveIntensity: 1.4, roughness: 0.5,
  }), false);
  panel.receiveShadow = false;
  const lamp = new THREE.PointLight(0xffe4b5, 1.9, 12, 1.7);
  lamp.position.set(deskX, OFFICE_ROOM.ceilingY - 0.9, deskZ);
  g.add(lamp);
  // A second panel over the door end, because the room is played on a phone at
  // night and one pool of light around the desk leaves the doorway black.
  box(0.9, 0.06, 0.9, deskX, OFFICE_ROOM.ceilingY - 0.5, deskZ - 4.2, new THREE.MeshStandardMaterial({
    color: 0xfff6e0, emissive: 0xffe9b8, emissiveIntensity: 1.4, roughness: 0.5,
  }), false);
  const doorLamp = new THREE.PointLight(0xffe4b5, 1.3, 10, 1.7);
  doorLamp.position.set(deskX, OFFICE_ROOM.ceilingY - 0.9, deskZ - 4.2);
  g.add(doorLamp);
  // A desk lamp too, aimed at the drawer end, so the file is lit where it sits.
  const deskLampShade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 10, 1, true), brassMat);
  deskLampShade.position.set(deskX - 0.62, floor + 1.28, deskZ - 0.2);
  deskLampShade.rotation.x = Math.PI;
  g.add(deskLampShade);
  box(0.05, 0.26, 0.05, deskX - 0.62, floor + 1.12, deskZ - 0.2, steelMat, false);
  const deskLamp = new THREE.PointLight(0xffd9a0, 0.7, 3.2, 2);
  deskLamp.position.set(deskX - 0.55, floor + 1.16, deskZ - 0.3);
  g.add(deskLamp);

  // A rug under the desk, so the room has a centre.
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 4.6),
    new THREE.MeshStandardMaterial({ color: 0x3b2b3a, roughness: 0.95 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(deskX, floor + 0.01, deskZ + 0.3);
  rug.receiveShadow = true;
  g.add(rug);

  // The station front, after dark. This mission is played at night, and from
  // the plaza the HQ was a black slab - a 22 m facade with nothing on it but
  // sky, and a pavement with no light falling on it. Two floods over the
  // entrance and a lit sign give the player something to walk toward and put
  // the ground in the frame. The building itself is city.ts's; nothing here
  // changes it, these are lights and fittings on its south face.
  const frontZ = 79;
  const entranceX = -28;
  const signMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    emissive: 0x3b82f6,
    emissiveIntensity: 1.5,
    roughness: 0.55,
  });
  box(6.2, 0.86, 0.14, entranceX, 5.3, frontZ - 0.08, signMat, false);
  box(6.6, 0.1, 0.24, entranceX, 5.78, frontZ - 0.1, steelMat, false);

  const flood = (x: number, power: number) => {
    box(0.56, 0.2, 0.34, x, 6.15, frontZ - 0.5, steelMat, false);
    box(0.1, 0.34, 0.1, x, 6.4, frontZ - 0.5, steelMat, false);
    const light = new THREE.SpotLight(0xffe2b8, power, 30, 1.0, 0.7, 1.4);
    light.position.set(x, 6.1, frontZ - 0.55);
    light.target.position.set(x, 0, frontZ - 3.4);
    g.add(light);
    g.add(light.target);
    return light;
  };
  flood(entranceX - 4.6, 340);
  flood(entranceX + 4.6, 340);
  // Spill from the doorway itself, so the entrance is the brightest thing on
  // the face and reads as the way in from thirty metres away.
  const doorwayGlow = new THREE.PointLight(0xffdca8, 70, 16, 2);
  doorwayGlow.position.set(entranceX, 3.1, frontZ - 1.2);
  g.add(doorwayGlow);

  scene.add(g);

  return {
    group: g,
    fileSpot: { x: deskX + 0.1, y: floor + 1.02, z: deskZ + 0.05 },
    standSpot: { x: deskX, z: deskZ - 1.15 },
    officerSpot: { x: deskX, z: deskZ + 1.35 },
    doorSpot: { x: OFFICE_ROOM.maxX, z: doorZ },
    fileProp,
    colliders,
  };
}
