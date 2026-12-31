import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
await page.evaluate(() => {
  const kta = window.__kta;
  const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
  i.group.updateMatrixWorld(true);
  const e = i.vendorRig.group.matrixWorld.elements;
  window.__ktaTeleport(e[12], -10.6);
  window.__vy = e[13];
});
for (const [k, y] of [[0, Math.PI], [1, 0]]) {
  await page.evaluate((y) => { const kta = window.__kta; kta.playerYaw = y; kta.cameraOrbitYaw = y - Math.PI; kta.cameraSnap = true; }, y);
  await new Promise((r) => setTimeout(r, 6000));
  const p = await page.evaluate(() => { const c = window.__kta.camera; return [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)); });
  await page.screenshot({ path: `/downloads/kta/rm2_${k}.png` });
  console.log('shot', k, JSON.stringify(p));
}
await browser.close();
