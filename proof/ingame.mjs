// Walk into the built game and photograph a shop counter, rather than trusting
// a harness that builds the interior on its own.
//
//   node proof/ingame.mjs <name> [vendorOffsetZ] [yaw]
//
// Boots the real app (?debug=1 gives a teleport in a dev build), skips the intro,
// waits for the world, teleports the player in front of the nearest interior's
// vendor and screenshots what a player would see.
//
// Timing, for whoever runs this next: under SwiftShader the world takes about
// 45-60 s to build after the intro is skipped, so this cannot be run inside one
// 120 s bash call together with the vite server. Launch it detached
// (`setsid nohup node proof/ingame.mjs ... &`) and poll the log and the PNG.
// The render camera is `engine.camera` (three.js PerspectiveCamera); its heading
// is `cameraOrbitYaw`, and the engine derives camFwdYaw = cameraOrbitYaw + PI.
// `playerYaw` alone does not turn the view.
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

// The third-person camera is driven by cameraOrbitYaw, not by playerYaw: the
// engine computes camFwdYaw = cameraOrbitYaw + PI, so pointing the orbit is what
// turns the view. Set both, so the character faces the counter as well.
const yaws = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
for (let i = 0; i < yaws.length; i++) {
  await page.evaluate((y) => {
    const kta = window.__kta;
    kta.playerYaw = y;
    kta.cameraOrbitYaw = y - Math.PI;
  }, yaws[i]);
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: `/downloads/kta/${name}_y${i}.png` });
  console.log(`shot yaw ${yaws[i].toFixed(2)}`);
}
const aim = await page.evaluate(() => {
  const kta = window.__kta;
  const interior = (kta.city.interiors ?? []).find((i) => i.vendorRig);
  interior.group.updateMatrixWorld(true);
  const e = interior.vendorRig.group.matrixWorld.elements;
  const vx = e[12];
  const vz = e[14];
  const dx = vx - kta.playerX;
  const dz = vz - kta.playerZ;
  const facing = Math.atan2(dx, dz);
  kta.cameraOrbitYaw = facing - Math.PI;
  kta.playerYaw = facing;
  return { facing: +facing.toFixed(2), orbit: +(facing - Math.PI).toFixed(2), dx: +dx.toFixed(2), dz: +dz.toFixed(2) };
});
console.log('aim:', JSON.stringify(aim));
await new Promise((r) => setTimeout(r, 2200));
await page.screenshot({ path: `/downloads/kta/${name}.png` });
console.log(`${name} shot; errors: ${errors.slice(0, 4).join(' | ') || 'none'}`);
await browser.close();
