// The film verifier: play one mission's film in the real app and check, at
// named seconds, that the picture is what the scene says it is.
//
// Why this exists: a still can look right and be empty. On 1 Jan a film played
// end to end, on time, with its lines and its handoff, and its only cast member
// was 600 m under the street - correct rig group, correctly sized body, nothing
// in shot, nothing thrown, nothing logged. The bounding box caught that. A
// character standing behind the lens would pass a bounding-box check, so this
// also asks where he is in the frame and which way he is facing.
//
// What it does NOT do: it never sets a camera position. The camera comes from
// the film's own path through the engine (`debugFilmSeek` ticks the film and
// holds its clock), which is the only way a frame of a film can be trusted.
//
// usage:
//   npm run dev                     (in another shell)
//   node proof/film-check.mjs <missionId> <seconds,comma,separated> [outDir] [url]
//   node proof/film-check.mjs left-of-the-cafe 1.5,8.5,23,38.5
//
// Notes:
// - The mission must be reachable: the ids it depends on are completed for it
//   (MISSION_PREREQUISITE), which this does by walking the chain.
// - The opening film is skipped, so the run starts on the start screen; the
//   start screen's own pause is the app's, not a leaked film lock.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const missionId = process.argv[2] ?? 'left-of-the-cafe';
const seconds = (process.argv[3] ?? '1.5,8.5,23,38.5').split(',').map(Number);
const outDir = process.argv[4] ?? '/downloads/film-check';
const base = process.argv[5] ?? 'http://127.0.0.1:3000';
mkdirSync(outDir, { recursive: true });

// ---- the in-page probe -------------------------------------------------------
// One expression, so every number comes from the same instant as the still.
const PROBE = (second) => `(async () => {
  const k = window.__kta;
  const c = k.cinematic;
  if (!c) return { second: ${second}, error: 'no film running' };
  k.debugFilmSeek(${second});
  const V = k.camera.position.constructor;
  const cam = k.camera;
  cam.updateMatrixWorld(true);
  const actors = (k.storyActors || []).map((a) => {
    a.updateMatrixWorld(true);
    let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9], meshes = 0;
    a.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry) return;
      meshes++;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      if (!b) return;
      for (const X of [b.min.x, b.max.x]) for (const Y of [b.min.y, b.max.y]) for (const Z of [b.min.z, b.max.z]) {
        const v = new V(X, Y, Z).applyMatrix4(o.matrixWorld);
        min = [Math.min(min[0], v.x), Math.min(min[1], v.y), Math.min(min[2], v.z)];
        max = [Math.max(max[0], v.x), Math.max(max[1], v.y), Math.max(max[2], v.z)];
      }
    });
    const centre = new V((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    const ndc = centre.clone().project(cam);
    // The head, not the middle of the body: a face shot at two metres frames
    // his head and puts the middle of a standing man below the bottom edge. A
    // checker that asks about the middle would call every close-up a failure.
    const head = new V(centre.x, max[1] - 0.08, centre.z).project(cam);
    const toCam = cam.position.clone().sub(centre);
    const dist = toCam.length();
    // Which way he is turned: his own forward, against the line to the lens.
    const q = new (cam.quaternion.constructor)();
    a.getWorldQuaternion(q);
    const forward = new V(0, 0, 1).applyQuaternion(q);
    const facingDeg = (Math.acos(Math.max(-1, Math.min(1, forward.dot(toCam.normalize())))) * 180) / Math.PI;
    return {
      meshes,
      y: [+min[1].toFixed(2), +max[1].toFixed(2)],
      height: +(max[1] - min[1]).toFixed(2),
      ndc: [+ndc.x.toFixed(2), +ndc.y.toFixed(2)],
      head: [+head.x.toFixed(2), +head.y.toFixed(2)],
      inFrame: Math.abs(head.x) <= 1 && Math.abs(head.y) <= 1 && head.z < 1,
      distance: +dist.toFixed(2),
      facingDeg: Math.round(facingDeg),
    };
  });
  const bridge = await import('/src/cinema/bridge.ts');
  bridge.patchCinema({ elapsed: c.elapsed, duration: c.duration, progress: c.elapsed / c.duration });
  return {
    second: c.elapsed,
    line: c.line,
    camera: [+cam.position.x.toFixed(2), +cam.position.y.toFixed(2), +cam.position.z.toFixed(2)],
    fov: +cam.fov.toFixed(1),
    actors,
  };
})()`;

