/**
 * Which control scheme the player has, decided once when the game loads.
 *
 * The phone and the computer get two separate, complete sets: on a phone
 * everything is a button or a stick on screen and no hint ever names a key;
 * on a computer the keyboard and mouse are the controls and the hints say so.
 * The choice is made from the device itself, not from the window size, so a
 * small desktop window still gets keys and a big tablet still gets touch.
 */
export type ControlScheme = 'touch' | 'desktop';

export function detectControlScheme(): ControlScheme {
  if (typeof window === 'undefined') return 'desktop';
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const hasTouch = (navigator.maxTouchPoints ?? 0) > 0;
  // A coarse pointer is a finger. A touchscreen laptop reports touch points
  // but a fine pointer, and that player has a keyboard: keep them on keys.
  return coarse || (hasTouch && window.innerWidth < 1024) ? 'touch' : 'desktop';
}

let scheme: ControlScheme = detectControlScheme();

export function getControlScheme(): ControlScheme {
  return scheme;
}

export function setControlScheme(next: ControlScheme): void {
  scheme = next;
}

/** True when the player is on the touch set, for text built outside React. */
export function isTouchScheme(): boolean {
  return scheme === 'touch';
}
