/** Reading a script's conditions against the flags it has collected so far. */

import type { Condition, FlagValue, Flags, LocalizedText } from './types';
import type { Language } from '../types/game';

export function matches(condition: Condition | undefined, flags: Flags): boolean {
  if (!condition) return true;
  if ('all' in condition) return condition.all.every((c) => matches(c, flags));
  if ('any' in condition) return condition.any.some((c) => matches(c, flags));
  if ('none' in condition) return condition.none.every((c) => !matches(c, flags));

  const value: FlagValue | undefined = flags[condition.flag];
  if ('is' in condition && condition.is !== undefined && value !== condition.is) return false;
  if ('not' in condition && condition.not !== undefined && value === condition.not) return false;
  if ('atLeast' in condition && condition.atLeast !== undefined) {
    if (typeof value !== 'number' || value < condition.atLeast) return false;
  }
  if ('atMost' in condition && condition.atMost !== undefined) {
    if (typeof value !== 'number' || value > condition.atMost) return false;
  }
  return true;
}

/** The text in the language the player is playing in, falling back to Arabic. */
export function pickText(text: LocalizedText, language: Language): string {
  if (language === 'en' && text.en) return text.en;
  return text.ar;
}

/**
 * How long a line nobody recorded stays up: long enough to read, short enough
 * that a scene does not drag. Same shape as the engine's own reading time, so a
 * scripted line and a subtitle line feel like the same game.
 */
export function readingTime(text: string): number {
  return Math.min(5.2, Math.max(2.0, 1.3 + text.length * 0.055));
}
