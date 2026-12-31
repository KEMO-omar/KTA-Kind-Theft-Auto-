// Aim a third-person shot at the market vendor from inside the room.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => {
  const b = Array.from(document.querySelectorAll('button'));
  (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click();
});
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
const keys = await page.evaluate(() => Object.keys(window.__kta).filter((k) => /cam|orbit|photo|look|zoom/i.test(k)));
console.log('keys:', JSON.stringify(keys));
const info = await page.evaluate(() => {
  const kta = window.__kta;
  const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
  i.group.updateMatrixWorld(true);
  const e = i.vendorRig.group.matrixWorld.elements;
  const cams = [];
  kta.scene?.traverse?.((o) => { if (o.isCamera) cams.push({ name: o.name || o.type, p: [o.position.x, o.position.y, o.position.z].map((n) => +n.toFixed(1)) }); });
  const t = window.__ktaTeleport(e[12], -10.6);
  return { vendor: [+e[12].toFixed(2), +e[13].toFixed(2), +e[14].toFixed(2)], tp: t, player: [kta.playerX, kta.playerY, kta.playerZ], cams, bounds: i.bounds };
});
console.log('info:', JSON.stringify(info));
const yaws = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
for (let k = 0; k < yaws.length; k++) {
  await page.evaluate((y) => { const kta = window.__kta; kta.playerYaw = y; kta.cameraOrbitYaw = y - Math.PI; }, yaws[k]);
  await new Promise((r) => setTimeout(r, 900));
  const p = await page.evaluate(() => {
    const kta = window.__kta;
    const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
    i.group.updateMatrixWorld(true);
    const e = i.vendorRig.group.matrixWorld.elements;
    const c = kta.camera;
    if (!c) return null;
    const v = new (window.__THREE?.Vector3 ?? Object)(0, 0, 0);
    return { camPos: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)), camType: c.type, dist: +Math.hypot(e[12] - c.position.x, e[14] - c.position.z).toFixed(1) };
  });
  await page.screenshot({ path: `/downloads/kta/room_y${k}.png` });
  console.log('yaw', k, JSON.stringify(p));
}
console.log('done');
await browser.close();
