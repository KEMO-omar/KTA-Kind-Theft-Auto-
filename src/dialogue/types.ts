/**
 * The dialogue format.
 *
 * A script is a list of nodes. Most nodes are one line: who says it and what
 * they say. A node can also set flags, be skipped when a condition fails, jump
 * somewhere else, or end in a choice. A writer fills in the `ar` text and can
 * ignore everything else.
 *
 * The runtime that plays a script is `runner.ts`. The rules a writer needs are
 * in `src/dialogue/README.md`.
 */

import type { Language } from '../types/game';
import type { VoiceCharacterId } from '../game/voices';

export type LocalizedText = { ar: string; en?: string };

/** Anything a choice can leave behind for later lines to read. */
export type FlagValue = string | number | boolean;
export type Flags = Record<string, FlagValue>;

/**
 * Who is talking.
 *
 * `scene` is narration: an action beat with no one on screen speaking, shown
 * in the game's voice rather than a character's. It has no name plate.
 */
export type SpeakerId =
  | 'kimo'
  | 'abqarino'
  | 'aseela'
  | 'tamer'
  | 'rafai'
  | 'mostashar'
  | 'selim'
  | 'bilal'
  | 'grocer'
  | 'scene';

/** How the line reaches the player. A badge shows next to the name. */
export type LineChannel = 'phone' | 'radio';

/**
 * A test on the flags.
 *
 * - `{ flag: 'entry', is: 'water' }` — the flag equals that value.
 * - `{ flag: 'trust', atLeast: 2 }` — numbers compare.
 * - `{ all: [...] }`, `{ any: [...] }`, `{ none: [...] }` — combine tests.
 */
export type Condition =
  | { flag: string; is?: FlagValue; not?: FlagValue; atLeast?: number; atMost?: number }
  | { all: Condition[] }
  | { any: Condition[] }
  | { none: Condition[] };

/**
 * One answer the player can pick. The choice text is Kimo's own line: the
 * runner shows it as a spoken line before it follows `goTo`.
 */
export interface DialogueChoice {
  /** Unique inside its node. Used by tests and by the keyboard shortcuts. */
  id: string;
  ar: string;
  en?: string;
  /** Node to jump to. Omit to carry on with the node after this one. */
  goTo?: string;
  /** Flags set when the player picks this. */
  set?: Flags;
  /** The choice is only offered when this passes. */
  when?: Condition;
  /** Set false to jump straight to the branch instead of showing the line first. */
  echo?: boolean;
}

/** One line of the script. */
export interface DialogueNode {
  /** Name this node so a choice or a `next` can jump to it. */
  id?: string;
  who: SpeakerId;
  ar: string;
  en?: string;
  /** Recorded take number for this speaker, when Kimo recorded the line. */
  voice?: number;
  /**
   * Which recorded set the take number belongs to, when it is not the set its
   * speaker is named after.
   *
   * Aseela has two: the older aseela_L* files, and the re-recorded asila_###
   * takes that match the current script. Without this the runner resolves the
   * take from the speaker alone and plays the old words under the new
   * subtitles, which is exactly what Kareem heard.
   */
  voiceCharacter?: VoiceCharacterId;
  /** `phone` or `radio` shows a badge next to the speaker's name. */
  via?: LineChannel;
  /** Flags set the moment this line comes up. */
  set?: Flags;
  /** The line only plays when this passes; otherwise the script moves on. */
  when?: Condition;
  /** Jump here afterwards instead of the next line. */
  next?: string;
  /** Offer these answers after the line. Play waits until the player picks one. */
  choices?: DialogueChoice[];
  /** Seconds the line stays up before the scene moves on by itself. */
  hold?: number;
}

/** A whole scene. */
export interface DialogueScript {
  /** Stable id; `missions.ts` maps a mission to it. */
  id: string;
  /** The mission this scene belongs to, for reference and for the tests. */
  missionId?: string;
  title: LocalizedText;
  /** Where the scene happens, shown above the line. */
  place?: LocalizedText;
  /** Flags every run starts with, before the player's own choices. */
  vars?: Flags;
  nodes: DialogueNode[];
}

/** What the UI needs to draw one moment of a script. */
export interface DialogueFrame {
  scriptId: string;
  title: LocalizedText;
  place?: LocalizedText;
  who: SpeakerId;
  text: string;
  via?: LineChannel;
  voice?: number;
  /** The recorded set the take number belongs to, when it is not the speaker's own. */
  voiceCharacter?: VoiceCharacterId;
  choices: DialogueChoice[];
  /** True when the player can move on by tapping. */
  canAdvance: boolean;
  /** True when the frame is the player's own chosen line being read back. */
  echo: boolean;
  /** True once the script has no more lines. */
  finished: boolean;
  /** Seconds this line holds before the scene moves on by itself, when set. */
  hold?: number;
  /** Position in the script, for the thin progress rule. */
  index: number;
  total: number;
}

export type DialogueLanguage = Language;
