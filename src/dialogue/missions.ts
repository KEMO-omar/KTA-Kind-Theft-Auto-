/**
 * Which scene belongs to which mission, and what the player's choices do to the
 * fight that follows.
 *
 * The engine asks this module two questions:
 *   1. `dialogueForMission(id)` — is there a script for this mission?
 *   2. `resolveMissionGameplay(mission, flags)` — with what the player chose,
 *      which fight should run?
 *
 * Nothing here touches the world, the camera or the HUD.
 */

import type { CampaignContext, CampaignGameplay, CampaignMission } from '../data/campaignMission';
import type { ScriptLine } from '../data/voiceLines';
import { MISSION_9_DIALOGUE } from './scripts/mission09NameInFile';
import { MISSION_10_DIALOGUE } from './scripts/mission10TowerKeeper';
import { MISSION_11_DIALOGUE } from './scripts/mission11HajSelim';
import { MISSION_12_DIALOGUE } from './scripts/mission12SecondPulse';
import type { DialogueScript, Flags, SpeakerId } from './types';

/** Every scene in the game, by script id. */
export const DIALOGUE_SCRIPTS: Record<string, DialogueScript> = {
  [MISSION_9_DIALOGUE.id]: MISSION_9_DIALOGUE,
  [MISSION_10_DIALOGUE.id]: MISSION_10_DIALOGUE,
  [MISSION_11_DIALOGUE.id]: MISSION_11_DIALOGUE,
  [MISSION_12_DIALOGUE.id]: MISSION_12_DIALOGUE,
};

/** Mission id → script id. The engine's own mission ids are the keys. */
export const MISSION_SCRIPT: Record<string, string> = {
  'name-in-file': MISSION_9_DIALOGUE.id,
  'tower-keeper': MISSION_10_DIALOGUE.id,
  'haj-selim': MISSION_11_DIALOGUE.id,
  'second-pulse': MISSION_12_DIALOGUE.id,
};

/**
 * The story order. A mission is only offered once the one before it is done, so
 * a new player cannot walk onto the tower spot and play the end of the campaign
 * first. Missions not named here are open from the start.
 */
export const MISSION_PREREQUISITE: Record<string, string> = {
  // [new-city] The old town's story ring is the return marker: it appears once
  // chapter 1 has been played and stays unlocked for good. Keyed on the
  // completed chapter, so a reload keeps it unlocked (completed missions are
  // saved) and nothing ever locks again.
  'story-oldtown': 'story-1',
  // The campaign opens with the café conversation: mission 1 is only offered
  // once the prelude has been played. The prelude is in the plan, so it stays.
  'left-of-the-cafe': 'prelude-cafe',
  // The campaign plays in the document's order: prelude, 01, 02, 03, 04, 05,
  // 06. 05 and 06 used to be open because 01-04 did not exist yet and gating
  // them made them unreachable; now that the chain is there they follow it.
  'print-works-cameras': 'left-of-the-cafe',
  // 03 and 04 follow in the document's order.
  'fast-delivery': 'print-works-cameras',
  'who-heard-what': 'fast-delivery',
  'neighbourhood-clear': 'who-heard-what',
  'print-works-door': 'neighbourhood-clear',
  // 07 and 08 stand between 06 and 09 now that they are in the build, so the
  // chain is one run end to end: prelude -> 01 -> 02 -> 03 -> 04 -> 05 -> 06 ->
  // 07 -> 08 -> 09 -> 10 -> 11 -> 12.
  'big-bilal': 'print-works-door',
  'their-money': 'big-bilal',
  'name-in-file': 'their-money',
  'tower-keeper': 'name-in-file',
  'haj-selim': 'tower-keeper',
  'second-pulse': 'haj-selim',
};

/**
 * A script for a mission that has lines but no hand-written scene.
 *
 * Missions 9-12 have a DialogueScript each and play in the dialogue runner.
 * The campaign missions that arrived later carry plain ScriptLine arrays, and
 * without this they fell through to the flat subtitle path: no overlay, no
 * paused world, and a scene the player cannot advance. The lines are the
 * mission's own, in its own order; nothing is added.
 */
