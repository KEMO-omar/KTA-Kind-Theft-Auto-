import puppeteer from 'puppeteer-core';
import fs from 'node:fs';

const QUALITY = process.env.Q || 'high';
const TAG = process.env.TAG || 'before';
const YAW_OFF = Number(process.env.YAW_OFF || 0);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
// Explicit framing: POS=lx,lz in room-local metres, YAW_ABS in engine radians.
const POS = process.env.POS ? process.env.POS.split(',').map(Number) : null;
const YAW_ABS = process.env.YAW_ABS !== undefined ? Number(process.env.YAW_ABS) : null;
const YAWS = process.env.YAWS ? process.env.YAWS.split(',').map(Number) : null;
const PITCH = process.env.PITCH !== undefined ? Number(process.env.PITCH) : 0;
const OUT = '/downloads/shots';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: [
    '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader',
    '--use-gl=angle', '--use-angle=swiftshader', '--window-size=844,390',
    '--hide-scrollbars', '--mute-audio',
  ],
});
const page = await browser.newPage();
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));

await page.goto(`http://127.0.0.1:3000/?debug&hud=0&quality=${QUALITY}`, { waitUntil: 'domcontentloaded', timeout: 90000 });

const clickByText = async (re, timeout) => {
  await page.waitForFunction((src) => {
    const rx = new RegExp(src);
    return [...document.querySelectorAll('button')].some((b) => rx.test(b.textContent || ''));
  }, { timeout }, re.source);
  await page.evaluate((src) => {
    const rx = new RegExp(src);
    [...document.querySelectorAll('button')].find((b) => rx.test(b.textContent || '')).click();
  }, re.source);
};

await clickByText(/تخطي الفيلم|Skip film/, 90000);
await sleep(1200);
await clickByText(/توكل على الله|Quick Play|انزل الشارع/, 60000);
await page.waitForFunction(() => Boolean(window.__kta && window.__kta.city), { timeout: 120000 });
await sleep(3000);

const info = await page.evaluate(() => {
  const k = window.__kta;
  return (k.city.interiors || []).map((i) => {
    let meshes = 0, lights = 0;
    i.group.traverse((o) => { if (o.isMesh) meshes += 1; if (o.isLight) lights += 1; });
    return { id: i.id, kind: i.kind, name: i.name.ar, bounds: i.bounds, door: i.doorSpot, interact: i.interactPoint, meshes, lights };
  });
});
fs.writeFileSync(`/tmp/interiors-${TAG}.json`, JSON.stringify({ interiors: info }, null, 1));

// Place the player as close to (x,z) as the world allows, then aim the camera.
const place = async (x, z, yaw, pitch) =>
  page.evaluate((x, z, yaw, pitch) => {
    const k = window.__kta;
    const p = k.debugTeleport(x, z);
    k.cameraOrbitYaw = yaw;
    k.cameraPitch = pitch;
    k.cameraSnap = true;
    return p;
  }, x, z, yaw, pitch);

const list = ONLY ? info.filter((i) => ONLY.includes(i.kind)) : info;
for (const it of list) {
  const b = it.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const doorAtPlusZ = it.door.z > cz;
  const inward = doorAtPlusZ ? -1 : 1; // unit direction from door into the room
  const halfD = (b.maxZ - b.minZ) / 2;
  const flip = !doorAtPlusZ;
  const candidates = POS
    ? [[cx + (flip ? -POS[0] : POS[0]), cz + (flip ? -POS[1] : POS[1])]]
    : [
        [cx - (b.maxX - b.minX) * 0.26, cz - inward * halfD * 0.30],
        [cx, cz],
        [it.door.x, it.door.z + inward * 2.2],
        [cx + (b.maxX - b.minX) * 0.1, cz - inward * halfD * 0.1],
      ];
  let best = null;
  for (const [x, z] of candidates) {
    const p = await place(x, z, YAW_ABS !== null ? YAW_ABS : (doorAtPlusZ ? 0 : Math.PI) + YAW_OFF, PITCH);
    const d = Math.hypot(p.x - x, p.z - z);
    if (!best || d < best.d) best = { x, z, p, d };
    if (d < 1.2) break;
  }
  // Wait for the follow camera to actually arrive: on a software renderer the
  // lerp needs real frames, and a frame taken too early is of the last room.
  for (let i = 0; i < 40; i += 1) {
    const d = await page.evaluate((px, pz) => {
      const k = window.__kta;
      return Math.hypot(k.camera.position.x - px, k.camera.position.z - pz);
    }, best.p.x, best.p.z);
    if (d < 4.5) break;
    await sleep(250);
  }
  console.log('place', it.kind, it.id, JSON.stringify(best.p), 'wanted', best.x.toFixed(1), best.z.toFixed(1), 'err', best.d.toFixed(2));
  // Wait until the engine knows he is inside, then settle the indoor light cut.
  for (let i = 0; i < 40; i += 1) {
    const inside = await page.evaluate(() => Boolean(window.__kta.currentInterior));
    if (inside) break;
    await sleep(250);
  }
  const shoot = async (suffix) => {
    await page.evaluate(() => {
      const k = window.__kta;
      // Optional: an older build has no indoor mix or room-filtered pool, and
      // the same harness has to be able to shoot it for a matched before.
      try {
        k.indoorMix = 1;
        k.applyIndoorLightMix?.(1);
      } catch (err) { /* older build */ }
      try { k.updateInteriorLightPool?.(); } catch (err) { /* older build */ }
      k.renderer?.render(k.scene, k.camera);
    });
    await sleep(1500);
    const file = `${OUT}/${TAG}-${it.kind}${suffix}.png`;
    await page.screenshot({ path: file });
    const cam = await page.evaluate(() => {
      const k = window.__kta;
      return { x: k.camera.position.x, y: k.camera.position.y, z: k.camera.position.z };
    });
    console.log('shot', it.kind, file, 'cam', JSON.stringify(cam));
  };
  if (YAWS) {
    for (const y of YAWS) {
      await place(best.x, best.z, y, PITCH);
      await sleep(900);
      await shoot(`-yaw${y}`);
    }
  } else {
    await shoot('');
  }
}

await browser.close();
