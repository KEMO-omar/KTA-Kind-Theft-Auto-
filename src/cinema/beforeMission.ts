/**
 * The before-mission film: run a film, hold the player still, and say when it is
 * finished.
 *
 * This is the third of the three pieces the spec says the project was missing.
 * It owns the order and nothing else: the camera comes from `camera.ts`, the
 * clock from `timeline.ts`, and everything that touches the game arrives through
 * the small `FilmHost` interface below. That is deliberate — the engine can
 * change how it pauses, spawns or plays sound without this file moving, and this
 * file can be tested in node with a host that records what it was told.
 *
 * The contract, in the order it happens:
 *
 *   1. `start()` locks control and puts the first frame of the film on screen.
 *   2. every frame, `tick(dt)` moves the camera and reads the clock.
 *   3. the clock reaches the end of the last lane — the real finished event —
 *      and only then does `onFinished` run, once, with the numbers.
 *
 * Nothing here starts a mission, and nothing here counts down to one.
 */

import { sampleCamera, type CameraSample } from './camera';
import {
  FilmTimeline,
  type Film,
  type FilmMusicCue,
  type FilmVoice,
} from './timeline';

/** One line, resolved to what a person reads on screen. */
export interface ResolvedLine {
  speaker: string;
  text: string;
  color: string;
}

export interface FilmLogEvent {
  event: 'start' | 'line' | 'voice' | 'voice-missing' | 'event' | 'music' | 'end' | 'skip';
  at: number;
  detail?: Record<string, unknown>;
}

/**
 * What the film needs from the game. Everything the engine already had —
 * `startMissionDialogue`, `spawnStoryActor`, `VoicePlayer` — is reached through
 * this, so the film does not reach into the engine and the engine does not
 * re-implement the film.
 */
export interface FilmHost {
  /** Freeze the world and take the controls away. */
  lock(): void;
  /** Give the controls back and hand the camera to the game. */
  unlock(): void;
  setCamera(sample: CameraSample | null): void;
  setLine(line: ResolvedLine | null): void;
  /** Play a recorded take; resolves with its length, or 0 when there is no file. */
  playVoice(voice: FilmVoice): Promise<number>;
  stopVoice(): void;
  music(cue: FilmMusicCue): void;
  /** For the console trail: every line of it can be read back after a run. */
  log(event: FilmLogEvent): void;
}

export interface FilmResult {
  filmId: string;
  missionId: string;
  /** True when the player cut it short (only possible once skipping is allowed). */
  skipped: boolean;
  /** Film seconds that actually played. */
  playedSeconds: number;
  /** Film seconds the film was written to run. */
  plannedSeconds: number;
  lines: number;
  /** Lines whose take was not there. They played as text, and the film went on. */
  missingTakes: number;
  /** `Date.now()` at the moment the finished event fired. */
  finishedAt: number;
}

/** How long a take may hold its line before the film stops letting it grow. */
const MAX_TAKE_SECONDS = 24;
/** The reading time is the floor for a line, whatever the take says. */
const MIN_LINE_SECONDS = 1.2;

export class BeforeMissionFilm {
  readonly film: Film;
  private readonly host: FilmHost;
  private readonly onFinished: (result: FilmResult) => void;
  private timeline: FilmTimeline;
  private started = false;
  private done = false;
  private missingTakes = 0;
  private currentLine: ResolvedLine | null = null;

  constructor(film: Film, host: FilmHost, onFinished: (result: FilmResult) => void) {
    this.film = film;
    this.host = host;
    this.onFinished = onFinished;
    this.timeline = new FilmTimeline(film);
  }

  get running(): boolean {
    return this.started && !this.done;
  }

  get elapsed(): number {
    return this.timeline.elapsed;
  }

  get duration(): number {
    return this.timeline.duration;
  }

  get progress(): number {
    return this.timeline.progress;
  }

  get line(): ResolvedLine | null {
    return this.currentLine;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.host.lock();
    this.host.setCamera(sampleCamera(this.film.shots, 0));
    this.host.log({
      event: 'start',
      at: 0,
      detail: { filmId: this.film.id, missionId: this.film.missionId, plannedSeconds: round(this.timeline.duration) },
    });
    // A film with nothing in it is over before it starts; say so rather than
    // leaving the player locked in an empty frame.
    if (this.timeline.duration <= 0) this.finish(false);
  }

