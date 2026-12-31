// Walk into the built game and photograph a shop counter, rather than trusting
// a harness that builds the interior on its own.
//
//   node proof/ingame.mjs <name> [vendorOffsetZ] [yaw]
//
// Boots the real app (?debug=1 gives a teleport in a dev build), skips the intro,
// waits for the world, teleports the player in front of the nearest interior's
// vendor and screenshots what a player would see.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const name = process.argv[2] ?? 'ingame';
const offsetZ = Number(process.argv[3] ?? '2.4');
const yawArg = process.argv[4] ? Number(process.argv[4]) : Math.PI;
mkdirSync('/downloads/kta', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });

// The intro's third button starts the game without the cinematic.
await page.waitForSelector('button', { timeout: 60000 });
const clicked = await page.evaluate(() => {
  const buttons = Array.from(document.querySelectorAll('button'));
  const skip =
    buttons.find((b) => /Quick Play|انزل الشارع/.test(b.textContent ?? '')) ??
    buttons.find((b) => /neutral-900/.test(b.className)) ??
    buttons[buttons.length - 1];
  if (!skip) return false;
  skip.click();
  return skip.textContent?.trim() ?? true;
});
console.log('clicked:', clicked);

await page.waitForFunction('window.__kta !== undefined', { timeout: 120000 });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
console.log('world ready');

const info = await page.evaluate(
  (offsetZ, yaw) => {
    const kta = window.__kta;
    const interiors = kta.city.interiors ?? [];
    const withVendor = interiors.filter((i) => i.vendorRig);
    const interior = withVendor[0] ?? interiors[0];
    interior.group.updateMatrixWorld(true);
    const e = interior.vendorRig ? interior.vendorRig.group.matrixWorld.elements : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const vx = e[12];
    const vz = e[14];
    const b = interior.bounds;
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const res = window.__ktaTeleport(vx, vz + offsetZ);
    const after = { x: kta.playerX, y: kta.playerY, z: kta.playerZ, cam: kta.camera ? [kta.camera.position.x, kta.camera.position.y, kta.camera.position.z] : null, bounds: b, centre: [cx, cz] };
    kta.playerYaw = yaw;
    return { id: interior.id, vendor: { x: +vx.toFixed(2), z: +vz.toFixed(2) }, teleported: res, after, yaw };
  },
  offsetZ,
  yawArg,
);
console.log('scene:', JSON.stringify(info));

// Find the yaw that actually puts the vendor in front of the camera, by
// projecting his head into the camera and keeping the frame where it lands
// closest to the middle. Guessing the engine's yaw convention is how the first
// two attempts photographed the street.
const best = await page.evaluate(async () => {
  const kta = window.__kta;
  const interior = (kta.city.interiors ?? []).find((i) => i.vendorRig);
  interior.group.updateMatrixWorld(true);
  const e = interior.vendorRig.group.matrixWorld.elements;
  const target = { x: e[12], y: e[13] + 1.15, z: e[14] };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let bestYaw = 0;
  let bestScore = -1;
  const cands = [];
  for (let i = 0; i < 16; i++) cands.push((i * Math.PI) / 8);
  for (const yaw of cands) {
    kta.playerYaw = yaw;
    await wait(90);
    const cam = kta.camera ?? kta.activeCamera;
    if (!cam) continue;
    cam.updateMatrixWorld(true);
    const v = cam.matrixWorldInverse.elements;
    // world -> camera space
    const dx = target.x - cam.position.x;
    const dy = target.y - cam.position.y;
    const dz = target.z - cam.position.z;
    const cx = v[0] * dx + v[4] * dy + v[8] * dz;
    const cy = v[1] * dx + v[5] * dy + v[9] * dz;
    const cz = v[2] * dx + v[6] * dy + v[10] * dz;
    if (cz > -0.2) continue;
    const ndcX = (cx / -cz) / Math.tan((cam.fov * Math.PI) / 360) / cam.aspect;
    const ndcY = (cy / -cz) / Math.tan((cam.fov * Math.PI) / 360);
    const score = 1 - Math.hypot(ndcX, ndcY);
    if (score > bestScore) {
      bestScore = score;
      bestYaw = yaw;
    }
  }
  kta.playerYaw = bestYaw;
  return { bestYaw: +bestYaw.toFixed(2), bestScore: +bestScore.toFixed(2), dist: +Math.hypot(target.x - kta.playerX, target.z - kta.playerZ).toFixed(2) };
});
console.log('aim:', JSON.stringify(best));
await new Promise((r) => setTimeout(r, 2200));
await page.screenshot({ path: `/downloads/kta/${name}.png` });
console.log(`${name} shot; errors: ${errors.slice(0, 4).join(' | ') || 'none'}`);
await browser.close();
