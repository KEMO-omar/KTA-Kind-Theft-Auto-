// Contact shadow on the real street, with and without: find the blobs by name,
// park the camera on the pavement, shoot the pair.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
const info = await page.evaluate(async () => {
  const kta = window.__kta;
  window.__ktaTeleport(-227.5, -10.5);
  kta.playerYaw = 3.14; kta.cameraOrbitYaw = 3.14 - Math.PI; kta.cameraPitch = 0.5; kta.cameraSnap = true;
  await new Promise((r) => setTimeout(r, 2600));
  const blobs = [];
  kta.scene.traverse((o) => { if (o.name === 'cast-contact-shadow') blobs.push(o); });
  window.__blobs = blobs;
  return { count: blobs.length, p: [kta.playerX, kta.playerY, kta.playerZ].map((n) => +n.toFixed(1)), cam: [kta.camera.position.x, kta.camera.position.y, kta.camera.position.z].map((n) => +n.toFixed(1)) };
});
console.log('info', JSON.stringify(info));
await page.screenshot({ path: '/downloads/kta/shadow_on.png' });
await page.evaluate(() => { window.__blobs.forEach((b) => { b.visible = false; }); });
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: '/downloads/kta/shadow_off.png' });
await page.evaluate(() => { window.__blobs.forEach((b) => { b.visible = true; }); });
console.log('pair shot');
await browser.close();
