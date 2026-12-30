/**
 * How each speaker is drawn in the dialogue box: name, colour, portrait, and
 * whether their lines are recorded takes.
 *
 * Names and colours come from the story cast the engine already draws in the
 * city, so a character cannot be one colour on the street and another in a
 * conversation.
 */

import { CHARACTERS } from '../data/characters';
import { SPEAKER_COLOR, SPEAKER_NAME } from '../data/voiceLines';
import type { VoiceCharacterId } from '../game/voices';
import type { LocalizedText, SpeakerId } from './types';
import { VOICE_CHARACTER_BY_SPEAKER } from './voiceCast';

export interface SpeakerStyle {
  id: SpeakerId;
  name: LocalizedText;
  /** The colour of the name plate and the rule under it. */
  color: string;
  portraitUrl?: string;
  /** Set when this speaker has recorded takes under /audio/voices. */
  voice?: VoiceCharacterId;
  /** Narration: no name plate, the line is shown as an action beat. */
  narration?: boolean;
}

const PORTRAIT_BY_ID = new Map(
  CHARACTERS.filter((c) => c.portraitUrl).map((c) => [c.id as string, c.portraitUrl as string]),
);

function storySpeaker(id: Exclude<SpeakerId, 'scene'>): SpeakerStyle {
  return {
    id,
    name: SPEAKER_NAME[id],
    color: SPEAKER_COLOR[id],
    portraitUrl: PORTRAIT_BY_ID.get(id),
    voice: VOICE_CHARACTER_BY_SPEAKER[id],
  };
}

export const SPEAKERS: Record<SpeakerId, SpeakerStyle> = {
  kimo: storySpeaker('kimo'),
  abqarino: storySpeaker('abqarino'),
  aseela: storySpeaker('aseela'),
  tamer: storySpeaker('tamer'),
  rafai: storySpeaker('rafai'),
  mostashar: storySpeaker('mostashar'),
  selim: storySpeaker('selim'),
  bilal: storySpeaker('bilal'),
  grocer: storySpeaker('grocer'),
  scene: {
    id: 'scene',
    name: { ar: 'المشهد', en: 'Scene' },
    color: '#a3a3a3',
    narration: true,
  },
};

export function speakerStyle(id: SpeakerId): SpeakerStyle {
  return SPEAKERS[id] ?? SPEAKERS.scene;
}