export function scriptFromLines(
  missionId: string,
  mission: CampaignMission | null,
  lines: readonly ScriptLine[],
): DialogueScript | null {
  if (lines.length === 0) return null;
  return {
    id: `${missionId}-scene`,
    missionId,
    title: mission?.title ?? { ar: missionId, en: missionId },
    // The place comes off the mission, so a scene built here says where it is
    // playing exactly as a hand-written one does.
    place: mission?.place,
    nodes: lines.map((line) => ({
      who: line.speaker as SpeakerId,
      ar: line.text,
      voice: line.voice?.line,
      // The take's own set, not the speaker's name: Aseela's current lines were
      // recorded as asila_### and playing the aseela_L* set under them says
      // different words.
      voiceCharacter: line.voice?.character,
    })),
  };
}

export function missionIsUnlocked(missionId: string, completed: readonly string[]): boolean {
  const needed = MISSION_PREREQUISITE[missionId];
  return !needed || completed.includes(needed);
}

/**
 * Put a script in the registry the overlay resolves ids against.
 *
 * The overlay does not receive the script, it receives the id and looks it up
 * (DialogueOverlay -> scriptById). A script built at run time therefore has to
 * be registered, or the overlay finds nothing and draws nothing.
 */
export function registerDialogueScript(script: DialogueScript): void {
  DIALOGUE_SCRIPTS[script.id] = script;
}

export function scriptById(scriptId: string): DialogueScript | null {
  return DIALOGUE_SCRIPTS[scriptId] ?? null;
}

export function dialogueForMission(missionId: string): DialogueScript | null {
  const scriptId = MISSION_SCRIPT[missionId];
  return scriptId ? scriptById(scriptId) : null;
}

/**
 * The fight a mission runs after its scene, given what the player chose.
 *
 * A mission with no gameplay (missions 9 and 12) returns undefined, which the
 * engine reads as "the scene was the mission, complete it".
 */
export function resolveMissionGameplay(
  mission: CampaignMission | null,
  flags: Flags,
  ctx?: CampaignContext,
): CampaignGameplay | undefined {
  const raw = mission?.gameplay;
  if (!raw) return undefined;
  // A mission whose fight depends on the path resolves it here, once.
  const base = typeof raw === 'function' ? (ctx ? raw(ctx) : undefined) : raw;
  if (!base) return undefined;

  if (mission.id === 'tower-keeper') {
    // How Kimo got to the tower door decides who is awake to meet him.
    if (flags.entry === 'water') {
      return {
        ...base,
        objective: {
          en: 'Take down the three guards still on the wall',
          ar: 'خلّص على التلاتة اللي فاضلين على الحيطة',
        },
        hostiles: { count: 3, x: 279, z: -84, spread: 14 },
        timeLimit: 150,
        startBanner: {
          en: 'You came up out of the water. Three of them are left.',
          ar: 'طلعت من المية. تلاتة بس اللي فاضلين.',
        },
      };
    }
    if (flags.entry === 'wait') {
      return {
        ...base,
        objective: {
          en: 'Finish the four guards left from the old shift',
          ar: 'خلّص على الأربعة اللي فاضلين من الوردية القديمة',
        },
        hostiles: { count: 4, x: 279, z: -84, spread: 16 },
        // No clock: the shift change bought the time, and the player paid for
        // it by standing in the dark for ten minutes.
        timeLimit: 0,
        startBanner: {
          en: 'The shift changed. Four of them are left.',
          ar: 'الوردية اتغيرت. أربعة بس اللي فاضلين.',
        },
      };
    }
    return base;
  }

  if (mission.id === 'haj-selim') {
    if (flags.way === 'stairs') {
      return {
        ...base,
        timeLimit: 240,
        startBanner: {
          en: 'Seventeen floors on foot, and the helicopter is warming up.',
          ar: 'سبعتاشر دور على رجلك، والهليكوبتر بتسخن.',
        },
      };
    }
    return base;
  }

  return base;
}
