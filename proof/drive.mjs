// A tiny Chrome DevTools Protocol driver: launch headless Chrome, open a page,
// run a list of steps (wait / eval / screenshot) and write the screenshots.
// Node 22 ships a global WebSocket, so this needs no packages.
//
// usage: node proof/drive.mjs <url> <steps.json> <outDir>
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const url = process.argv[2];
const stepsPath = process.argv[3];
const outDir = process.argv[4] ?? '/downloads/scene';
const steps = JSON.parse(await (await import('node:fs/promises')).readFile(stepsPath, 'utf8'));
mkdirSync(outDir, { recursive: true });

const PORT = 9333 + Math.floor(Math.random() * 200);
const chrome = spawn(
  'google-chrome',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--disable-dev-shm-usage',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--hide-scrollbars',
    '--mute-audio',
    '--window-size=1280,720',
    `--remote-debugging-port=${PORT}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);
let chromeLog = '';
chrome.stderr.on('data', (d) => (chromeLog += d.toString()));
chrome.stdout.on('data', (d) => (chromeLog += d.toString()));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function targetUrl() {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  throw new Error('chrome devtools never came up\n' + chromeLog.slice(-2000));
}

const wsUrl = await targetUrl();
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});

let nextId = 1;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
    return;
  }
  if (msg.method === 'Runtime.consoleAPICalled') {
    logs.push(
      `${msg.params.type}: ` + msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '),
    );
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    logs.push('EXCEPTION: ' + (d.exception?.description ?? d.text));
  }
});

function send(method, params = {}) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable').catch(() => {});
await send('Page.navigate', { url });

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    allowUnsafeEvalBlockedByCSP: true,
  });
  if (res.exceptionDetails) {
    throw new Error(
      'eval failed: ' +
        (res.exceptionDetails.exception?.description ?? res.exceptionDetails.text) +
        '\n--- expression ---\n' +
        expression,
    );
  }
  return res.result?.value;
}

const results = {};
for (const step of steps) {
  if (step.wait) await sleep(step.wait);
  if (step.eval) {
    try {
      results[step.name ?? `eval${Object.keys(results).length}`] = await evaluate(step.eval);
    } catch (err) {
      results[step.name ?? 'error'] = String(err.message).slice(0, 4000);
    }
  }
  if (step.shot) {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    writeFileSync(`${outDir}/${step.shot}.png`, Buffer.from(shot.data, 'base64'));
    results[`shot:${step.shot}`] = `${outDir}/${step.shot}.png`;
  }
}

console.log(JSON.stringify({ results, logs: logs.slice(-40) }, null, 2));
ws.close();
chrome.kill('SIGKILL');
process.exit(0);