  /** One frame. `dt` is real seconds, so a slow phone slows the film, not skips it. */
  tick(dt: number) {
    if (!this.started || this.done) return;
    const signals = this.timeline.tick(dt);
    for (const signal of signals) {
      if (signal.kind === 'line') {
        this.sayLine(signal.index, signal.line.speaker, signal.line.text, signal.line.color);
        const voice = signal.line.voice;
        if (voice) this.playTake(signal.index, voice, signal.line.text);
        this.host.log({
          event: 'line',
          at: round(this.timeline.elapsed),
          detail: { speaker: signal.line.speaker, voice: Boolean(voice) },
        });
      } else if (signal.kind === 'music') {
        this.host.music(signal.cue);
        this.host.log({ event: 'music', at: round(this.timeline.elapsed), detail: { kind: signal.cue.kind } });
      } else if (signal.kind === 'event') {
        this.host.log({ event: 'event', at: round(this.timeline.elapsed), detail: { name: signal.name } });
      } else if (signal.kind === 'end') {
        this.finish(false);
        return;
      }
    }
    if (!this.done) {
      this.host.setCamera(sampleCamera(this.film.shots, this.timeline.elapsed));
      const active = this.timeline.activeLine();
      if (!active) this.clearLine();
    }
  }

  /**
   * Cut the film short.
   *
   * Whether a player may do this is Kareem's decision and is still open, so
   * nothing in the game calls this yet: the switch is `FILM_CAN_BE_SKIPPED` in
   * the film registry, and the overlay draws a skip control only when it is on.
   */
  skip() {
    if (!this.running) return;
    this.host.log({ event: 'skip', at: round(this.timeline.elapsed) });
    this.finish(true);
  }

  private sayLine(index: number, speaker: string, text: string, color?: string) {
    this.currentLine = { speaker, text, color: color ?? '#fbbf24' };
    this.host.setLine(this.currentLine);
    void index;
  }

  /**
   * A recorded take. The film does not wait for it: if the file is not there the
   * promise settles at 0 and the line stays up for its reading time instead. A
   * take that does run long pushes the lines after it along, so no one is cut
   * off mid-sentence.
   */
  private playTake(index: number, voice: FilmVoice, text: string) {
    const at = round(this.timeline.elapsed);
    this.host
      .playVoice(voice)
      .then((seconds) => {
        if (this.done) return;
        if (!(seconds > 0.2)) {
          this.missingTakes += 1;
          this.host.log({
            event: 'voice-missing',
            at,
            detail: { character: voice.character, line: voice.line, textLength: text.length },
          });
          return;
        }
        const take = Math.min(MAX_TAKE_SECONDS, Math.max(MIN_LINE_SECONDS, seconds));
        this.timeline.extendLine(index, take + 0.35);
        this.host.log({
          event: 'voice',
          at,
          detail: { character: voice.character, line: voice.line, seconds: round(seconds) },
        });
      })
      .catch(() => {
        this.missingTakes += 1;
        this.host.log({ event: 'voice-missing', at, detail: { character: voice.character, line: voice.line } });
      });
  }

  private clearLine() {
    if (!this.currentLine) return;
    this.currentLine = null;
    this.host.setLine(null);
  }

  private finish(skipped: boolean) {
    if (this.done) return;
    this.done = true;
    this.clearLine();
    this.host.stopVoice();
    this.host.setCamera(null);
    this.host.unlock();
    const result: FilmResult = {
      filmId: this.film.id,
      missionId: this.film.missionId,
      skipped,
      playedSeconds: round(this.timeline.elapsed),
      plannedSeconds: round(this.timeline.duration),
      lines: this.film.lines.length,
      missingTakes: this.missingTakes,
      finishedAt: Date.now(),
    };
    this.host.log({ event: 'end', at: result.playedSeconds, detail: { ...result } });
    this.onFinished(result);
  }
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
