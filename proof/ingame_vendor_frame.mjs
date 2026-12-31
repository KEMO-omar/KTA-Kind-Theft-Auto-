// Project the vendor through the render camera before shooting: only take a frame
// once he is inside the frustum. See proof/ingame.mjs header for the camera recipe.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });

const shots = [];
const zs = [-10.6, -12.2, -13.8];
const yaws = [0, 0.79, 1.57, 2.36, 3.14, -2.36, -1.57, -0.79];
for (const pz of zs) {
  for (const y of yaws) {
    const r = await page.evaluate(async (pz, y) => {
      const kta = window.__kta;
      const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
      i.group.updateMatrixWorld(true);
      const e = i.vendorRig.group.matrixWorld.elements;
      window.__ktaTeleport(e[12], pz);
      kta.playerYaw = y; kta.cameraOrbitYaw = y - Math.PI; kta.cameraSnap = true;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const c = kta.camera;
      const V = c.position.constructor;
      const p = new V(e[12], e[13] + 0.9, e[14]).project(c);
      return { ndc: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(3)], cam: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)), p: [kta.playerX, kta.playerZ].map((n) => +n.toFixed(1)) };
    }, pz, y);
    const ok = Math.abs(r.ndc[0]) < 0.85 && Math.abs(r.ndc[1]) < 0.85 && r.ndc[2] < 1;
    shots.push({ pz, y: +y.toFixed(2), ...r, ok });
    if (ok) console.log('HIT', JSON.stringify(shots[shots.length - 1]));
  }
}
console.log('candidates', shots.length, 'hits', shots.filter((s) => s.ok).length);
const best = shots.filter((s) => s.ok).sort((a, b) => Math.hypot(a.ndc[0], a.ndc[1]) - Math.hypot(b.ndc[0], b.ndc[1]))[0];
const nearest = shots.slice().sort((a, b) => Math.hypot(a.ndc[0], a.ndc[1]) - Math.hypot(b.ndc[0], b.ndc[1]))[0];
console.log('best', JSON.stringify(best ?? null), 'nearest', JSON.stringify(nearest));
const pick = best ?? nearest;
await page.evaluate(async (pz, y) => {
  const kta = window.__kta;
  const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
  i.group.updateMatrixWorld(true);
  const e = i.vendorRig.group.matrixWorld.elements;
  window.__ktaTeleport(e[12], pz);
  kta.playerYaw = y; kta.cameraOrbitYaw = y - Math.PI; kta.cameraSnap = true;
  await new Promise((r) => setTimeout(r, 2500));
}, pick.pz, pick.y);
await page.screenshot({ path: '/downloads/kta/vendor_frame.png' });
const final = await page.evaluate(() => { const kta = window.__kta; const i = (kta.city.interiors ?? []).find((x) => x.vendorRig); i.group.updateMatrixWorld(true); const e = i.vendorRig.group.matrixWorld.elements; const c = kta.camera; const V = c.position.constructor; const p = new V(e[12], e[13] + 0.9, e[14]).project(c); return { ndc: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(3)], cam: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)) }; });
console.log('final', JSON.stringify(final));
await browser.close();
