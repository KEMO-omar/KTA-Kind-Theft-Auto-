/**
 * The old three-chapter story ring: «القصة 1: ميعاد مع أصيلة», «القصة 2: احمي
 * أصيلة», «القصة 3: الهروب لفيلا الساحل».
 *
 * It was the whole game before the campaign existed, and it starts at the same
 * café the campaign now opens at: chapter 1 sends the player to Aseela's
 * Corniche Café, chapter 2 puts five ambushers outside it, chapter 3 drives off
 * to the villa. With the campaign in place (prelude, then missions 01-12) the
 * ring offers a second, older opening at the same place, which is the "three
 * strange missions" Kareem hit on 31 Dec 2026 right after the café film.
 *
 * Hidden, not deleted - his rule on this project is that a feature is fixed or
 * hidden, never ripped out, and the data stays. Flip this to true and both
 * rings (`story` on the Corniche, `story-oldtown` in the old town), their
 * chapters, their marker meshes and their map blips all come back exactly as
 * they were.
 */
export const LEGACY_STORY_RING_VISIBLE = false;

export function legacyStoryRingVisible(): boolean {
  return LEGACY_STORY_RING_VISIBLE;
}

/** The mission ids that belong to the hidden ring. */
export const LEGACY_STORY_RING_IDS = ['story', 'story-oldtown'] as const;