const steps = [
  { wait: 4000 },
  {
    name: 'ready',
    eval: `(async () => {
      for (let i = 0; i < 600; i++) {
        const k = window.__kta;
        if (k) { const p = k.buildProgress(); if (p.phase === 'ready') return 'ready'; if (p.phase === 'failed') return 'failed'; }
        await new Promise((r) => setTimeout(r, 300));
      }
      return 'timeout';
    })()`,
  },
  // The opening film plays once per device. It is skipped, not waited out, so a
  // run costs the same whether or not it has been seen.
  {
    name: 'skip-opening',
    eval: `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('تخطي')); if (!b) return 'no-opening-film'; b.click(); return 'skipped'; })()`,
  },
  { wait: 2000 },
  {
    name: 'start-game',
    eval: `(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('توكل على الله'));
      if (!b) return 'no-start-button';
      b.click();
      return 'started';
    })()`,
  },
  { wait: 2000 },
  {
    name: 'start-mission',
    eval: `(() => {
      const k = window.__kta;
      // Walk the prerequisite chain so the mission is reachable without a save.
      const chain = {
        'left-of-the-cafe': 'prelude-cafe', 'print-works-cameras': 'left-of-the-cafe',
        'fast-delivery': 'print-works-cameras', 'who-heard-what': 'fast-delivery',
        'neighbourhood-clear': 'who-heard-what', 'print-works-door': 'neighbourhood-clear',
        'big-bilal': 'print-works-door', 'their-money': 'big-bilal',
        'name-in-file': 'their-money', 'tower-keeper': 'name-in-file',
        'haj-selim': 'tower-keeper', 'second-pulse': 'haj-selim',
      };
      let id = ${JSON.stringify(missionId)};
      const need = [];
      while (chain[id]) { id = chain[id]; need.push(id); }
      for (const n of need) if (!k.completedMissionIds.includes(n)) k.completedMissionIds.push(n);
      k.startMission(${JSON.stringify(missionId)});
      return JSON.stringify(k.cinematic);
    })()`,
  },
  { wait: 2000 },
  { name: 'film-running', eval: `JSON.stringify({ paused: window.__kta.paused, cinema: window.__kta.cinematic })` },
];

for (const second of seconds) {
  steps.push({ name: `probe-${second}`, eval: PROBE(second) });
  steps.push({ wait: 2200 });
  steps.push({ name: `settled-${second}`, eval: PROBE(second) });
  steps.push({ shot: `film-${String(second).replace('.', '_')}` });
}

// The exit: a film that ends and hands the mission on, with the lock released.
steps.push({ name: 'seek-end', eval: `(() => { const k = window.__kta; const c = k.cinematic; if (!c) return 'no film'; const at = k.debugFilmSeek(c.duration - 0.2); k.debugFilmRelease(); return JSON.stringify({ at }); })()` });
steps.push({ wait: 8000 });
steps.push({
  name: 'after-film',
  eval: `JSON.stringify({
    paused: window.__kta.paused,
    cinema: window.__kta.cinematic,
    activeMission: (window.__kta.activeMission && window.__kta.activeMission.id) || null,
    overlay: !!document.querySelector('[data-cinematic]'),
  })`,
});
steps.push({ shot: 'after-film' });

// ---- drive it ---------------------------------------------------------------
const stepsPath = `${outDir}/steps.json`;
writeFileSync(stepsPath, JSON.stringify(steps, null, 1));

const PORT = 9333 + Math.floor(Math.random() * 200);
const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu-sandbox', '--disable-dev-shm-usage',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars',
  // A film's lines are recorded takes. Without this the first line of every run
  // reports itself missing, because a headless page has no gesture to give.
  '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  '--window-size=1280,720', `--remote-debugging-port=${PORT}`, 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeLog = '';
chrome.stderr.on('data', (d) => (chromeLog += d.toString()));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function targetUrl() {
  for (let i = 0; i < 100; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error('chrome devtools never came up\n' + chromeLog.slice(-2000));
}

const ws = new WebSocket(await targetUrl());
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
    logs.push(`${msg.params.type}: ` + msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' '));
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: `${base}/?debug&lang=ar` });

