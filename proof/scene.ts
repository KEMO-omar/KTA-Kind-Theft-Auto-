// Local harness that boots the real game engine without React, so a headless
// browser can drive one exact moment (a jump, a death, a swing) and photograph
// it. Not part of the app build: vite only builds index.html.
import { CHARACTERS } from '../src/data/characters';
import { KtaGameEngine } from '../src/game/engine';

const mount = document.getElementById('mount')!;
const stats = document.getElementById('stats')!;

const params = new URLSearchParams(location.search);
const characterId = params.get('character') ?? 'kimo';
const character = CHARACTERS.find((c) => c.id === characterId) ?? CHARACTERS[0];

const engine = new KtaGameEngine({
  container: mount,
  character,
  language: params.get('lang') === 'en' ? 'en' : 'ar',
  onHudUpdate: () => {},
  onPauseRequest: () => {},
});

(window as unknown as { __kta: KtaGameEngine }).__kta = engine;
(window as unknown as { __ready: boolean }).__ready = false;
const errors: string[] = [];
(window as unknown as { __errors: string[] }).__errors = errors;
window.addEventListener('error', (e) => errors.push(`${e.message} @ ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => errors.push('rejection: ' + String((e as PromiseRejectionEvent).reason)));
(window as unknown as { __phase: string }).__phase = 'building';

// A deterministic frame stepper: the internal loop is stopped (setPaused) and
// the harness advances the simulation by hand, so a headless software renderer
// that takes a second per frame cannot smear the moment being photographed.
(window as unknown as { __step: (frames: number, dt?: number, render?: boolean) => number }).__step = (
  frames,
  dt = 1 / 60,
  render = true,
) => {
  const engineAny = engine as unknown as {
    update: (dt: number) => void;
    renderFrame: (dt: number) => void;
  };
  for (let i = 0; i < frames; i++) {
    engineAny.update(dt);
    // Only the last frame is drawn: a software rasteriser takes about a second
    // per frame of this city, and the screenshots only need the moment.
    if (render && i === frames - 1) engineAny.renderFrame(dt);
  }
  return frames;
};

const poll = () => {
  const progress = engine.buildProgress();
  (window as unknown as { __phase: string }).__phase = progress.phase;
  stats.textContent = `${progress.phase} ${progress.done ?? 0}/${progress.total ?? 0}`;
  if (progress.phase === 'ready') {
    (window as unknown as { __ready: boolean }).__ready = true;
    stats.textContent = 'ready';
    return;
  }
  if (progress.phase === 'failed') {
    stats.textContent = 'failed';
    return;
  }
  window.setTimeout(poll, 120);
};
window.setTimeout(poll, 120);
