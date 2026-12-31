import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
const cands = [[-13.8, 2.36, 0.12], [-13.8, 2.36, -0.12], [-12.6, 2.36, -0.05], [-13.8, 2.1, 0.05]];
for (let k = 0; k < cands.length; k++) {
  const [pz, y, pitch] = cands[k];
  const r = await page.evaluate(async (pz, y, pitch) => {
    const kta = window.__kta;
    const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
    i.group.updateMatrixWorld(true);
    const e = i.vendorRig.group.matrixWorld.elements;
    window.__ktaTeleport(e[12], pz);
    kta.playerYaw = y; kta.cameraOrbitYaw = y - Math.PI; kta.cameraPitch = pitch; kta.cameraSnap = true;
    await new Promise((r) => setTimeout(r, 2200));
    const c = kta.camera; const V = c.position.constructor;
    const p = new V(e[12], e[13] + 1.0, e[14]).project(c);
    return { ndc: [+p.x.toFixed(2), +p.y.toFixed(2)], cam: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)) };
  }, pz, y, pitch);
  console.log('cand', k, JSON.stringify(r));
  await page.screenshot({ path: `/downloads/kta/vh_${k}.png` });
}
await browser.close();
