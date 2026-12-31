import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
await page.goto('http://127.0.0.1:3000/?debug=1', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('button', { timeout: 60000 });
await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')); (b.find((x) => /Quick Play|انزل الشارع/.test(x.textContent ?? '')) ?? b[b.length - 1])?.click(); });
await page.waitForFunction('window.__kta && window.__kta.worldReady === true', { timeout: 240000, polling: 500 });
await new Promise((r) => setTimeout(r, 4000));
const r = await page.evaluate(() => {
  const kta = window.__kta;
  const out = { hasHero: !!kta.heroCharacter, sceneKids: kta.scene?.children?.length ?? -1 };
  if (kta.heroCharacter) {
    const names = [];
    kta.heroCharacter.root.traverse((o) => names.push(o.name || o.type));
    out.heroTree = names.slice(0, 25);
    out.heroParentChain = (() => { const c = []; let o = kta.heroCharacter.root; while (o && c.length < 8) { c.push(o.name || o.type); o = o.parent; } return c; })();
  }
  const shadowish = [];
  kta.scene?.traverse?.((o) => { if (/shadow|blob/i.test(o.name || '')) shadowish.push(o.name); });
  out.shadowish = shadowish.slice(0, 10);
  out.npcCount = kta.npcModels?.length ?? -1;
  if (kta.npcModels?.length) {
    const n = [];
    kta.npcModels[0].instance.root.traverse((o) => n.push(o.name || o.type));
    out.npc0 = n.slice(0, 12);
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
