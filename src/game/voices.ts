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
  kimo: 122,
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
 * Plays one recorded line at a time. A second line stops the first, so two
 * characters in a scene never talk over each other.
 */
export class VoicePlayer {
  private audio: HTMLAudioElement | null = null;
  private currentKey: string | null = null;

  /** Start a line; resolves with its duration in seconds (0 if unknown). */
  play(character: VoiceCharacterId, line: number, volume = 1): Promise<number> {
    this.stop();
    const url = voiceClipUrl(character, line);
    const audio = new Audio(url);
    audio.volume = volume;
    audio.preload = 'auto';
    this.audio = audio;
    this.currentKey = `${character}_L${line}`;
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
      void audio.play().catch(() => settle(0));
    });
  }

  stop() {
    if (this.audio) {
      this.audio.pause();
      this.audio.src = '';
      this.audio = null;
    }
    this.currentKey = null;
  }

  get playingKey(): string | null {
    return this.audio && !this.audio.paused ? this.currentKey : null;
  }
}
