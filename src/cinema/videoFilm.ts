/**
 * A film that is a video, played back whole.
 *
 * The scene runner (`beforeMission.ts`) drives a camera through the engine and
 * draws its lines itself. This one does none of that: the picture and the sound
 * are already recorded, and the job is to fetch them, show an honest loading
 * beat while they arrive, play them once, and hand control back exactly the way
 * the scene runner does - one finished event, from one place, whatever happens.
 *
 * The contract is the same as the scene runner's on purpose, so `beginFilm` can
 * choose between them without either side knowing about the other:
 *
 *   start()  - take the lock, put the loading beat up, begin the fetch
 *   tick(dt) - a watchdog only; the video element is its own clock
 *   skip()   - the player cut it short; the same finished event follows
 *   finish() - detach, unlock, and say it once
 *
 * Three rules this file exists to keep:
 *
 *   1. The mission never starts behind the loading beat. Nothing fires the
 *      finished event until the film has played out, been skipped, or failed.
 *   2. A film that will not load never blocks the game. Error, stall past the
 *      timeout, or a rejected play() all end in the same place: one line saying
 *      so, and the mission starts anyway.
 *   3. Nothing here touches the camera. A video film has no camera of its own,
 *      which is the whole point of recording it.
 */

import type { FilmResult } from './beforeMission';

/** What a video film needs from the game. Small, like the scene runner's host. */
export interface VideoFilmHost {
  /** Freeze the world and take the controls away. */
  lock(): void;
  /** Give the controls back. */
  unlock(): void;
  /** Put the video element on screen, over the paused world. */
  attach(element: HTMLVideoElement): void;
  /** Take it off screen again. */
  detach(): void;
  /** The loading beat, and its end. `null` clears it. */
  loading(state: { filmId: string; title: { en: string; ar: string }; progress: number } | null): void;
  /** A line the player reads when the film cannot be played. */
  notice(text: string): void;
  /** For the console trail: every step of it can be read back after a run. */
  log(event: { event: 'start' | 'loading' | 'playing' | 'ended' | 'skip' | 'failed'; at: number; detail?: Record<string, unknown> }): void;
}

/** What the manifest says about the film being played. */
export interface VideoFilmSource {
  id: string;
  missionId: string;
  url: string;
  duration: number;
  hasAudio: boolean;
  title: { en: string; ar: string };
}

/** How long the fetch may take before the film is declared unavailable. */
const LOAD_TIMEOUT_SECONDS = 12;
/** How long a film may sit without advancing before it is declared stuck. */
const STALL_TIMEOUT_SECONDS = 6;

export class VideoFilm {
  readonly filmId: string;
  readonly missionId: string;
  private readonly source: VideoFilmSource;
  private readonly host: VideoFilmHost;
  private readonly onFinished: (result: FilmResult & { failed: boolean }) => void;

  private element: HTMLVideoElement | null = null;
  private started = false;
  private done = false;
  private playing = false;
  private failed = false;
  private waited = 0;
  private sinceAdvance = 0;
  private lastTime = 0;

  constructor(source: VideoFilmSource, host: VideoFilmHost, onFinished: (result: FilmResult & { failed: boolean }) => void) {
    this.source = source;
    this.filmId = source.id;
    this.missionId = source.missionId;
    this.host = host;
    this.onFinished = onFinished;
  }

  get running(): boolean {
    return this.started && !this.done;
  }

  /**
   * The film, in the shape the scene runner exposes it.
   *
   * `beginFilm` and the debug HUD read `film.film.id` and `film.line`, and a
   * video film has to answer both so the engine can hold either kind in one
   * field without asking which it has. A video has no line of its own to hand
   * the overlay - the words are in the picture - so `line` is always null.
   */
  get film(): { id: string; missionId: string } {
    return { id: this.filmId, missionId: this.missionId };
  }

  get line(): null {
    return null;
  }

  /** Film seconds played, from the video itself. */
  get elapsed(): number {
    return this.element ? this.element.currentTime : 0;
  }

  /** Film seconds the manifest says it runs. */
  get duration(): number {
    const real = this.element && Number.isFinite(this.element.duration) ? this.element.duration : 0;
    return real > 0 ? real : this.source.duration;
  }

