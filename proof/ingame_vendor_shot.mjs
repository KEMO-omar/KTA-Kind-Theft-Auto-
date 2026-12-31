import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
const env = await page.evaluate(async () => {
  const kta = window.__kta;
  const i = (kta.city.interiors ?? []).find((x) => x.vendorRig);
  i.group.updateMatrixWorld(true);
  const e = i.vendorRig.group.matrixWorld.elements;
  window.__ktaTeleport(e[12], -13.8);
  kta.playerYaw = 2.36; kta.cameraOrbitYaw = 2.36 - Math.PI; kta.cameraSnap = true;
  await new Promise((r) => setTimeout(r, 2500));
  let lights = 0, meshes = 0;
  i.group.traverse((o) => { if (o.isLight) lights++; if (o.isMesh) meshes++; });
  const c = kta.camera;
  const V = c.position.constructor;
  const p = new V(e[12], e[13] + 0.9, e[14]).project(c);
  return { ndc: [+p.x.toFixed(2), +p.y.toFixed(2)], cam: [c.position.x, c.position.y, c.position.z].map((n) => +n.toFixed(1)), lightsInInterior: lights, meshesInInterior: meshes, vendorChildren: i.vendorRig.group.children.length, vendorScale: i.vendorRig.group.scale.toArray().map((n) => +n.toFixed(2)) };
});
console.log('env', JSON.stringify(env));
await page.screenshot({ path: '/downloads/kta/vendor_frame.png' });
console.log('shot ok');
await browser.close();
