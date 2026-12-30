/**
 * The one wire between the game and the dialogue layer.
 *
 * The engine opens a scene and waits; the dialogue overlay plays it and calls
 * back with the flags the player's choices left behind. Neither side imports
 * the other's internals, so the 3D work and the content work stay separate.
 */

import type { Flags } from './types';

export interface DialogueRequest {
  scriptId: string;
  missionId?: string;
  /** What the game knows about this run, handed to conditions as flags. */
  context?: Flags;
}

export interface DialogueResult {
  scriptId: string;
  missionId?: string;
  flags: Flags;
  /** True when the script reached its last line. */
  finished: boolean;
  /** True when the player cut the scene short. */
  skipped: boolean;
}

export type DialogueFinishHandler = (result: DialogueResult) => void;

let current: DialogueRequest | null = null;
let onFinish: DialogueFinishHandler | null = null;
/** The script the overlay has actually drawn, if any. */
let mounted: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

/** Called by the engine when a mission with a script starts. */
export function openDialogue(request: DialogueRequest, finish: DialogueFinishHandler) {
  current = request;
  onFinish = finish;
  mounted = null;
  notify();
}

/**
 * Called by the overlay once the scene is on screen.
 *
 * The engine opens a scene and pauses the world, so something has to be able to
 * tell it the overlay really drew: a paused world with nothing to read is worse
 * than any other failure.
 */
export function markDialogueMounted(scriptId: string): void {
  mounted = scriptId;
}

/** True once the overlay has drawn this scene. */
export function dialogueIsMounted(scriptId: string): boolean {
  return mounted === scriptId;
}

/** Called by the overlay when the scene is over. */
export function closeDialogue(result: DialogueResult) {
  const finish = onFinish;
  current = null;
  onFinish = null;
  mounted = null;
  notify();
  finish?.(result);
}

/**
 * Drop a scene without telling the game it finished.
 *
 * Used when the whole game view goes away under an open scene (a restart, a
 * character change): there is no mission left to hand flags back to.
 */
export function discardDialogue() {
  current = null;
  onFinish = null;
  mounted = null;
  notify();
}

export function currentDialogue(): DialogueRequest | null {
  return current;
}

export function subscribeDialogue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while a scene is on screen, for anything that needs to hold still. */
export function dialogueIsOpen(): boolean {
  return current !== null;
}
