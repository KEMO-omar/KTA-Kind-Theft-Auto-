// Find a cast NPC (one that decorateCast touched) and shoot the contact shadow
// on/off pair on the real street. The hero is kimo, who is deliberately outside
// the cast set, so the player is not the right subject for this.
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
await new Promise((r) => setTimeout(r, 5000));
const found = await page.evaluate(() => {
  const kta = window.__kta;
  const hits = [];
  for (const n of kta.npcModels ?? []) {
    const blobs = [];
    n.instance.root.traverse((o) => { if (o.name === 'cast-contact-shadow') blobs.push(o); });
    if (blobs.length) {
      const p = new (n.rig.group.position.constructor)();
      n.rig.group.getWorldPosition(p);
      hits.push({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), blobs: blobs.length });
    }
  }
  window.__castBlobs = [];
  for (const n of kta.npcModels ?? []) n.instance.root.traverse((o) => { if (o.name === 'cast-contact-shadow') window.__castBlobs.push(o); });
  return { castNpcs: hits.length, sample: hits.slice(0, 5), npcTotal: (kta.npcModels ?? []).length };
});
console.log('found', JSON.stringify(found));
if (found.castNpcs) {
  const t = found.sample[0];
  await page.evaluate(async (x, z) => {
    const kta = window.__kta;
    window.__ktaTeleport(x, z + 3.2);
    const yaw = Math.PI;
    kta.playerYaw = yaw; kta.cameraOrbitYaw = yaw - Math.PI; kta.cameraPitch = 0.55; kta.cameraSnap = true;
    await new Promise((r) => setTimeout(r, 2600));
  }, t.x, t.z);
  await page.screenshot({ path: '/downloads/kta/shadow_on.png' });
  await page.evaluate(() => { window.__castBlobs.forEach((b) => { b.visible = false; }); });
  await new Promise((r) => setTimeout(r, 900));
  await page.screenshot({ path: '/downloads/kta/shadow_off.png' });
  console.log('pair shot');
}
await browser.close();