  get progress(): number {
    const total = this.duration;
    return total > 0 ? Math.min(1, this.elapsed / total) : 0;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.host.lock();
    this.host.loading({ filmId: this.filmId, title: this.source.title, progress: 0 });
    this.host.log({ event: 'start', at: 0, detail: { filmId: this.filmId, missionId: this.missionId, url: this.source.url } });

    const element = document.createElement('video');
    element.src = this.source.url;
    element.preload = 'auto';
    element.playsInline = true;
    element.controls = false;
    // Same-origin needs nothing; a film served from another host needs the
    // request to be a CORS one, or the held last frame cannot be copied off it.
    element.crossOrigin = 'anonymous';
    // The film is the only thing on screen and it carries its own sound. Muted
    // would defeat the reason for recording it.
    element.muted = !this.source.hasAudio;
    element.volume = 1;
    this.element = element;

    element.addEventListener('loadedmetadata', () => {
      // The manifest is written by hand; a file whose length disagrees with it
      // is a recording mistake, not something to paper over.
      const real = element.duration;
      if (Number.isFinite(real) && this.source.duration > 0 && Math.abs(real - this.source.duration) > 1.5) {
        this.host.log({
          event: 'loading',
          at: 0,
          detail: { mismatch: true, manifest: this.source.duration, file: Math.round(real * 100) / 100 },
        });
      }
    });
    element.addEventListener('canplay', () => {
      if (this.done) return;
      this.host.loading(null);
      this.host.attach(element);
      void element.play().catch(() => {
        // Autoplay with sound needs the gesture the player gave by tapping
        // start. If it is still refused, this is a film that will not play, and
        // it is handled like any other failure rather than left on a still.
        this.fail('autoplay');
      });
    });
    element.addEventListener('playing', () => {
      if (this.playing) return;
      this.playing = true;
      this.host.log({ event: 'playing', at: 0, detail: { filmId: this.filmId } });
    });
    element.addEventListener('timeupdate', () => {
      if (this.element) this.lastTime = this.element.currentTime;
      this.sinceAdvance = 0;
    });
    element.addEventListener('ended', () => {
      if (this.done) return;
      this.host.log({ event: 'ended', at: this.elapsed });
      this.finish(false);
    });
    element.addEventListener('error', () => this.fail('error'));
    element.addEventListener('stalled', () => {
      // A stall is not a failure yet; the watchdog in tick() decides.
      this.sinceAdvance = 0;
    });
  }

  /**
   * One frame of the game loop.
   *
   * The video is its own clock, so this only watches: how long the fetch has
   * been waiting, and how long the picture has been still. A film that never
   * arrives, or arrives and stops, must not hold the mission forever.
   */
  tick(dt: number) {
    if (!this.started || this.done) return;
    if (!this.playing) {
      this.waited += dt;
      if (this.waited > LOAD_TIMEOUT_SECONDS) this.fail('timeout');
      return;
    }
    const now = this.element ? this.element.currentTime : 0;
    if (Math.abs(now - this.lastTime) < 0.001) {
      this.sinceAdvance += dt;
      if (this.sinceAdvance > STALL_TIMEOUT_SECONDS) this.fail('stalled');
    } else {
      this.sinceAdvance = 0;
      this.lastTime = now;
    }
  }

  /** The player cut it short. The skip control is theirs, and it stays. */
  skip() {
    if (!this.running) return;
    this.host.log({ event: 'skip', at: this.elapsed });
    this.finish(true);
  }

  /** A film that cannot be played: say so, then get out of the way. */
  private fail(reason: string) {
    if (this.done) return;
    this.failed = true;
    this.host.log({ event: 'failed', at: this.elapsed, detail: { reason } });
    this.host.notice(
      // Said plainly, in the film's own language slot: the mission still starts.
      reason === 'autoplay' ? 'الفيلم مش قادر يشتغل.' : 'الفيلم مش عارف يحمّل.',
    );
    this.finish(false);
  }

  private finish(skipped: boolean) {
    if (this.done) return;
    this.done = true;
    this.playing = false;
    const element = this.element;
    // Read the clock before the element goes: `elapsed` reads it, and a result
    // that says a six-second film played for zero seconds is a lie in the log.
    const played = element ? element.currentTime : 0;
    this.element = null;
    if (element) {
      element.pause();
      element.removeAttribute('src');
      element.load();
    }
    this.host.loading(null);
    this.host.detach();
    this.host.unlock();
    const result = {
      filmId: this.filmId,
      missionId: this.missionId,
      skipped,
      playedSeconds: Math.round(played * 100) / 100,
      plannedSeconds: Math.round(this.source.duration * 100) / 100,
      lines: 0,
      missingTakes: 0,
      finishedAt: Date.now(),
      failed: this.failed,
    };
    this.host.log({ event: 'ended', at: result.playedSeconds, detail: { ...result } });
    this.onFinished(result);
  }
}
