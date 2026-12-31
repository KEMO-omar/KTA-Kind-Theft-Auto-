/**
 * The film timeline — the clock a mission film runs on.
 *
 * One clock, four lanes:
 *
 *   camera   the shots from `camera.ts`, laid out in film seconds
 *   lines    what is said, and for how long it stays readable
 *   music    when a cue starts and stops
 *   events   named markers a film can hang a beat on ("the gate opens")
 *
 * The film is over when the clock passes the end of its last lane. That is a
 * real event with a real time on it, which is what the mission waits for: the
 * spec is blunt that a mission must never start on a timer or the moment the
 * film begins.
 *
 * A line that was recorded may run longer than the reading time it was planned
 * for. The timeline is told about that (`extendLine`) and pushes the lines after
 * it along, so a take is never cut off. It is never told to *wait* for audio: if
 * a take is missing, nothing arrives, and the film carries on at reading speed.
 * That is the 42 unrecorded Abqarino lines, and it is why this clock cannot hang.
 */

import { shotsEnd, type CameraShot, type Vec3 } from './camera';

/** The cast that has a recorded take. Kept as a literal so the cinema modules
 *  never import the game's audio code (which needs a browser to even load). */
export type FilmVoiceCharacter =
  | 'kimo'
  | 'tamer'
  | 'rafai'
  | 'mostashar'
  | 'selim'
  | 'bilal'
  | 'aseela'
  | 'abqarino';

export interface FilmVoice {
  character: FilmVoiceCharacter;
  line: number;
}

/** A person the film puts in the world before it starts. Same shape as a
 *  campaign mission's cast, so a film and the mission it opens cannot disagree
 *  about where someone stands. */
export interface FilmCastMember {
  key: string;
  x: number;
  z: number;
  yaw: number;
}

export interface FilmLine {
  /** Film time, in seconds, the line is said. */
  at: number;
  /** A speaker key the game already knows (`kimo`, `abqarino`, `mostashar`, ...). */
  speaker: string;
  text: string;
  /** Optional colour override; otherwise the speaker's own colour is used. */
  color?: string;
  /** The recorded take, when one exists. A missing file is handled, not fatal. */
  voice?: FilmVoice;
  /** Seconds the line stays up. Omitted: a readable length worked out from the text. */
  hold?: number;
}

export interface FilmMusicCue {
  at: number;
  /** `swell` is the only instrument the game has today: the brass swell. */
  kind: 'swell' | 'stop';
}

export interface FilmEventCue {
  at: number;
  name: string;
}

export interface Film {
  id: string;
  /** The mission this film opens. The film runs before that mission starts. */
  missionId: string;
  title: { en: string; ar: string };
  cast?: FilmCastMember[];
  shots: CameraShot[];
  lines: FilmLine[];
  music?: FilmMusicCue[];
  events?: FilmEventCue[];
  /** Seconds of quiet after the last cue before the film announces it is over. */
  tail?: number;
}

export interface LineWindow {
  index: number;
  start: number;
  end: number;
}

export type TimelineSignal =
  | { kind: 'line'; index: number; line: FilmLine }
  | { kind: 'music'; cue: FilmMusicCue }
  | { kind: 'event'; name: string }
  | { kind: 'end' };

const DEFAULT_TAIL = 0.8;
const MIN_HOLD = 1.4;
const MAX_HOLD = 5.2;

/**
 * How long a line stays readable. The game's own dialogue reading speed, kept
 * here as a formula rather than an import so a film can be timed in node.
 */
export function lineHold(text: string): number {
  return Math.min(MAX_HOLD, Math.max(MIN_HOLD, 1.3 + text.length * 0.055));
}

export class FilmTimeline {
  readonly film: Film;
  private time = 0;
  private cursor = { line: 0, music: 0, event: 0 };
  private ended = false;
  private windows: LineWindow[] = [];
  private plannedEnd = 0;

  constructor(film: Film) {
    this.film = film;
    this.layoutLines();
  }

  private layoutLines() {
    const lines = this.film.lines;
    let previousEnd = 0;
    this.windows = lines.map((line, index) => {
      const start = Math.max(line.at, previousEnd);
      const end = start + (line.hold ?? lineHold(line.text));
      previousEnd = end;
      return { index, start, end };
    });
    this.plannedEnd = this.computeEnd();
  }

  private computeEnd(): number {
    const linesEnd = this.windows.length ? this.windows[this.windows.length - 1].end : 0;
    const lastEvent = this.film.events?.length
      ? Math.max(...this.film.events.map((event) => event.at))
      : 0;
    return Math.max(shotsEnd(this.film.shots), linesEnd, lastEvent) + (this.film.tail ?? DEFAULT_TAIL);
  }

  /** Film seconds since the film started. */
  get elapsed(): number {
    return this.time;
  }

