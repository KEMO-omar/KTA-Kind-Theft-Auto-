/**
 * Recorded dialogue for the story cast.
 *
 * Existing cast clips are plain mp3s under /audio/voices, named
 * <character>_L<line>.mp3. Kimo's takes stay staged as /audio/voices/takes/kimo_###.mp3.
 * Abqarino lines are wired only where the take mapping is settled.
 */

// GitHub Pages serves the app from /<repo>/, so the clip path carries the build base.
const BASE = import.meta.env.BASE_URL || '/';

export type VoiceCharacterId = 'tamer' | 'rafai' | 'mostashar' | 'selim' | 'bilal' | 'aseela' | 'asila' | 'abqarino' | 'kimo';

/** How many recorded lines each character has. */
export const VOICE_LINE_COUNTS: Record<VoiceCharacterId, number> = {
  tamer: 7,
  rafai: 9,
  mostashar: 26,
  selim: 11,
  bilal: 7,
  aseela: 12,
  // Aseela's re-recorded takes, delivered as asila_001..021 and archived at
  // /audio/voices/takes/asila_###.mp3. These are the takes that match the
  // campaign's current script; aseela_L* is an older recording of a different
  // one, and playing it under these subtitles is what Kareem heard as wrong
  // words. Kept as its own id so the old set is still there for the scenes it
  // was recorded for.
  asila: 21,
  abqarino: 206,
  kimo: 163,
};

export function voiceClipUrl(character: VoiceCharacterId, line: number): string {
  if (character === 'kimo') {
    return `${BASE}audio/voices/takes/kimo_${String(line).padStart(3, '0')}.mp3`;
  }
  if (character === 'asila') {
    return `${BASE}audio/voices/takes/asila_${String(line).padStart(3, '0')}.mp3`;
  }
  const width = character === 'aseela' || character === 'abqarino' ? 3 : 2;
  return `${BASE}audio/voices/${character}_L${String(line).padStart(width, '0')}.mp3`;
}

/**
 * Plays recorded lines, one per speaker.
 *
 * It used to be one player for the whole cast: `play()` stopped whatever was
 * running, so the moment a second character opened his mouth the first was cut
 * mid-word. Measured on the live build, an Aseela line 6.3 s long reached 0.6 s
 * and died when the next speaker started. A scene is two people talking, and
 * the second one does not get to erase the first.
 *
 * So each character owns an element. A new line replaces that character's own
 * line - a person cannot say two things at once - and leaves everyone else's
 * running, which is what lets two of them overlap. `stop()` still stops the
 * whole cast, for the cues that end a scene.
 */
export class VoicePlayer {
  private elements = new Map<VoiceCharacterId, HTMLAudioElement>();
  private keys = new Map<VoiceCharacterId, string>();
  private order: VoiceCharacterId[] = [];

  /** Start a line; resolves with its duration in seconds (0 if unknown). */
  play(character: VoiceCharacterId, line: number, volume = 1): Promise<number> {
    this.stopSpeaker(character);
    const url = voiceClipUrl(character, line);
    const audio = new Audio(url);
    audio.volume = volume;
    audio.preload = 'auto';
    this.elements.set(character, audio);
    this.keys.set(character, `${character}_L${line}`);
    this.order = [...this.order.filter((c) => c !== character), character];
    // A line that finishes on its own leaves the map: nothing is holding it,
    // and a stale element would keep reporting a key that is no longer on air.
    audio.addEventListener('ended', () => {
      if (this.elements.get(character) === audio) {
        this.elements.delete(character);
        this.keys.delete(character);
        this.order = this.order.filter((c) => c !== character);
      }
    });
    return new Promise<number>((resolve) => {
      let settled = false;
      const settle = (seconds: number) => {
        if (settled) return;
        settled = true;
        resolve(seconds);
      };
      audio.addEventListener('loadedmetadata', () => {
        const d = Number.isFinite(audio.duration) ? audio.duration : 0;
        settle(d);
      });
      audio.addEventListener('error', () => settle(0));
      // Generous fallback only: a first load through the dev server can take a
      // moment, and resolving early would throw away the real length.
      window.setTimeout(() => settle(Number.isFinite(audio.duration) ? audio.duration : 0), 6000);
      // A rejected play() is the autoplay policy, not a missing file: the
      // element still loads, and the take's length is what the film needs to
      // pace the line. Only a real load error, or the fallback above, means the
      // take is not there. Treating a blocked autoplay as a missing take made
      // every line in a film report itself missing on a page that had not been
      // given a gesture yet.
      void audio.play().catch(() => {});
    });
  }

  /** Take one speaker off the air. */
  stopSpeaker(character: VoiceCharacterId) {
    const audio = this.elements.get(character);
    if (audio) {
      audio.pause();
      audio.src = '';
      this.elements.delete(character);
      this.keys.delete(character);
      this.order = this.order.filter((c) => c !== character);
    }
  }

  /** Take the whole cast off the air. A scene's end, not a new line. */
  stop() {
    for (const character of [...this.elements.keys()]) this.stopSpeaker(character);
    this.order = [];
  }

  /** The line that started most recently and is still running, for the debug HUD. */
  get playingKey(): string | null {
    for (let i = this.order.length - 1; i >= 0; i -= 1) {
      const character = this.order[i];
      const audio = this.elements.get(character);
      if (audio && !audio.paused) return this.keys.get(character) ?? null;
    }
    return null;
  }

  /** Every line on the air right now, oldest first. For tests and for the debug HUD. */
  get playing(): Array<{ character: VoiceCharacterId; key: string }> {
    const out: Array<{ character: VoiceCharacterId; key: string }> = [];
    for (const character of this.order) {
      const audio = this.elements.get(character);
      if (audio && !audio.paused) out.push({ character, key: this.keys.get(character) ?? '' });
    }
    return out;
  }
}
