/**
 * Recorded dialogue for the story cast.
 *
 * Kimo recorded these himself, one file per line, cut on the silences. They are
 * plain mp3s under /audio/voices, named <character>_L<line>.mp3, so a scene
 * plays a line by naming the character and the line number rather than a path.
 *
 * The leads (Kimo, Abqarino) are not recorded; their voices are generated
 * elsewhere. Nothing here should ever be wired to a line of theirs.
 */

// GitHub Pages serves the app from /<repo>/, so the clip path carries the build base.
const BASE = import.meta.env.BASE_URL || '/';

export type VoiceCharacterId = 'tamer' | 'rafai' | 'mostashar' | 'selim' | 'bilal' | 'aseela';

/** How many recorded lines each character has. */
export const VOICE_LINE_COUNTS: Record<VoiceCharacterId, number> = {
  tamer: 7,
  rafai: 9,
  mostashar: 26,
  selim: 11,
  bilal: 7,
  aseela: 12,
};

export function voiceClipUrl(character: VoiceCharacterId, line: number): string {
  return `${BASE}audio/voices/${character}_L${String(line).padStart(character === 'aseela' ? 3 : 2, '0')}.mp3`;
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