  /** How long the film runs, in seconds. Grows if a recorded take runs long. */
  get duration(): number {
    return this.plannedEnd;
  }

  /** The film's progress, 0..1, for the overlay's hairline. */
  get progress(): number {
    return this.plannedEnd <= 0 ? 1 : Math.min(1, this.time / this.plannedEnd);
  }

  get finished(): boolean {
    return this.ended;
  }

  get lineWindows(): LineWindow[] {
    return this.windows;
  }

  /**
   * Advance the clock and report what became true.
   *
   * Everything due in this step is returned in film order, so two cues that land
   * on the same frame keep the order the film wrote them in.
   */
  tick(dt: number): TimelineSignal[] {
    const out: TimelineSignal[] = [];
    if (this.ended) return out;
    this.time += Math.max(0, dt);

    while (this.cursor.line < this.windows.length && this.windows[this.cursor.line].start <= this.time) {
      const index = this.cursor.line++;
      out.push({ kind: 'line', index, line: this.film.lines[index] });
    }
    const music = this.film.music ?? [];
    while (this.cursor.music < music.length && music[this.cursor.music].at <= this.time) {
      out.push({ kind: 'music', cue: music[this.cursor.music++] });
    }
    const events = this.film.events ?? [];
    while (this.cursor.event < events.length && events[this.cursor.event].at <= this.time) {
      out.push({ kind: 'event', name: events[this.cursor.event++].name });
    }
    if (this.time >= this.plannedEnd) {
      this.ended = true;
      out.push({ kind: 'end' });
    }
    return out;
  }

  /**
   * A recorded take turned out longer than the line was planned for. Push the
   * lines after it along by the difference, so the take is not cut in half.
   *
   * Returns false when the line is already behind the clock, in which case the
   * film has moved on and the timing stays as it is.
   */
  extendLine(index: number, seconds: number): boolean {
    const window = this.windows[index];
    if (!window) return false;
    if (window.end <= this.time) return false;
    const wanted = window.start + Math.max(window.end - window.start, seconds);
    const delta = wanted - window.end;
    if (delta <= 0.01) return false;
    window.end = wanted;
    for (let i = index + 1; i < this.windows.length; i++) {
      this.windows[i].start += delta;
      this.windows[i].end += delta;
    }
    this.plannedEnd = this.computeEnd();
    return true;
  }

  /** Which line is on screen right now, if any. */
  activeLine(): LineWindow | null {
    for (let i = this.windows.length - 1; i >= 0; i--) {
      const window = this.windows[i];
      if (this.time >= window.start && this.time < window.end) return window;
    }
    return null;
  }
}

/** Where each of the film's cast ended up, once the engine has put them down. */
export type StageMap = Record<string, { pos: Vec3; yaw: number }>;

/**
 * A film as a writer hands it in: who stands in it, and what is written against
 * them. The shots are written against the cast's real positions rather than
 * numbers typed twice, so moving an actor moves the camera with him.
 */
export interface FilmDefinition {
  id: string;
  missionId: string;
  /** Set when one ring starts several missions and this film belongs to one of them. */
  storyChapter?: number;
  /** Set when a mission opens differently per character; absent means anyone. */
  character?: string;
  title: { en: string; ar: string };
  cast: FilmCastMember[];
  write: (stage: StageMap) => Pick<Film, 'shots' | 'lines'> & Partial<Pick<Film, 'music' | 'events' | 'tail'>>;
}

/** A definition plus the stage it was written against, in the shape the runner takes. */
export function buildFilm(definition: FilmDefinition, stage: StageMap): Film {
  const written = definition.write(stage);
  return {
    id: definition.id,
    missionId: definition.missionId,
    title: definition.title,
    cast: definition.cast,
    shots: written.shots,
    lines: written.lines,
    music: written.music,
    events: written.events,
    tail: written.tail,
  };
}

/** Everything a film-writer can get wrong in the data, before it reaches a player. */
export function checkFilm(film: Film): string[] {
  const problems: string[] = [];
  if (!film.shots.length) problems.push(`${film.id}: no shots`);
  for (const shot of film.shots) {
    if (shot.duration <= 0) problems.push(`${film.id}: shot "${shot.id}" has no duration`);
    if (shot.keys.length < 2) problems.push(`${film.id}: shot "${shot.id}" needs two keys`);
    for (const key of shot.keys) {
      if (!Number.isFinite(key.pos.x + key.pos.y + key.pos.z + key.look.x + key.look.y + key.look.z)) {
        problems.push(`${film.id}: shot "${shot.id}" has a key with a bad number`);
      }
    }
  }
  for (const line of film.lines) {
    if (line.at < 0) problems.push(`${film.id}: a line starts before the film`);
    if (!line.text.trim()) problems.push(`${film.id}: an empty line at ${line.at}s`);
  }
  return problems;
}
