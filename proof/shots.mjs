// shots.mjs NAME|QUERY|W|H ... -- renders proof/cast.html frames through the
// local vite server, waiting for the page to say it is ready.
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const specs = process.argv.slice(2);
mkdirSync('/downloads/kta', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--hide-scrollbars',
  ],
});

for (const spec of specs) {
  const [name, query, w = '1280', h = '800'] = spec.split('|');
  const page = await browser.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewport({ width: Number(w), height: Number(h), deviceScaleFactor: 1 });
  const url = `http://127.0.0.1:3000/proof/${process.env.PAGE ?? 'cast'}.html?${query}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  try {
    await page.waitForFunction('window.__ready === true', { timeout: 20000 });
  } catch {
    console.log(`${name} NOT READY ${errors.slice(0, 3).join(' | ')}`);
    await page.close();
    continue;
  }
  const stats = await page.$eval('#stats', (el) => el.textContent).catch(() => '');
  await page.screenshot({ path: `/downloads/kta/${name}.png` });
  console.log(`${name} ok  ${stats.replace(/\n/g, ' / ')}`);
  if (errors.length) console.log(`   errors: ${errors.slice(0, 3).join(' | ')}`);
  await page.close();
}

await browser.close();
