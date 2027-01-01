/**
 * Which speakers have recorded takes under /audio/voices.
 *
 * Kept free of any asset import so the script checker can run in plain Node.
 */

import type { VoiceCharacterId } from '../game/voices';
import type { SpeakerId } from './types';

export const VOICE_CHARACTER_BY_SPEAKER: Partial<Record<SpeakerId, VoiceCharacterId>> = {
  tamer: 'tamer',
  rafai: 'rafai',
  mostashar: 'mostashar',
  selim: 'selim',
  bilal: 'bilal',
  aseela: 'aseela',
  abqarino: 'abqarino',
  kimo: 'kimo',
};

/** How many recorded lines each character has; a script may not exceed it. */
export const VOICE_TAKE_COUNTS: Partial<Record<SpeakerId, number>> = {
  tamer: 7,
  rafai: 9,
  mostashar: 26,
  selim: 11,
  bilal: 7,
  aseela: 12,
  abqarino: 206,
  kimo: 168,
};