const results = {};
for (const step of steps) {
  if (step.wait) await sleep(step.wait);
  if (step.eval) {
    try {
      const res = await send('Runtime.evaluate', { expression: step.eval, awaitPromise: true, returnByValue: true, userGesture: true });
      results[step.name] = res.exceptionDetails
        ? `eval failed: ${res.exceptionDetails.exception?.description ?? res.exceptionDetails.text}`
        : res.result?.value;
    } catch (err) {
      results[step.name] = String(err.message).slice(0, 2000);
    }
  }
  if (step.shot) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(`${outDir}/${step.shot}.png`, Buffer.from(shot.data, 'base64'));
  }
}
ws.close();
chrome.kill('SIGKILL');

// ---- the verdict ------------------------------------------------------------
const beats = seconds.map((s) => {
  const raw = results[`settled-${s}`] ?? results[`probe-${s}`];
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
});
const after = typeof results['after-film'] === 'string' ? JSON.parse(results['after-film']) : results['after-film'];

let bad = 0;
const lines = [];
for (const beat of beats) {
  if (!beat || beat.error) { lines.push(`  ${beat?.second ?? '?'}s  ERROR ${beat?.error ?? 'no reading'}`); bad++; continue; }
  if (!beat.actors.length) {
    lines.push(`  ${beat.second}s  NO CAST IN THE WORLD (${beat.line ?? 'silent'})`);
    bad++;
    continue;
  }
  // A shot frames the people it is about, not necessarily the whole cast: a
  // close two-shot leaves the third man out of it on purpose. So "out of frame"
  // is a note per actor, and the fault is a beat with nobody in the picture.
  const inFrame = beat.actors.filter((a) => a.inFrame).length;
  if (!inFrame) {
    lines.push(`  ${String(beat.second).padEnd(5)}s  NOBODY IN FRAME (${beat.actors.length} in the world)`);
    bad++;
  }
  for (const a of beat.actors) {
    const flags = [];
    if (a.y[1] < 0.5 || a.y[0] < -2) flags.push('UNDER THE MAP');
    if (a.height < 0.6 || a.height > 3.5) flags.push(`ODD HEIGHT ${a.height}m`);
    // Which way he is turned is only a fault when the camera is on top of him:
    // a wide shot or an establishing shot may legitimately be of his back, but
    // a close shot of a man facing away is a scene-file mistake. Everything
    // else is printed as a note for the eye.
    if (a.facingDeg > 120 && a.distance < 3) flags.push(`BACK TURNED IN A CLOSE SHOT ${a.facingDeg}deg`);
    if (flags.length) bad++;
    lines.push(
      `  ${String(beat.second).padEnd(5)}s  y ${a.y[0]}..${a.y[1]}  head ${a.head[0]},${a.head[1]}  body ${a.ndc[0]},${a.ndc[1]}  ` +
      `${a.distance}m  facing ${a.facingDeg}deg  ${flags.length ? flags.join(', ') : a.inFrame ? 'ok' : 'out of shot (note)'}`,
    );
  }
}
const handoff = after && after.paused === false && after.cinema === null && after.overlay === false;
const missionOk = handoff && after.activeMission === missionId;

console.log(`\nfilm check: ${missionId}  (${base})  stills in ${outDir}`);
console.log('  beats');
console.log(lines.join('\n') || '  (none)');
console.log('  exit');
console.log(`  after the film: paused=${after?.paused} cinema=${after?.cinema ? 'open' : 'closed'} mission=${after?.activeMission}`);
console.log(`  handoff ${missionOk ? 'ok' : 'WRONG'}`);
const cinemaLogs = logs.filter((l) => l.includes('[cinema]'));
const endLog = cinemaLogs.find((l) => l.includes('finished'));
if (endLog) console.log('  ' + endLog.slice(0, 400));
console.log(`\n${bad === 0 && missionOk ? 'PASS' : 'FAIL'}  (${bad} beat problem${bad === 1 ? '' : 's'}${missionOk ? '' : ', handoff wrong'})`);
process.exit(bad === 0 && missionOk ? 0 : 1);
