/**
 * The campaign, as a list.
 *
 * The story is one chain: the café conversation opens it, then missions 01-12
 * play in the document's order (`MISSION_PREREQUISITE` in `dialogue/missions.ts`
 * is the same chain). Nothing in the game ever needed the twelve together in one
 * place until the end of the campaign did: "the campaign is over" is not "the
 * last mission ended", it is "all twelve are done", and a save can say that in
 * words the player can check.
 *
 * The prelude is not one of the twelve. It is the conversation that opens the
 * campaign, it pays nothing and it is not counted on the card; `left-of-the-cafe`
 * is mission 01.
 */
export const CAMPAIGN_MISSION_IDS = [
  'left-of-the-cafe',
  'print-works-cameras',
  'fast-delivery',
  'who-heard-what',
  'neighbourhood-clear',
  'print-works-door',
  'big-bilal',
  'their-money',
  'name-in-file',
  'tower-keeper',
  'haj-selim',
  'second-pulse',
] as const;

/** The mission whose last line is the campaign's last line. */
export const CAMPAIGN_FINAL_MISSION_ID: string = 'second-pulse';

/** The mission id the campaign-end film is filed under, not a playable mission. */
export const CAMPAIGN_END_FILM_ID = 'campaign-end';

export const CAMPAIGN_MISSION_TOTAL = CAMPAIGN_MISSION_IDS.length;

/** How many of the twelve this save has finished. */
export function campaignMissionsDone(completed: readonly string[]): number {
  let done = 0;
  for (const id of CAMPAIGN_MISSION_IDS) if (completed.includes(id)) done += 1;
  return done;
}

/**
 * Whether the campaign is finished.
 *
 * All twelve, not "the last one": a save that reached the final mission through
 * a broken chain, or one written before a mission existed, must not be handed a
 * campaign-complete card it did not earn.
 */
export function campaignIsComplete(completed: readonly string[]): boolean {
  return campaignMissionsDone(completed) === CAMPAIGN_MISSION_TOTAL;
}
