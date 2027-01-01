/**
 * Capture mode: the film's sound, taken off the game's own audio graph.
 *
 * The films are recorded from the running game, and the thing that makes a
 * recording a recording rather than a mix is that its sound comes off the same
 * clock as its picture. A machine with no sound card cannot give you that - the
 * audio never leaves the browser - so this taps it where it is made: every
 * element the voice player creates is routed through one Web Audio graph, and
 * that graph is offered as a stream a recorder can take.
 *
 * It is a capture of the game playing, not a reconstruction: the takes are the
 * takes, at the times the film's own clock asks for them, mixed by the browser
 * the way the player hears them.
 *
 * OFF unless `?capture` is in the URL. Nothing here runs in a normal session,
 * and nothing in the game reads it.
 */

/** What a capture session exposes to whoever is driving the browser. */
export interface AudioCapture {
  /** The mixed output of every clip the game plays, for a MediaRecorder. */
  readonly stream: MediaStream;
  readonly context: AudioContext;
  /** Peak level per clip, so a silent take is a number and not a guess. */
  levels(): Array<{ clip: string; peak: number; seconds: number }>;
  /** Put the elements back on the normal output and let the graph go. */
  stop(): void;
}

/**
 * Install the tap.
 *
 * Called once, as early as possible - before the voice player creates its first
 * element - because an element is only capturable from the moment it is made.
 * Returns null where there is no Web Audio, which is the one case where a
 * recording has to fall back to the machine's own output.
 */
export function installAudioCapture(): AudioCapture | null {
  if (typeof window === 'undefined') return null;
  const AudioContextCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextCtor) return null;

  const context = new AudioContextCtor();
  const destination = context.createMediaStreamDestination();
  // Everything the game plays goes here as well as to the speakers, so a
  // recorder hears exactly what the player does.
  const master = context.createGain();
  master.connect(destination);
  master.connect(context.destination);

  const taps = new Map<HTMLAudioElement, { analyser: AnalyserNode; peak: number; clip: string; timer: number }>();
  const OriginalAudio = window.Audio;

  /**
   * The voice player's own constructor, wrapped.
   *
   * It calls `new Audio(url)` per line, so wrapping the constructor catches
   * every take without the player knowing anything about capture.
   */
  const Patched = function (this: unknown, src?: string) {
    const element = new OriginalAudio(src);
    try {
      const source = context.createMediaElementSource(element);
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      analyser.connect(master);
      const tap = {
        analyser,
        peak: 0,
        clip: (src ?? '').split('/').pop() ?? '',
        timer: window.setInterval(() => {
          const buffer = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(buffer);
          let peak = 0;
          for (let i = 0; i < buffer.length; i++) {
            const value = Math.abs(buffer[i]);
            if (value > peak) peak = value;
          }
          if (peak > tap.peak) tap.peak = peak;
        }, 80),
      };
      taps.set(element, tap);
      element.addEventListener('ended', () => {
        window.clearInterval(tap.timer);
      });
    } catch {
      // A clip that cannot be routed still plays through the normal output; a
      // capture that misses one take is better than a game that loses it.
    }
    return element;
  } as unknown as typeof Audio;
  Patched.prototype = OriginalAudio.prototype;
  window.Audio = Patched;

  // A browser will not start an audio graph without a gesture. The player gives
  // one by tapping start, so the graph is resumed on the first one there is.
  const resume = () => {
    void context.resume();
    window.removeEventListener('pointerdown', resume);
    window.removeEventListener('keydown', resume);
  };
  window.addEventListener('pointerdown', resume);
  window.addEventListener('keydown', resume);

  return {
    stream: destination.stream,
    context,
    levels: () =>
      [...taps.entries()].map(([element, tap]) => ({
        clip: tap.clip,
        peak: Math.round(tap.peak * 10000) / 10000,
        seconds: Math.round((Number.isFinite(element.duration) ? element.duration : 0) * 100) / 100,
      })),
    stop: () => {
      for (const tap of taps.values()) window.clearInterval(tap.timer);
      taps.clear();
      window.Audio = OriginalAudio;
      void context.close();
    },
  };
}

/** Whether this session was asked for capture. */
export function captureRequested(search = window.location.search): boolean {
  return new URLSearchParams(search).has('capture');
}
