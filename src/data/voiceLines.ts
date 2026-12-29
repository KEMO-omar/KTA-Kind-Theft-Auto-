import type { VoiceCharacterId } from '../game/voices';

/**
 * Recorded dialogue as scenes use it.
 *
 * Kimo recorded every line himself. The orders below are his: who speaks, in
 * what order, in which mission. A scene plays them by walking its list, so the
 * recording and the scene cannot drift apart without this file changing.
 *
 * Kimo and Abqarino are not in here. Their voices are generated elsewhere, and
 * no recorded take should ever be attached to one of their lines.
 */

export interface VoiceTurn {
  character: VoiceCharacterId;
  line: number;
  /** Mission this scene belongs to, for the mission builder. */
  mission: number;
}

const t = (character: VoiceCharacterId, line: number, mission: number): VoiceTurn => ({ character, line, mission });

/** Mission 9, "A Name in a File" - Refa'i and Bilal, sixteen lines alternating. */
export const SCENE_REFAI_M9: VoiceTurn[] = [
  t('rafai', 1, 9),
  t('bilal', 1, 9),
  t('rafai', 2, 9),
  t('bilal', 2, 9),
  t('rafai', 3, 9),
  t('bilal', 3, 9),
  t('rafai', 4, 9),
  t('bilal', 4, 9),
  t('rafai', 5, 9),
  t('bilal', 5, 9),
  t('rafai', 6, 9),
  t('bilal', 6, 9),
  t('rafai', 7, 9),
  t('rafai', 8, 9),
  t('bilal', 7, 9),
  t('rafai', 9, 9),
];

/** Mission 10, "The Gate" - the Counsellor alone. */
export const SCENE_MOSTASHAR_M10: VoiceTurn[] = Array.from({ length: 10 }, (_, i) => t('mostashar', i + 1, 10));

/** Mission 11, "The Last Round" - the Counsellor with Kimo, then Selim. */
export const SCENE_TOWER_M11: VoiceTurn[] = [
  ...Array.from({ length: 9 }, (_, i) => t('mostashar', i + 11, 11)),
  ...Array.from({ length: 7 }, (_, i) => t('selim', i + 1, 11)),
];

/** Mission 9, "A Name in a File" - Tamer's own seven lines. */
export const SCENE_TAMER_M9: VoiceTurn[] = Array.from({ length: 7 }, (_, i) => t('tamer', i + 1, 9));

/** Every recorded line, keyed by mission, for the mission builder. */
export const VOICE_BY_MISSION: Record<number, VoiceTurn[]> = {
  9: [...SCENE_TAMER_M9, ...SCENE_REFAI_M9],
  10: SCENE_MOSTASHAR_M10,
  11: SCENE_TOWER_M11,
};

/** Speaker names as the subtitle shows them. */
export const VOICE_SPEAKER: Record<VoiceCharacterId, { en: string; ar: string }> = {
  tamer: { en: 'Tamer El-Gayyar', ar: 'تامر الجيار' },
  rafai: { en: "Master Refa'i", ar: 'المعلم رفاعي' },
  mostashar: { en: 'The Counsellor', ar: 'سيادة المستشار' },
  selim: { en: 'Haj Selim', ar: 'الحاج سليم' },
  bilal: { en: 'Bilal', ar: 'بلال' },
};
