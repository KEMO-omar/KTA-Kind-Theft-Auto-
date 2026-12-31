// Contact shadow on the real street: stand the player on the pavement and look
// down at his feet with the render camera parked (see proof/ingame.mjs header).
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
const spots = [[-230, -14, 3.14, 0.45], [-230, -14, 1.2, 0.5], [-120, -18, 3.14, 0.55]];
for (let k = 0; k < spots.length; k++) {
  const [x, z, yaw, pitch] = spots[k];
  const r = await page.evaluate(async (x, z, yaw, pitch) => {
    const kta = window.__kta;
    window.__ktaTeleport(x, z);
    kta.playerYaw = yaw; kta.cameraOrbitYaw = yaw - Math.PI; kta.cameraPitch = pitch; kta.cameraSnap = true;
    await new Promise((r) => setTimeout(r, 2600));
    const c = kta.camera;
    return { p: [kta.playerX, kta.playerY, kta.playerZ].map((n) => +n.toFixed(1)), cam: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)) };
  }, x, z, yaw, pitch);
  console.log('spot', k, JSON.stringify(r));
  await page.screenshot({ path: `/downloads/kta/street_${k}.png` });
}
await browser.close();
